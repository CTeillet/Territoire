package com.teillet.territoire.service.impl;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingLoadResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Le processus lancé est un programme d'essai, sauf dans le dernier test. */
class HousingProcessLoaderTest {
	@TempDir
	private Path directory;
	private HousingImportRequest request;

	@BeforeEach
	void setUp() throws IOException {
		request = new HousingImportRequest(HousingSourceType.ENEDIS, Files.writeString(directory.resolve("mon fichier.json"), "{}"), "2025",
				Set.of("91326", "91027"), "https://exemple.fr");
	}

	@Test
	void theResultIsReadFromTheProcess() {
		HousingLoadResult result = loader("ok", Duration.ofMinutes(1)).load(request);

		assertEquals(new HousingLoadResult(new UUID(0, 1), false, null), result);
	}

	@Test
	void aCrashOrATimeoutIsAFailure() {
		assertTrue(loader("crash", Duration.ofMinutes(1)).load(request).error().contains("rien n'a changé"));
		assertTrue(loader("lent", Duration.ofMillis(200)).load(request).error().contains("a dépassé"));
		assertTrue(new HousingProcessLoader(List.of("programme-absent"), Map.of(), Duration.ofMinutes(1)).load(request).error().contains("rien n'a changé"));
	}

	@Test
	void stoppingTheApiStopsTheLoad() throws Exception {
		HousingProcessLoader loader = loader("lent", Duration.ofMinutes(1));
		loader.stop();
		Thread stopper = Thread.ofVirtual().start(() -> {
			while (!Files.exists(directory.resolve("chargement/demarre"))) {
				Thread.onSpinWait();
			}
			loader.stop();
		});

		assertNotNull(loader.load(request).error());
		stopper.join();
	}

	/** La vraie commande, sans base : le fichier et la connexion arrivent jusqu'à elle. */
	@Test
	void theRealCommandIsLaunched() {
		HousingProcessLoader loader = new HousingProcessLoader(new JdbcConnectionDetails() {
			@Override
			public String getUsername() {
				return "sa";
			}

			@Override
			public String getPassword() {
				return "";
			}

			@Override
			public String getJdbcUrl() {
				return "jdbc:h2:mem:chargement";
			}
		}, "128m", Duration.ofMinutes(1));

		// H2 n'a pas les verrous de PostgreSQL : la commande démarre, se connecte et échoue
		assertTrue(loader.load(request).error().contains("rien n'a changé"));
		assertDoesNotThrow(() -> assertTrue(Files.readString(directory.resolve("chargement/sortie.txt"), StandardCharsets.ISO_8859_1).contains("pg_try_advisory_xact_lock")));
	}

	private static HousingProcessLoader loader(String mode, Duration timeout) {
		return new HousingProcessLoader(List.of(Path.of(System.getProperty("java.home"), "bin", "java").toString(), "-cp",
				System.getProperty("java.class.path"), FakeCommand.class.getName()), Map.of("MODE", mode), timeout);
	}

	static class FakeCommand {
		public static void main(String[] args) throws Exception {
			List<String> arguments = List.of(args);
			Path result = Path.of(arguments.getLast().substring("--resultat=".length()));
			Files.writeString(result.resolveSibling("demarre"), "");
			switch (System.getenv("MODE")) {
				case "lent" -> Thread.sleep(60_000);
				case "crash" -> throw new IllegalStateException("panne");
				default -> {
					boolean expected = arguments.containsAll(List.of("logements", "charger", "--source=ENEDIS", "--millesime=2025",
							"--communes=91027,91326", "--url=https://exemple.fr")) && arguments.stream().anyMatch(a -> a.endsWith("mon fichier.json"));
					Files.writeString(result, "{\"importId\":\"%s\",\"alreadyLoaded\":false,\"error\":%s}"
							.formatted(new UUID(0, 1), expected ? "null" : "\"arguments\""));
				}
			}
		}
	}
}
