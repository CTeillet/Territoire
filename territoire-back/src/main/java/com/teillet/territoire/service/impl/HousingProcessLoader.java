package com.teillet.territoire.service.impl;

import com.teillet.territoire.command.HousingCommand;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingLoadResult;
import com.teillet.territoire.service.IHousingLoader;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Lance la commande « logements charger » dans son propre processus, avec sa propre mémoire : un fichier trop lourd ou
 * abîmé ne peut pas arrêter l'API. Le résultat passe par un fichier, à côté de celui qui est chargé.
 */
@Slf4j
@Component
public class HousingProcessLoader implements IHousingLoader {
	private static final String RESULT_FILE = "resultat.json";
	private static final String OUTPUT_FILE = "sortie.txt";
	private static final int LOGGED_CHARACTERS = 4000;

	private final List<String> command;
	private final Map<String, String> environment;
	private final Duration timeout;
	private volatile Process process;

	@Autowired
	public HousingProcessLoader(JdbcConnectionDetails database, @Value("${territoire.housing.load-memory:256m}") String memory,
								@Value("${territoire.housing.load-timeout:15m}") Duration timeout) {
		this(javaCommand(memory), environment(database), timeout);
	}

	HousingProcessLoader(List<String> command, Map<String, String> environment, Duration timeout) {
		this.command = command;
		this.environment = environment;
		this.timeout = timeout;
	}

	/** La même application que celle qui tourne : le jar en production, les classes en développement. */
	private static List<String> javaCommand(String memory) {
		String classPath = System.getProperty("java.class.path");
		List<String> command = new ArrayList<>(List.of(Path.of(System.getProperty("java.home"), "bin", "java").toString(), "-Xmx" + memory));
		if (classPath.endsWith(".jar") && !classPath.contains(System.getProperty("path.separator"))) {
			command.addAll(List.of("-jar", classPath));
		} else {
			// Sans le redémarrage automatique de spring-boot-devtools, qui relancerait la commande
			command.addAll(List.of("-Dspring.devtools.restart.enabled=false", "-cp", classPath, "com.teillet.territoire.TerritoireBackApplication"));
		}
		return command;
	}

	/** Dans l'environnement et non en argument : le mot de passe n'apparaît pas dans la liste des processus. */
	private static Map<String, String> environment(JdbcConnectionDetails database) {
		return Map.of("SPRING_DATASOURCE_URL", database.getJdbcUrl(), "SPRING_DATASOURCE_USERNAME", String.valueOf(database.getUsername()),
				"SPRING_DATASOURCE_PASSWORD", String.valueOf(database.getPassword()));
	}

	@Override
	public HousingLoadResult load(HousingImportRequest request) {
		Path directory = request.file().toAbsolutePath().getParent().resolve("chargement");
		Path resultFile = directory.resolve(RESULT_FILE);
		Path output = directory.resolve(OUTPUT_FILE);
		List<String> arguments = new ArrayList<>(command);
		arguments.addAll(List.of(HousingCommand.NAME, "charger", "--source=" + request.source().name(), "--fichier=" + request.file().toAbsolutePath(),
				"--millesime=" + request.vintage(), "--communes=" + request.perimeter(), "--url=" + request.sourceUrl(),
				"--" + HousingCommand.RESULT_OPTION + "=" + resultFile));
		try {
			Files.createDirectories(directory);
			// Reste d'un essai précédent
			Files.deleteIfExists(resultFile);
			ProcessBuilder builder = new ProcessBuilder(arguments).redirectErrorStream(true).redirectOutput(output.toFile());
			builder.environment().putAll(environment);
			process = builder.start();
			if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
				process.destroyForcibly().waitFor();
				return HousingLoadResult.failed("Chargement arrêté : il a dépassé " + timeout.toMinutes() + " minutes");
			}
			if (Files.exists(resultFile)) {
				return JsonMapper.shared().readValue(resultFile, HousingLoadResult.class);
			}
			log.error("Le chargement des logements s'est arrêté avec le code {} : {}", process.exitValue(), end(output));
		} catch (IOException | JacksonException e) {
			log.error("Chargement des logements impossible", e);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			stop();
		}
		return HousingLoadResult.failed("Le chargement s'est arrêté avant la fin, rien n'a changé. Le détail est dans les journaux du serveur");
	}

	private static String end(Path output) throws IOException {
		String text = new String(Files.readAllBytes(output), StandardCharsets.UTF_8);
		return text.substring(Math.max(0, text.length() - LOGGED_CHARACTERS));
	}

	/** À l'arrêt de l'API : la transaction du chargement est annulée par la base. */
	@PreDestroy
	void stop() {
		Process running = process;
		if (running != null && running.isAlive()) {
			running.destroyForcibly();
		}
	}
}
