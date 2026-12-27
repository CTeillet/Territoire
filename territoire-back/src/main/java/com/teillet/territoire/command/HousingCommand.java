package com.teillet.territoire.command;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingImportSummary;
import com.teillet.territoire.record.HousingLoadResult;
import com.teillet.territoire.repository.HousingImportRepository;
import com.teillet.territoire.service.IHousingImportService;
import com.teillet.territoire.service.impl.HousingImportService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.Banner;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

import javax.sql.DataSource;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Commande « logements » : {@code java -jar app.jar logements <action>} (README > Estimation des logements). Elle tourne
 * dans son propre processus, avec la seule connexion à la base : ni serveur web, ni traitements de nuit, ni mémoire
 * prise à l'API.
 */
@RequiredArgsConstructor
public class HousingCommand {
	public static final String NAME = "logements";
	public static final String RESULT_OPTION = "resultat";
	private static final String USAGE = """
			Usage : logements <action>
			  simuler  --fichier=<fichier> --millesime=<ex. 2026-02.b> --communes=<codes INSEE séparés par des virgules>
			           et --source=<bdnb (par défaut), ign, arcep ou enedis>
			  charger  mêmes options, plus --url=<adresse du fichier> (facultatif)
			           et --resultat=<fichier JSON à écrire, pour l'API> (facultatif)
			  activer  --import=<identifiant>
			  retour   réactive la version précédente
			  lister
			  purger   supprime ce qui ne sert ni à la version active ni à la précédente""";
	private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(ZoneId.of("Europe/Paris"));

	private final IHousingImportService service;
	private final PrintStream out;

	/** Contexte réduit à la source de données. Sans @Configuration : l'API ne doit pas le trouver en parcourant ses classes. */
	@ImportAutoConfiguration(DataSourceAutoConfiguration.class)
	static class Context {
	}

	/** @return code de sortie du processus */
	public static int launch(String[] args) {
		try (ConfigurableApplicationContext context = new SpringApplicationBuilder(Context.class)
				.web(WebApplicationType.NONE)
				.bannerMode(Banner.Mode.OFF)
				.logStartupInfo(false)
				.run()) {
			DataSource dataSource = context.getBean(DataSource.class);
			IHousingImportService service = new HousingImportService(new HousingImportRepository(new JdbcTemplate(dataSource)),
					new TransactionTemplate(new JdbcTransactionManager(dataSource)));
			return new HousingCommand(service, System.out).run(args);
		} catch (RuntimeException e) {
			// Rendu en code de sortie : sans System.exit, un fil d'exécution encore actif garderait le processus en vie
			e.printStackTrace();
			return 1;
		}
	}

	int run(String[] args) {
		ApplicationArguments arguments = new DefaultApplicationArguments(args);
		List<String> actions = arguments.getNonOptionArgs();
		try {
			switch (actions.size() == 1 ? actions.getFirst() : "") {
				case "simuler" -> {
					HousingImportRequest request = request(arguments);
					print(request.source(), service.simulate(request));
					out.println("Simulation : rien n'a été écrit.");
				}
				case "charger" -> load(arguments);
				case "activer" -> {
					service.activate(UUID.fromString(option(arguments, "import")));
					out.println("Import activé.");
				}
				case "retour" -> {
					service.rollback();
					out.println("Version précédente réactivée.");
				}
				case "lister" -> list();
				case "purger" -> out.println("Imports supprimés : " + service.purge());
				default -> {
					out.println(USAGE);
					return 2;
				}
			}
			return 0;
		} catch (IllegalArgumentException | IllegalStateException | IOException e) {
			out.println("Échec, rien n'a changé : " + e.getMessage());
			return 1;
		}
	}

	private void load(ApplicationArguments arguments) throws IOException {
		Path resultFile = arguments.containsOption(RESULT_OPTION) ? Path.of(option(arguments, RESULT_OPTION)) : null;
		try {
			HousingImportRequest request = request(arguments);
			IHousingImportService.LoadResult result = service.load(request);
			write(resultFile, new HousingLoadResult(result.importId(), result.alreadyLoaded(), null));
			print(request, result);
		} catch (IllegalArgumentException | IllegalStateException | IOException e) {
			write(resultFile, HousingLoadResult.failed(e.getMessage()));
			throw e;
		}
	}

	private static void write(Path file, HousingLoadResult result) throws IOException {
		if (file != null) {
			Files.write(file, JsonMapper.shared().writeValueAsBytes(result));
		}
	}

	private void print(HousingImportRequest request, IHousingImportService.LoadResult result) {
		if (result.alreadyLoaded()) {
			out.println("Fichier déjà chargé pour ces communes.");
		} else {
			print(request.source(), result.report());
		}
		out.println("Import " + result.importId() + ", à activer avec : " + NAME + " activer --import=" + result.importId());
	}

	private void list() {
		List<HousingImportSummary> imports = service.list();
		if (imports.isEmpty()) {
			out.println("Aucun import.");
		}
		for (HousingImportSummary item : imports) {
			out.printf("%s %s %s %s, chargé le %s, communes %s : %d %s, %d logements, %d lignes mises de côté%n",
					item.active() ? "*" : " ", item.id(), item.source(), item.vintage(), DATE.format(item.loadedAt()),
					item.perimeter(), item.groups(),
					HousingSourceType.BDNB.name().equals(item.source()) ? "groupes" : "lignes", item.housingCount(), item.rejects());
		}
	}

	private void print(HousingSourceType source, HousingImportReport report) {
		if (source != HousingSourceType.BDNB) {
			out.printf("Lignes gardées (%s) : %d %s%n", source.getLabel(), report.groups(), report.groupsByCommune());
			out.printf("  avec un nombre : %d, à zéro : %d, inconnu : %d%n", report.positiveGroups(), report.zeroGroups(), report.withoutValueGroups());
			out.printf("Lignes mises de côté : %d%n", report.rejects());
			return;
		}
		out.printf("Groupes de bâtiments : %d %s%n", report.groups(), report.groupsByCommune());
		out.printf("  avec logements : %d, soit %d logements%n", report.positiveGroups(), report.housingCount());
		out.printf("  à zéro : %d%n", report.zeroGroups());
		out.printf("  nombre inconnu : %d sans fiche foncière, %d sans valeur%n", report.withoutRecordGroups(), report.withoutValueGroups());
		out.printf("  emprise fictive : %d, emprise invalide : %d%n", report.fictiveGeometries(), report.invalidGeometries());
		out.printf("Adresses : %d, liens : %d, adresses liées mais absentes : %d%n", report.addresses(), report.links(), report.linksWithoutAddress());
		out.printf("Constructions : %d, emprise pour l'IGN : %s%n", report.constructions(), report.extent());
		out.printf("Lignes mises de côté : %d%n", report.rejects());
	}

	private static HousingImportRequest request(ApplicationArguments arguments) {
		Path file = Path.of(option(arguments, "fichier"));
		if (!Files.isRegularFile(file)) {
			throw new IllegalArgumentException("Fichier introuvable : " + file);
		}
		Set<String> communes = new TreeSet<>(Arrays.asList(option(arguments, "communes").trim().split("\\s*,\\s*")));
		HousingSourceType source = arguments.containsOption("source") ? source(option(arguments, "source")) : HousingSourceType.BDNB;
		return new HousingImportRequest(source, file, option(arguments, "millesime"), communes,
				arguments.containsOption("url") ? option(arguments, "url") : source.getUrl());
	}

	private static HousingSourceType source(String name) {
		return Arrays.stream(HousingSourceType.values()).filter(source -> source.name().equalsIgnoreCase(name)).findFirst()
				.orElseThrow(() -> new IllegalArgumentException("Source inconnue : " + name + " (bdnb, ign, arcep ou enedis)"));
	}

	private static String option(ApplicationArguments arguments, String name) {
		List<String> values = arguments.getOptionValues(name);
		if (values == null || values.size() != 1 || values.getFirst().isBlank()) {
			throw new IllegalArgumentException("Option --" + name + " obligatoire, une seule fois");
		}
		return values.getFirst();
	}
}
