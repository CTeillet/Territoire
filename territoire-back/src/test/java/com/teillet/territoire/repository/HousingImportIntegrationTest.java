package com.teillet.territoire.repository;

import com.teillet.territoire.dto.HousingDataDto;
import com.teillet.territoire.dto.HousingImportDto;
import com.teillet.territoire.dto.HousingImportReviewDto;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingImportSummary;
import com.teillet.territoire.service.IHousingImportService.LoadResult;
import com.teillet.territoire.service.IHousingUploadService;
import com.teillet.territoire.service.impl.HousingImportReviewService;
import com.teillet.territoire.service.impl.HousingImportService;
import com.teillet.territoire.utils.BdnbArchives;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

/**
 * Chargement, activation, retour arrière et purge des données de logements sur l'image PostGIS de production, avec les
 * migrations Flyway et le rôle de l'application (territoire_app, sans droit sur le schéma). Ignoré sans Docker ; la CI
 * en a un.
 */
@Testcontainers(disabledWithoutDocker = true)
class HousingImportIntegrationTest {
	private static final String APP_PASSWORD = "mot-de-passe-app";
	private static final int HOUSING = 518;

	@Container
	static final PostgreSQLContainer POSTGIS = new PostgreSQLContainer(
			DockerImageName.parse("postgis/postgis:17-3.6").asCompatibleSubstituteFor("postgres"))
			.withCopyFileToContainer(MountableFile.forHostPath(Path.of("..", "config", "postgres", "roles.sql")), "/tmp/roles.sql");

	private static DriverManagerDataSource dataSource;

	@TempDir
	private Path directory;
	private JdbcTemplate jdbc;
	private HousingImportService service;

	@BeforeAll
	static void migrate() throws Exception {
		ExecResult roles = POSTGIS.execInContainer("psql", "-U", POSTGIS.getUsername(), "-d", POSTGIS.getDatabaseName(),
				"-v", "ON_ERROR_STOP=1", "-v", "mot_de_passe_app=" + APP_PASSWORD, "-v", "mot_de_passe_exporter=x", "-f", "/tmp/roles.sql");
		assertEquals(0, roles.getExitCode(), roles.getStderr());
		Flyway.configure().dataSource(POSTGIS.getJdbcUrl(), POSTGIS.getUsername(), POSTGIS.getPassword())
				.locations("classpath:db/migration").baselineOnMigrate(true).baselineVersion("1").load().migrate();
		dataSource = new DriverManagerDataSource(POSTGIS.getJdbcUrl(), "territoire_app", APP_PASSWORD);
	}

	@BeforeEach
	void setUp() {
		jdbc = new JdbcTemplate(dataSource);
		jdbc.update("DELETE FROM housing_snapshot");
		jdbc.update("DELETE FROM housing_import");
		service = new HousingImportService(new HousingImportRepository(jdbc),
				new TransactionTemplate(new JdbcTransactionManager(dataSource)));
	}

	@Test
	void simulationWritesNothing() throws IOException {
		assertEquals(HOUSING, service.simulate(request(BdnbArchives.juvisy(), "a.zip")).housingCount());

		assertEquals(0, count("housing_import"));
		assertEquals(0, count("housing_group"));
	}

	@Test
	void loadedDataKeepsItsProvenanceAndItsProjection() throws IOException {
		LoadResult result = service.load(request(BdnbArchives.juvisy(), "a.zip"));

		assertEquals(10, count("housing_group"));
		assertEquals(result.report().links(), count("housing_group_address"));
		assertEquals(result.report().addresses(), count("housing_address"));
		assertEquals(26, count("housing_construction"));
		assertEquals(26, jdbc.queryForObject("SELECT count(*) FROM housing_construction WHERE height > 0 AND fictive_height IS NOT NULL", Integer.class));
		assertEquals(26, count("housing_construction_ign"));
		assertTrue(count("housing_construction_address") > 20);
		assertEquals(result.report().addresses(), count("housing_address_match"));
		assertEquals(HOUSING, jdbc.queryForObject("SELECT sum(housing_count) FROM housing_group", Integer.class));
		assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM housing_group WHERE NOT has_land_record AND housing_count IS NULL", Integer.class));
		assertEquals("BDNB|2026-02.b|91326|a.zip|64|10|518", jdbc.queryForObject("""
				SELECT concat_ws('|', source, vintage, perimeter, file_name, length(sha256), group_count, housing_count)
				FROM housing_import""", String.class));
		// Juvisy en longitude et latitude, surfaces en mètres
		assertTrue(jdbc.queryForObject("""
				SELECT bool_and(ST_Within(ST_Transform(geom, 4326), ST_MakeEnvelope(2.34, 48.67, 2.41, 48.71, 4326))
					AND ST_Area(geom) BETWEEN 1 AND 20000) FROM housing_group""", Boolean.class));
		// Chargé ne veut pas dire actif
		assertFalse(service.list().getFirst().active());
	}

	@Test
	void sameFileIsLoadedOnce() throws IOException {
		HousingImportRequest request = request(BdnbArchives.juvisy(), "a.zip");
		UUID first = service.load(request).importId();

		LoadResult second = service.load(request);

		assertTrue(second.alreadyLoaded());
		assertEquals(first, second.importId());
		assertEquals(10, count("housing_group"));
	}

	@Test
	void failedLoadLeavesNothingAndCanBeRetried() throws IOException {
		UUID active = service.load(request(BdnbArchives.juvisy(), "a.zip")).importId();
		service.activate(active);
		// Le dernier fichier lu est refusé, après l'écriture des groupes
		BdnbArchives broken = version("2").edit("adresse", csv -> csv.replaceFirst("libelle_adresse", "libelle"));

		assertThrows(IllegalArgumentException.class, () -> service.load(request(broken, "b.zip")));

		assertEquals(1, count("housing_import"));
		assertEquals(10, count("housing_group"));
		assertEquals(List.of(active), activeImports());
		assertFalse(service.load(request(version("2"), "b.zip")).alreadyLoaded());
	}

	@Test
	void rejectedLinesAreKeptWithTheirReason() throws IOException {
		service.load(request(BdnbArchives.juvisy().edit("adresse", csv -> csv + "x;y\n"), "a.zip"));

		assertEquals("adresse.csv|Nombre de colonnes inattendu : 2", jdbc.queryForObject(
				"SELECT file_name || '|' || reason FROM housing_import_reject", String.class));
	}

	@Test
	void rollbackSkipsAVersionAlreadyDiscarded() throws IOException {
		UUID a = service.load(request(version("1"), "a.zip")).importId();
		UUID b = service.load(request(version("2"), "b.zip")).importId();
		UUID c = service.load(request(version("3"), "c.zip")).importId();
		service.activate(a);
		assertThrows(IllegalStateException.class, () -> service.activate(a));
		assertThrows(IllegalStateException.class, () -> service.rollback());
		service.activate(b);
		assertEquals(List.of(b), activeImports());

		service.rollback();
		assertEquals(List.of(a), activeImports());
		service.activate(c);
		service.rollback();

		assertEquals(List.of(a), activeImports(), "b avait été écarté : on revient à a");
		assertThrows(IllegalArgumentException.class, () -> service.activate(UUID.randomUUID()));
	}

	@Test
	void observationsAreLoadedAndPurgedWithTheirImport() throws IOException {
		UUID bdnb = service.load(request(BdnbArchives.juvisy(), "a.zip")).importId();
		service.activate(bdnb);
		String page = "{\"total\":1,\"results\":[{\"adresse\":\"14 RUE DE CHATILLON\",\"annee\":\"2025\",\"code_commune\":\"91326\",\"nombre_de_logements\":32}]}";
		HousingImportRequest request = new HousingImportRequest(HousingSourceType.ENEDIS, Files.writeString(directory.resolve("enedis.json"), page),
				"2025", Set.of("91326"), "https://opendata.enedis.fr");
		UUID enedis = service.load(request).importId();
		service.activate(enedis);

		assertTrue(service.load(request).alreadyLoaded());
		assertEquals(Set.of(bdnb, enedis), Set.copyOf(activeImports()));
		assertEquals("14 RUE CHATILLON|32|2025", jdbc.queryForObject(
				"SELECT concat_ws('|', match_label, housing_count, period) FROM housing_observation", String.class));
		jdbc.update("DELETE FROM housing_snapshot");
		jdbc.update("DELETE FROM housing_import");
		assertEquals(0, count("housing_observation") + count("housing_construction") + count("housing_address_match"));
	}

	/** Une autre source garde son import quand celui de la BDNB change. */
	@Test
	void activationKeepsTheOtherSources() throws IOException {
		UUID a = service.load(request(version("1"), "a.zip")).importId();
		service.activate(a);
		UUID other = UUID.randomUUID();
		jdbc.update("""
				INSERT INTO housing_import SELECT ?, 'ARCEP', vintage, perimeter, file_name, sha256, reader_version, licence,
					source_url, loaded_at, 0, 0, 0, 0 FROM housing_import WHERE id = ?""", other, a);
		service.activate(other);
		UUID b = service.load(request(version("2"), "b.zip")).importId();

		service.activate(b);

		assertEquals(Set.of(b, other), Set.copyOf(activeImports()));
	}

	/** Ce que montre l'interface avant d'activer un import. */
	@Test
	void importsAreComparedBeforeActivation() throws IOException {
		HousingImportReviewRepository reviews = new HousingImportReviewRepository(jdbc);
		IHousingUploadService uploads = mock(IHousingUploadService.class);
		HousingImportReviewService review = new HousingImportReviewService(reviews, uploads);
		assertEquals(List.of(), reviews.findActiveCommunes());
		assertEquals(Optional.empty(), reviews.findActiveExtent());
		assertEquals(new HousingDataDto(null, List.of(), false), review.getData());
		UUID first = service.load(request(BdnbArchives.juvisy(), "a.zip")).importId();
		assertNull(review.review(first).current(), "rien à comparer la première fois");
		service.activate(first);
		String lost = jdbc.queryForObject("SELECT group_id FROM housing_group ORDER BY housing_count DESC NULLS LAST LIMIT 1", String.class);
		correct(lost);
		BdnbArchives smaller = BdnbArchives.juvisy();
		for (String file : List.of("batiment_groupe", "batiment_groupe_ffo_bat", "batiment_groupe_synthese_propriete_usage",
				"rel_batiment_groupe_adresse", "batiment_construction", "rel_batiment_groupe_bdtopo_bat")) {
			smaller.edit(file, csv -> csv.lines().filter(line -> !line.contains(lost)).collect(Collectors.joining("\n", "", "\n")));
		}
		UUID second = service.load(request(smaller.edit("adresse", csv -> csv + "x;y\n"), "b.zip")).importId();

		HousingImportReviewDto result = review.review(second);

		assertEquals(first, result.current().id());
		HousingImportReviewDto.CommuneDto juvisy = result.communes().getFirst();
		assertEquals("91326", juvisy.code());
		assertTrue(juvisy.name().startsWith("Juvisy"), juvisy.name());
		assertEquals(new HousingImportReviewDto.CountsDto(10, HOUSING, 2), juvisy.before());
		assertEquals(9, juvisy.after().records());
		assertEquals(List.of("1 Rue Haute"), result.lostCorrections());
		assertEquals(2, result.alerts().size(), result.alerts().toString());
		assertEquals(List.of(new HousingImportReviewDto.RejectDto("Nombre de colonnes inattendu : 2", 1)), result.rejects());
		assertEquals(Set.of("91326"), reviews.findActivePerimeter(HousingSourceType.BDNB));
		assertFalse(reviews.canRollback());
		service.activate(second);
		assertTrue(reviews.canRollback());
		assertEquals(List.of(false, true), reviews.findImports().stream().map(HousingImportDto::previous).toList());
		assertEquals(9, reviews.findActiveCommunes().getFirst().buildings());
		assertTrue(reviews.findActiveExtent().orElseThrow().matches("\\d+,\\d+,\\d+,\\d+"), "attendue ainsi par l'IGN");
		jdbc.update("DELETE FROM housing_correction");
	}

	@Test
	void sourcesWithoutCommunesAreComparedAsAWhole() throws IOException {
		HousingImportReviewService review = new HousingImportReviewService(new HousingImportReviewRepository(jdbc), mock(IHousingUploadService.class));
		String page = "{\"numberMatched\":1,\"features\":[{\"properties\":{\"cleabs\":\"a\",\"nombre_de_logements\":%d}}]}";
		UUID first = service.load(ign(page.formatted(8))).importId();
		assertNull(review.review(first).communes().getFirst().before());
		service.activate(first);

		HousingImportReviewDto result = review.review(service.load(ign(page.formatted(3))).importId());

		assertNull(result.communes().getFirst().code());
		assertEquals(List.of("Toutes les communes perd plus de 10 % de ses logements (3 au lieu de 8)"), result.alerts());
	}

	/** La base elle-même refuse un second envoi ouvert. */
	@Test
	void onlyOneUploadIsOpenAtATime() {
		String insert = """
				INSERT INTO housing_upload (id, source, file_name, file_size, status, author, created_at, updated_at)
				VALUES (gen_random_uuid(), 'BDNB', 'a.zip', 1, ?, 'a@b.fr', now(), now())""";
		jdbc.update(insert, "LOADED");
		jdbc.update(insert, "LOADED");
		jdbc.update(insert, "FAILED");

		assertThrows(DuplicateKeyException.class, () -> jdbc.update(insert, "RECEIVING"));
		jdbc.update("DELETE FROM housing_upload");
	}

	private HousingImportRequest ign(String content) throws IOException {
		return new HousingImportRequest(HousingSourceType.IGN, Files.writeString(directory.resolve("ign.json"), content), "2026-12", Set.of("91326"), "x");
	}

	private void correct(String groupId) {
		jdbc.update("""
				INSERT INTO housing_correction (id, group_id, kind, corrected_total, outside_count, reason, origin, author, created_at, source,
					vintage, ban_keys, label, geom)
				SELECT gen_random_uuid(), group_id, 'TOTAL', 3, 0, 'Vu', 'MANUAL', 'a@b.fr', now(), 'BDNB', 'x', '{}', '1 Rue Haute', geom
				FROM housing_group WHERE group_id = ?""", groupId);
	}

	@Test
	void purgeKeepsTheActiveAndPreviousVersions() throws IOException {
		assertEquals(0, service.purge());
		UUID a = service.load(request(version("1"), "a.zip")).importId();
		UUID b = service.load(request(version("2"), "b.zip")).importId();
		UUID c = service.load(request(version("3"), "c.zip")).importId();
		service.activate(a);
		service.activate(b);
		service.activate(c);
		UUID waiting = service.load(request(version("4"), "d.zip")).importId();

		assertEquals(1, service.purge());

		assertEquals(Set.of(b, c, waiting), Set.copyOf(service.list().stream().map(HousingImportSummary::id).toList()));
		assertEquals(30, count("housing_group"));
		service.rollback();
		assertEquals(List.of(b), activeImports());
	}

	@Test
	void concurrentWritesAreRefused() throws IOException {
		UUID a = service.load(request(BdnbArchives.juvisy(), "a.zip")).importId();
		HousingImportRepository other = new HousingImportRepository(jdbc);
		new TransactionTemplate(new JdbcTransactionManager(dataSource)).executeWithoutResult(status -> {
			assertTrue(other.tryLock());
			// Autre connexion, comme un second processus
			DriverManagerDataSource second = new DriverManagerDataSource(POSTGIS.getJdbcUrl(), "territoire_app", APP_PASSWORD);
			HousingImportService concurrent = new HousingImportService(new HousingImportRepository(new JdbcTemplate(second)),
					new TransactionTemplate(new JdbcTransactionManager(second)));
			assertThrows(IllegalStateException.class, () -> concurrent.activate(a));
		});
		service.activate(a);
		assertEquals(List.of(a), activeImports());
	}

	/** Même contenu, empreinte différente. */
	private static BdnbArchives version(String number) throws IOException {
		return BdnbArchives.juvisy().edit("batiment_groupe_synthese_propriete_usage",
				csv -> csv + "bdnb-bg-AILLEURS-" + number + ";\"91\";Tertiaire\n");
	}

	private HousingImportRequest request(BdnbArchives archive, String name) throws IOException {
		return new HousingImportRequest(HousingSourceType.BDNB, archive.write(directory.resolve(name)), "2026-02.b", Set.of("91326"), "https://www.bdnb.io/download/");
	}

	private List<UUID> activeImports() {
		return service.list().stream().filter(HousingImportSummary::active).map(HousingImportSummary::id).toList();
	}

	private int count(String table) {
		return jdbc.queryForObject("SELECT count(*) FROM " + table, Integer.class);
	}
}
