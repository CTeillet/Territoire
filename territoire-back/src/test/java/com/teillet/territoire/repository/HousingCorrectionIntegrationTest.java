package com.teillet.territoire.repository;

import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingCorrectionDto;
import com.teillet.territoire.dto.HousingCorrectionRequestDto;
import com.teillet.territoire.dto.HousingCorrectionRequestDto.PartDto;
import com.teillet.territoire.dto.HousingBreakdownDto;
import com.teillet.territoire.dto.HousingGroupDetailDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.dto.HousingPreviewDto;
import com.teillet.territoire.dto.HousingPreviewRequestDto;
import com.teillet.territoire.dto.HousingSettingsDto;
import com.teillet.territoire.dto.HousingSourceStatusDto;
import com.teillet.territoire.dto.HousingSuspendedDto;
import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingCondition;
import com.teillet.territoire.enums.HousingCorrectionEnd;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingInsight;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingPreviewState;
import com.teillet.territoire.enums.HousingReview;
import com.teillet.territoire.enums.HousingSourceState;
import com.teillet.territoire.enums.HousingStatus;
import com.teillet.territoire.exception.NotFoundException;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.service.ISettingService;
import com.teillet.territoire.service.impl.HousingCorrectionService;
import com.teillet.territoire.service.impl.HousingEstimateService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Corrections manuelles sur l'image PostGIS de production, avec le rôle de l'application. Mêmes formes que
 * HousingEstimateIntegrationTest : des rectangles en mètres.
 */
@Testcontainers(disabledWithoutDocker = true)
class HousingCorrectionIntegrationTest {
	private static final String APP_PASSWORD = "mot-de-passe-app";
	private static final String AUTHOR = "a@b.fr";
	private static final UUID IMPORT = UUID.randomUUID();

	@Container
	static final PostgreSQLContainer POSTGIS = new PostgreSQLContainer(
			DockerImageName.parse("postgis/postgis:17-3.6").asCompatibleSubstituteFor("postgres"))
			.withCopyFileToContainer(MountableFile.forHostPath(Path.of("..", "config", "postgres", "roles.sql")), "/tmp/roles.sql");

	private static JdbcTemplate jdbc;

	private final ISettingService settings = mock(ISettingService.class);
	private HousingEstimateService service;
	private HousingCorrectionService corrections;
	private UUID west;
	private UUID east;
	private UUID shops;

	@BeforeAll
	static void migrate() throws Exception {
		ExecResult roles = POSTGIS.execInContainer("psql", "-U", POSTGIS.getUsername(), "-d", POSTGIS.getDatabaseName(),
				"-v", "ON_ERROR_STOP=1", "-v", "mot_de_passe_app=" + APP_PASSWORD, "-v", "mot_de_passe_exporter=x", "-f", "/tmp/roles.sql");
		assertEquals(0, roles.getExitCode(), roles.getStderr());
		Flyway.configure().dataSource(POSTGIS.getJdbcUrl(), POSTGIS.getUsername(), POSTGIS.getPassword())
				.locations("classpath:db/migration").baselineOnMigrate(true).baselineVersion("1").load().migrate();
		jdbc = new JdbcTemplate(new DriverManagerDataSource(POSTGIS.getJdbcUrl(), "territoire_app", APP_PASSWORD));
	}

	@BeforeEach
	void setUp() {
		jdbc.update("UPDATE housing_correction SET moved_from = NULL");
		jdbc.update("DELETE FROM housing_correction");
		jdbc.update("DELETE FROM housing_snapshot");
		jdbc.update("DELETE FROM housing_import");
		jdbc.update("DELETE FROM block");
		jdbc.update("DELETE FROM territory");
		jdbc.update("DELETE FROM city");
		configure(true, 95, 25);
		service = new HousingEstimateService(new HousingEstimateRepository(jdbc), new HousingEvidenceRepository(jdbc), new HousingCorrectionRepository(jdbc), settings);
		corrections = new HousingCorrectionService(new HousingCorrectionRepository(jdbc), service, Clock.systemUTC());

		UUID town = city("Ville", false);
		// Deux pâtés mitoyens : le territoire est leur union
		west = territory("Ouest", town, false);
		block(west, 0, 0, 100, 100);
		block(west, 100, 0, 200, 100);
		east = territory("Est", town, false);
		block(east, 200, 0, 300, 100);
		shops = territory("MC01", city("Commerces", true), false);
		block(shops, 500, 0, 600, 100);
		block(territory("Ancien", town, true), 0, 0, 300, 100);

		jdbc.update("""
				INSERT INTO housing_import VALUES (?, 'BDNB', '2026-02.b', '91326', 'a.zip', repeat('0', 64), 1, 'Licence', 'https://exemple.test',
					now(), 0, 0, 0, 0)""", IMPORT);
		group("deux-pates", 10, 90, 10, 110, 30);
		group("contre-la-limite", 5, 180, 10, 200, 30);
		group("partage", 40, 190, 40, 210, 60);
		group("deborde", 7, 280, 10, 304, 20);
		group("proche", 3, 310, 10, 320, 20);
		group("loin", 20, 400, 10, 410, 20);
		group("loin-aussi", 2, 420, 10, 430, 20);
		group("activites", 4, 510, 10, 520, 20);
		group("inconnu", null, 20, 40, 24, 44);
		jdbc.update("""
				INSERT INTO housing_group VALUES (?, 'croise', '91326', NULL, false, NULL, NULL, false, false,
					ST_GeomFromText('MULTIPOLYGON(((650020 6840060,650040 6840080,650040 6840060,650020 6840080,650020 6840060)))', 2154))""", IMPORT);
		jdbc.update("INSERT INTO housing_address VALUES (?, 'b1', '91326', '1 Rue Haute 91260 Juvisy', NULL)", IMPORT);
		jdbc.update("INSERT INTO housing_address VALUES (?, 'b2', '91326', '2 Rue Basse 91260 Juvisy', NULL)", IMPORT);
		address("partage", "b1");
		address("partage", "b2");
		address("loin", "b2");
		address("loin", "absente");
	}

	@Test
	void distributionIsCountedInEachTerritoryWithItsRemainder() {
		activate();
		save("partage", null, distribution(null, 5, part(west, 10), part(east, 20)));

		HousingGroupDetailDto detail = service.getGroup("partage");
		HousingCorrectionDto correction = detail.group().correction();
		assertEquals(5, correction.remainder());
		assertEquals(40, correction.total());
		assertEquals(AUTHOR, correction.author());
		assertEquals(HousingOrigin.MANUAL, correction.origin());
		assertTrue(correction.reviews().isEmpty());
		assertTrue(detail.geometry().contains("MultiPolygon"));
		assertEquals(List.of("Ouest", "Est"), detail.territories().stream().map(HousingGroupDetailDto.NeighbourDto::name).sorted((a, b) -> b.compareTo(a)).toList());
		assertEquals(40, detail.sources().getFirst().housingCount());

		assertEquals(25, total(west).housingCount(), "15 automatiques et 10 répartis");
		assertEquals(10, total(west).correctedHousing());
		assertEquals(5, total(west).sharedHousing(), "le reste seulement");
		assertEquals(HousingStatus.TO_DISTRIBUTE, total(east).status());
		HousingControlDto control = service.getControl();
		single(control.shared(), "partage");
		single(control.corrected(), "partage");
		assertTrue(control.review().isEmpty());

		// Répartition complète : plus rien à répartir, et le bâtiment reste visible depuis chaque territoire
		save("partage", correction.id(), distribution(null, 0, part(west, 10), part(east, 30)));
		assertEquals(0, total(west).sharedBuildings());
		assertTrue(service.getControl().shared().isEmpty());
		assertTrue(service.getBuildings(east).stream().anyMatch(group -> group.id().equals("partage")));
		List<HousingCorrectionDto> history = service.getGroup("partage").history();
		assertEquals(1, history.size());
		assertEquals(HousingCorrectionEnd.REPLACED, history.getFirst().endReason());
		assertEquals(2, history.getFirst().parts().size());

		corrections.withdraw(active("partage"), AUTHOR);
		assertEquals(15, total(west).housingCount());
		assertEquals(40, total(west).sharedHousing());
		assertEquals(2, service.getGroup("partage").history().size());
	}

	@Test
	void totalAndExclusion() {
		activate();
		assertEquals(1, total(west).unknownToCheck());
		save("croise", null, request(null, HousingCorrectionKind.TOTAL, 6, 0, List.of()));
		save("deux-pates", null, request(null, HousingCorrectionKind.EXCLUSION, null, 0, List.of()));

		TerritoryHousingDto westTotal = total(west);
		assertEquals(0, westTotal.unknownToCheck());
		assertEquals(11, westTotal.housingCount(), "5 automatiques et 6 corrigés, sans les 10 exclus");
		assertEquals(6, westTotal.correctedHousing());
		HousingGroupDto excluded = service.getGroup("deux-pates").group();
		assertEquals(HousingPlacement.EXCLUDED, excluded.placement());
		assertEquals(10, excluded.housingCount());

		// Bâtiments hors territoire : l'un exclu, l'autre attribué ; ils quittent la liste des éloignés
		save("loin", null, request(null, HousingCorrectionKind.EXCLUSION, null, 0, List.of()));
		save("loin-aussi", null, distribution(null, 0, part(east, 2)));
		assertEquals(0, service.getFar("", 0).total());
		assertEquals(2, total(east).housingCount());
		assertEquals(4, service.getControl().corrected().size());
	}

	@Test
	void outlineProposalIsOnlyAppliedOnceAccepted() {
		group("deborde-a-peine", 30, 103, 70, 203, 80);
		activate();

		List<HousingHypothesisDto> hypotheses = service.getGroup("deborde-a-peine").hypotheses();
		assertEquals(1, hypotheses.size());
		assertEquals(List.of(new HousingPart(west, "Ouest", 30)), hypotheses.getFirst().parts());
		assertEquals(15, total(west).housingCount(), "une proposition ne compte pas");
		assertTrue(service.getGroup("partage").hypotheses().isEmpty());

		save("deborde-a-peine", null, new HousingCorrectionRequestDto(null, HousingCorrectionKind.DISTRIBUTION, null, 0, List.of(part(west, 30)), "ok", HousingOrigin.OUTLINE));
		assertEquals(HousingOrigin.OUTLINE, service.getGroup("deborde-a-peine").group().correction().origin());
		assertEquals(45, total(west).housingCount());
		// Modifiée, ce n'est plus la proposition
		save("deborde-a-peine", active("deborde-a-peine"), new HousingCorrectionRequestDto(active("deborde-a-peine"), HousingCorrectionKind.DISTRIBUTION, null, 1, List.of(part(west, 29)), "ok", HousingOrigin.OUTLINE));
		assertEquals(HousingOrigin.MANUAL, service.getGroup("deborde-a-peine").group().correction().origin());
	}

	@Test
	void sourcesProposeADistributionThatFollowsThem() {
		construction("partage", "p1", "o1", 190, 40, 200, 60);
		construction("partage", "p2", "o2", 200, 40, 210, 60);
		jdbc.update("UPDATE housing_construction SET height = 17.5, fictive_height = false WHERE construction_id = 'p1'");
		activate();
		UUID ign = source("IGN");
		observation(ign, "o1", null, null, 25);
		observation(ign, "o2", null, null, 15);

		HousingGroupDetailDto detail = service.getGroup("partage");
		HousingHypothesisDto proposal = detail.hypotheses().getFirst();
		assertEquals(HousingOrigin.IGN, proposal.origin());
		assertTrue(proposal.proposal(), proposal.conditions()::toString);
		assertEquals(List.of(new HousingPart(west, "Ouest", 25), new HousingPart(east, "Est", 15)), proposal.parts());
		assertEquals(List.of("BDNB", "IGN"), detail.sources().stream().filter(source -> source.vintage() != null).map(HousingGroupDetailDto.SourceValueDto::name).toList());
		assertEquals(4, detail.sources().size(), "les sources non chargées aussi");
		assertEquals(40, detail.sources().get(1).reading().total());
		assertEquals(List.of("Ouest", "Est"), detail.breakdown().constructions().stream().map(HousingBreakdownDto.ConstructionDto::place).toList());
		assertEquals(17.5, detail.breakdown().constructions().getFirst().height());
		assertNull(detail.breakdown().constructions().getLast().height(), "inconnue : import d'avant la V15");
		for (String shape : List.of("\"p1\"", "\"p2\"", "coordinates")) {
			assertTrue(detail.shapes().contains(shape), detail::shapes);
		}
		assertEquals("{}", service.getGroup("deborde").shapes(), "sans détail des constructions");
		assertTrue(single(service.getControl().shared(), "partage").insights().contains(HousingInsight.PROPOSAL));
		assertEquals(15, total(west).housingCount(), "rien n'est compté avant validation");

		save("partage", null, new HousingCorrectionRequestDto(null, HousingCorrectionKind.DISTRIBUTION, null, 0,
				List.of(part(west, 25), part(east, 15)), "ok", HousingOrigin.IGN));
		HousingGroupDto corrected = single(service.getControl().corrected(), "partage");
		assertEquals(HousingOrigin.IGN, corrected.correction().origin());
		assertTrue(corrected.correction().reviews().isEmpty());

		// Nouvelle version de la source : la décision reste appliquée, à revoir
		UUID next = source("IGN");
		observation(next, "o1", null, null, 20);
		observation(next, "o2", null, null, 20);
		assertEquals(Set.of(HousingReview.SOURCE_CHANGED), single(service.getControl().review(), "partage").correction().reviews());
		assertEquals(40, total(west).housingCount());
		assertEquals(Set.of(HousingReview.SOURCE_CHANGED), service.preview(west, drawn(0, 0, 10, 10)).map(preview ->
				service.getGroup("partage").group().correction().reviews()).orElseThrow());
	}

	@Test
	void addressesAreMatchedByKeyThenByUniqueLabel() {
		jdbc.update("UPDATE housing_address SET geom = ST_SetSRID(ST_MakePoint(650195, 6840050), 2154) WHERE ban_key = 'b1'");
		jdbc.update("UPDATE housing_address SET geom = ST_SetSRID(ST_MakePoint(650205, 6840050), 2154) WHERE ban_key = 'b2'");
		jdbc.update("INSERT INTO housing_address_match VALUES (?, 'b1', '91326', '1 RUE HAUTE')", IMPORT);
		jdbc.update("INSERT INTO housing_address_match VALUES (?, 'b2', '91326', '2 RUE BASSE')", IMPORT);
		jdbc.update("DELETE FROM housing_group_address WHERE group_id = 'loin'");
		construction("partage", "p1", "o1", 190, 40, 210, 60);
		activate();
		UUID arcep = source("ARCEP");
		observation(arcep, "i1", "b1", "1 AUTRE RUE", 20);
		observation(arcep, "i2", "b1", "1 RUE HAUTE", 4);
		// Clé inconnue : retrouvée par son libellé
		observation(arcep, "i3", "ancienne", "2 RUE BASSE", 16);

		HousingHypothesisDto proposal = service.getGroup("partage").hypotheses().getFirst();
		assertEquals(HousingOrigin.ARCEP, proposal.origin());
		assertTrue(proposal.proposal(), proposal.conditions()::toString);
		assertEquals(List.of(new HousingPart(west, "Ouest", 24), new HousingPart(east, "Est", 16)), proposal.parts());

		// Libellé porté par deux adresses de la commune : on ne choisit pas
		jdbc.update("INSERT INTO housing_address VALUES (?, 'b3', '91326', '2 Rue Basse 91260 Juvisy', NULL)", IMPORT);
		jdbc.update("INSERT INTO housing_address_match VALUES (?, 'b3', '91326', '2 RUE BASSE')", IMPORT);
		assertEquals(16, service.getGroup("partage").hypotheses().getFirst().remainder());

		// Adresse qui dessert aussi un autre bâtiment habité
		address("loin", "b1");
		assertTrue(service.getGroup("partage").hypotheses().getFirst().conditions().stream()
				.anyMatch(item -> item.condition() == HousingCondition.OWN && !item.problems().isEmpty()));
	}

	@Test
	void sourcesShowWhatIsLoaded() {
		assertEquals(List.of(HousingSourceState.LOADED, HousingSourceState.MISSING, HousingSourceState.MISSING, HousingSourceState.MISSING),
				service.getSources().stream().map(HousingSourceStatusDto::state).toList());
		activate();
		jdbc.update("UPDATE housing_import SET reader_version = 1");
		source("IGN");
		jdbc.update("""
				INSERT INTO housing_import VALUES (?, 'IGN', 'suivant', '91326', 'b.json', repeat('1', 64), 1, 'Licence', 'https://exemple.test',
					now() + interval '1 hour', 0, 0, 0, 0)""", UUID.randomUUID());
		List<HousingSourceStatusDto> sources = service.getSources();
		assertEquals(HousingSourceState.OUTDATED, sources.getFirst().state(), "chargée avant le détail des constructions");
		assertNull(sources.getFirst().pending());
		assertEquals(HousingSourceState.ACTIVE, sources.get(1).state());
		assertEquals("suivant", sources.get(1).pending());
	}

	@Test
	void onlyTheLastYearCounts() {
		jdbc.update("UPDATE housing_address SET geom = ST_SetSRID(ST_MakePoint(650195, 6840050), 2154) WHERE ban_key = 'b1'");
		jdbc.update("INSERT INTO housing_address_match VALUES (?, 'b1', '91326', '1 RUE HAUTE')", IMPORT);
		activate();
		UUID enedis = source("ENEDIS");
		jdbc.update("INSERT INTO housing_observation VALUES (?, 'a', '2024', '91326', NULL, NULL, '1 RUE HAUTE', 99, NULL)", enedis);
		jdbc.update("INSERT INTO housing_observation VALUES (?, 'a', '2025', '91326', NULL, NULL, '1 RUE HAUTE', 12, NULL)", enedis);
		assertEquals(12, service.getGroup("partage").sources().getLast().housingCount());
		assertEquals(List.of(12, 99), service.getGroup("partage").breakdown().addresses().getFirst().history().stream()
				.map(HousingBreakdownDto.YearDto::housingCount).toList());
		assertFalse(single(service.getControl().shared(), "partage").insights().contains(HousingInsight.PROPOSAL), "Enedis seul ne propose rien");
	}

	@Test
	void invalidCorrectionsAreRefused() {
		activate();
		refused("partage", distribution(null, 0, part(west, 41)), "41 logements pour un total de 40");
		refused("partage", distribution(null, 1, part(west, 20), part(east, 20)), "41 logements pour un total de 40");
		refused("partage", distribution(null, 0), "Aucun logement");
		refused("partage", distribution(null, 0, part(west, 1), part(west, 2)), "deux fois");
		refused("partage", distribution(null, 0, part(shops, 1)), "zone d'activités");
		refused("partage", distribution(null, 0, part(UUID.randomUUID(), 1)), "plus en service");
		refused("inconnu", distribution(null, 0, part(west, 1)), "inconnu");
		refused("partage", request(null, HousingCorrectionKind.TOTAL, null, 0, List.of()), "obligatoire");
		refused("partage", request(null, HousingCorrectionKind.EXCLUSION, null, 3, List.of()), "Seule une répartition");
		assertThrows(NotFoundException.class, () -> save("absent", null, distribution(null, 0, part(west, 1))));
		assertThrows(NotFoundException.class, () -> corrections.withdraw(UUID.randomUUID(), AUTHOR));
		assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM housing_correction", Integer.class));
		configure(false, 95, 25);
		assertThrows(NotFoundException.class, () -> service.getGroup("partage"));
	}

	@Test
	void secondOfTwoConcurrentCorrectionsIsRefused() {
		activate();
		save("partage", null, distribution(null, 0, part(west, 40)));
		UUID first = active("partage");
		assertThrows(IllegalStateException.class, () -> save("partage", null, distribution(null, 0, part(east, 40))));

		// Les deux ont lu la même situation avant d'écrire : la base tranche
		HousingCorrectionRepository repository = new HousingCorrectionRepository(jdbc);
		HousingCorrection same = repository.findActive().getFirst();
		HousingCorrection second = new HousingCorrection(UUID.randomUUID(), same.groupId(), same.kind(), null, 40, 0, List.of(), Map.of(), "x",
				HousingOrigin.MANUAL, AUTHOR, Instant.now(), null, null, null, null);
		assertThrows(DuplicateKeyException.class, () -> repository.insert(second, service.getEstimates().source(), null));
		corrections.withdraw(first, AUTHOR);
		assertThrows(IllegalStateException.class, () -> corrections.withdraw(first, AUTHOR));
	}

	@Test
	void correctionSurvivesANewImportAndSaysWhatChanged() {
		activate();
		save("partage", null, distribution(null, 0, part(west, 15), part(east, 20)));
		UUID next = reimport();
		assertTrue(correction("partage").reviews().isEmpty(), "bâtiment inchangé");

		jdbc.update("UPDATE housing_group SET housing_count = 30, geom = ST_Multi(ST_MakeEnvelope(650190, 6840040, 650230, 6840060, 2154)) "
				+ "WHERE import_id = ? AND group_id = 'partage'", next);
		reimport();
		HousingCorrectionDto changed = correction("partage");
		assertEquals(Set.of(HousingReview.TOTAL_CHANGED, HousingReview.SHAPE_CHANGED, HousingReview.TERRITORIES_CHANGED), changed.reviews());
		assertEquals(40, changed.total(), "le total décidé reste appliqué");
		assertEquals(5, changed.remainder());
		assertEquals(30, service.getGroup("partage").sources().getFirst().housingCount());
		single(service.getControl().review(), "partage");

		// Confirmer la même décision sur les données actuelles la remet à jour
		save("partage", changed.id(), distribution(40, 0, part(west, 15), part(east, 20)));
		assertTrue(correction("partage").reviews().isEmpty());
		assertTrue(correction("partage").totalCorrected());

		// La purge des imports ne touche pas aux corrections
		jdbc.update("DELETE FROM housing_import i WHERE NOT EXISTS (SELECT 1 FROM housing_snapshot_import s WHERE s.import_id = i.id)");
		assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM housing_correction", Integer.class));
	}

	@Test
	void missingBuildingKeepsItsCorrectionUntilItIsMoved() {
		activate();
		save("partage", null, distribution(null, 0, part(west, 15), part(east, 25)));
		UUID next = reimport();
		jdbc.update("INSERT INTO housing_group SELECT import_id, 'nouveau', insee_code, 41, has_land_record, land_usage, main_usage, fictive_geometry, valid_geometry, geom "
				+ "FROM housing_group WHERE import_id = ? AND group_id = 'partage'", next);
		jdbc.update("DELETE FROM housing_group WHERE import_id = ? AND group_id = 'partage'", next);
		reimport();

		assertEquals(15, total(west).housingCount(), "sans bâtiment, la correction n'a pas d'effet");
		HousingSuspendedDto suspended = service.getControl().suspended().getFirst();
		assertEquals("partage", suspended.groupId());
		assertEquals("1 Rue Haute 91260 Juvisy ; 2 Rue Basse 91260 Juvisy", suspended.label());
		assertEquals(List.of("nouveau", "loin"), suspended.candidates().stream().map(HousingGroupDto::id).toList(), "même endroit, puis même adresse");

		corrections.move(suspended.correction().id(), "nouveau", AUTHOR);
		assertTrue(service.getControl().suspended().isEmpty());
		assertEquals(30, total(west).housingCount());
		assertEquals(40, correction("nouveau").total());
		assertEquals(HousingCorrectionEnd.MOVED, service.getGroup("nouveau").history().getFirst().endReason());
		assertThrows(IllegalStateException.class, () -> corrections.move(suspended.correction().id(), "loin", AUTHOR));
	}

	@Test
	void partOfATerritoryGoneReturnsToTheRemainder() {
		activate();
		save("partage", null, distribution(null, 0, part(west, 15), part(east, 25)));
		jdbc.update("UPDATE territory SET archived_at = now() WHERE id = ?", east);

		HousingCorrectionDto correction = correction("partage");
		assertEquals(25, correction.remainder());
		assertEquals(2, correction.parts().size(), "la décision reste lisible");
		assertEquals(Set.of(east), correction.gone());
		assertEquals(Set.of(HousingReview.TERRITORY_GONE, HousingReview.TERRITORIES_CHANGED), correction.reviews());
		assertEquals(30, total(west).housingCount());

		jdbc.update("UPDATE territory SET archived_at = NULL WHERE id = ?", east);
		assertEquals(0, correction("partage").remainder());
	}

	@Test
	void previewOfABlockGivesWhatSavingItWould() {
		activate();
		save("loin", null, distribution(null, 4, part(west, 6), part(east, 10)));
		save("loin-aussi", null, request(null, HousingCorrectionKind.TOTAL, 9, 0, List.of()));
		TerritoryHousingDto before = total(west);

		// Chevauche ses propres pâtés, prend le bâtiment en débord du voisin et ceux qui étaient hors territoire
		HousingPreviewDto preview = previewThenSave(west, 150, 0, 450, 35);
		assertEquals(before, preview.before());
		assertEquals(before.housingCount() + 3 + 9, preview.after().housingCount());
		assertEquals(HousingPreviewState.COUNTED, building(preview, "proche").after());
		assertNull(building(preview, "proche").before());
		assertTrue(building(preview, "proche").geometry().contains("MultiPolygon"));
		assertEquals(9, building(preview, "loin-aussi").housingCount(), "total corrigé");
		assertEquals(HousingPreviewState.TO_DISTRIBUTE, building(preview, "deborde").after());
		assertEquals(List.of("Est"), building(preview, "deborde").sharedWith());
		assertTrue(preview.buildings().stream().noneMatch(item -> List.of("deux-pates", "partage", "loin").contains(item.id())), "situation inchangée");
	}

	@Test
	void previewShowsWhatNeighboursLose() {
		group("est-seul", 12, 250, 50, 260, 60);
		activate();

		HousingPreviewDto preview = previewThenSave(west, 245, 45, 265, 65);
		assertEquals(List.of(new HousingPreviewDto.NeighbourChangeDto(east, "Est", 12, 0)), preview.neighbours());
		assertEquals(1, preview.buildings().size());

		// Un bord commun n'est pas un chevauchement : rien ne change
		HousingPreviewDto edge = previewThenSave(west, 304, 10, 309, 30);
		assertTrue(edge.buildings().isEmpty());
		assertEquals(edge.before(), edge.after());
	}

	@Test
	void previewOfARemovedBlock() {
		activate();
		List<UUID> blocks = jdbc.queryForList("SELECT id FROM block WHERE territory_id = ? ORDER BY ST_XMin(block)", UUID.class, west);

		HousingPreviewDto first = previewRemoval(west, blocks.getFirst());
		assertEquals(HousingPreviewState.OVERFLOW, building(first, "deux-pates").after());
		assertEquals(HousingPreviewState.COUNTED, building(first, "deux-pates").before());
		jdbc.update("DELETE FROM block WHERE id = ?", blocks.getFirst());
		assertEquals(total(west), first.after());

		HousingPreviewDto last = previewRemoval(west, blocks.getLast());
		assertNull(building(last, "contre-la-limite").after());
		assertEquals(HousingStatus.UNKNOWN, last.after().status());
		jdbc.update("DELETE FROM block WHERE id = ?", blocks.getLast());
		assertEquals(total(west), last.after(), "territoire sans pâté");
		// Et le premier pâté d'un territoire vide
		assertEquals(5, previewThenSave(west, 100, 0, 200, 35).after().housingCount());

		assertThrows(NotFoundException.class, () -> previewRemoval(east, blocks.getFirst()));
		assertThrows(NotFoundException.class, () -> previewRemoval(UUID.randomUUID(), blocks.getFirst()));
	}

	@Test
	void previewKeepsManualDecisions() {
		activate();
		save("proche", null, request(null, HousingCorrectionKind.EXCLUSION, null, 0, List.of()));
		save("loin-aussi", null, distribution(null, 0, part(east, 2)));
		save("partage", null, distribution(null, 5, part(east, 20)));

		HousingPreviewDto preview = previewThenSave(west, 305, 0, 440, 35);
		assertEquals(HousingPreviewState.SET_ASIDE, building(preview, "proche").after());
		assertEquals(HousingPreviewState.SET_ASIDE, building(preview, "loin-aussi").after());
		assertEquals(20, building(preview, "loin").housingCount());
		assertTrue(preview.neighbours().isEmpty());
	}

	@Test
	void previewOutsideTheEstimateOrWithABadShape() {
		assertTrue(service.preview(west, drawn(0, 0, 10, 10)).isEmpty(), "sans données");
		activate();
		HousingPreviewDto business = service.preview(shops, drawn(395, 0, 415, 35)).orElseThrow();
		assertEquals(HousingStatus.EXCLUDED, business.after().status());
		assertNull(business.cityMedian());

		assertThrows(IllegalArgumentException.class, () -> service.preview(west, new HousingPreviewRequestDto(null, null)));
		assertThrows(IllegalArgumentException.class, () -> service.preview(west, drawn(0, 0, 3000, 3000)));
		assertThrows(IllegalArgumentException.class, () -> service.preview(west, new HousingPreviewRequestDto(
				List.of(List.of(List.of(2.38, 48.69), List.of(2.381, 48.691), List.of(2.381, 48.69), List.of(2.38, 48.691))), null)), "tracé croisé");
		configure(false, 95, 25);
		assertTrue(service.preview(west, drawn(0, 0, 10, 10)).isEmpty(), "désactivée");
	}

	@Test
	void medianOfTheCityOnlyCountsCompleteEstimates() {
		UUID town = jdbc.queryForObject("SELECT city_id FROM territory WHERE id = ?", UUID.class, west);
		int[] housing = {10, 21, 90};
		for (int i = 0; i < housing.length; i++) {
			block(territory("Complet " + i, town, false), 1000 + 100 * i, 0, 1050 + 100 * i, 50);
			group("complet-" + i, housing[i], 1010 + 100 * i, 10, 1020 + 100 * i, 20);
		}
		activate();
		HousingPreviewDto preview = service.preview(west, drawn(0, 0, 10, 10)).orElseThrow();
		assertEquals(3, preview.cityTerritories(), "ni Est, à répartir, ni Ouest lui-même");
		assertEquals(21, preview.cityMedian());
		assertEquals("Ville", preview.city());
		// Nombre pair : entre les deux du milieu
		jdbc.update("DELETE FROM block WHERE territory_id = (SELECT id FROM territory WHERE name = 'Complet 2')");
		assertEquals(16, service.preview(west, drawn(0, 0, 10, 10)).orElseThrow().cityMedian());
	}

	private HousingPreviewDto previewThenSave(UUID territoryId, int x1, int y1, int x2, int y2) {
		Map<UUID, Integer> others = counts();
		HousingPreviewDto preview = service.preview(territoryId, drawn(x1, y1, x2, y2)).orElseThrow();
		assertEquals(others, counts(), "un aperçu n'enregistre rien");
		block(territoryId, x1, y1, x2, y2);
		assertEquals(total(territoryId), preview.after());
		preview.neighbours().forEach(change -> {
			assertEquals(others.get(change.id()), change.before());
			assertEquals(total(change.id()).housingCount(), change.after());
		});
		return preview;
	}

	private Map<UUID, Integer> counts() {
		Map<UUID, Integer> counts = new HashMap<>();
		service.getOverview().territories().forEach(item -> counts.put(item.territoryId(), item.housingCount()));
		return counts;
	}

	private HousingPreviewDto previewRemoval(UUID territoryId, UUID blockId) {
		return service.preview(territoryId, new HousingPreviewRequestDto(null, blockId)).orElseThrow();
	}

	private static HousingPreviewDto.PreviewBuildingDto building(HousingPreviewDto preview, String id) {
		return preview.buildings().stream().filter(item -> item.id().equals(id)).findFirst().orElseThrow();
	}

	/** Le même rectangle que block(), tel que la carte l'envoie. */
	private static HousingPreviewRequestDto drawn(int x1, int y1, int x2, int y2) {
		List<List<Double>> ring = jdbc.query("""
				SELECT ST_X(d.geom) AS x, ST_Y(d.geom) AS y
				FROM ST_DumpPoints(ST_Transform(ST_MakeEnvelope(?, ?, ?, ?, 2154), 4326)) d ORDER BY d.path""",
				(row, index) -> List.of(row.getDouble("x"), row.getDouble("y")), 650000 + x1, 6840000 + y1, 650000 + x2, 6840000 + y2);
		return new HousingPreviewRequestDto(List.of(ring), null);
	}

	private HousingCorrectionDto correction(String groupId) {
		return service.getGroup(groupId).group().correction();
	}

	private UUID active(String groupId) {
		return correction(groupId).id();
	}

	private void save(String groupId, UUID expected, HousingCorrectionRequestDto request) {
		corrections.save(groupId, new HousingCorrectionRequestDto(expected, request.kind(), request.total(), request.outside(), request.parts(),
				request.reason(), request.origin()), AUTHOR);
	}

	private void refused(String groupId, HousingCorrectionRequestDto request, String message) {
		String error = assertThrows(IllegalArgumentException.class, () -> save(groupId, null, request)).getMessage();
		assertTrue(error.contains(message), error);
	}

	private static HousingCorrectionRequestDto request(UUID expected, HousingCorrectionKind kind, Integer total, int outside, List<PartDto> parts) {
		return new HousingCorrectionRequestDto(expected, kind, total, outside, parts, " Vu sur place ", null);
	}

	private static HousingCorrectionRequestDto distribution(Integer total, int outside, PartDto... parts) {
		return request(null, HousingCorrectionKind.DISTRIBUTION, total, outside, List.of(parts));
	}

	private static PartDto part(UUID territoryId, int housing) {
		return new PartDto(territoryId, housing);
	}

	/** Copie l'import actif dans un nouveau et l'active, comme un nouveau millésime. */
	private static UUID reimport() {
		UUID previous = jdbc.queryForObject("SELECT import_id FROM housing_snapshot_import i JOIN housing_snapshot s ON s.id = i.snapshot_id WHERE s.active", UUID.class);
		UUID next = UUID.randomUUID();
		jdbc.update("""
				INSERT INTO housing_import VALUES (?, 'BDNB', ?, '91326', 'a.zip', repeat('0', 64), 1, 'Licence', 'https://exemple.test',
					now(), 0, 0, 0, 0)""", next, next.toString());
		jdbc.update("""
				INSERT INTO housing_group SELECT ?, group_id, insee_code, housing_count, has_land_record, land_usage, main_usage, fictive_geometry,
					valid_geometry, geom FROM housing_group WHERE import_id = ?""", next, previous);
		jdbc.update("INSERT INTO housing_address SELECT ?, ban_key, insee_code, label, geom FROM housing_address WHERE import_id = ?", next, previous);
		jdbc.update("INSERT INTO housing_group_address SELECT ?, group_id, ban_key, origin, reliability FROM housing_group_address WHERE import_id = ?", next, previous);
		jdbc.update("DELETE FROM housing_snapshot");
		UUID snapshot = UUID.randomUUID();
		jdbc.update("INSERT INTO housing_snapshot VALUES (?, NULL, now(), now(), true)", snapshot);
		jdbc.update("INSERT INTO housing_snapshot_import VALUES (?, 'BDNB', ?)", snapshot, next);
		return next;
	}

	private TerritoryHousingDto total(UUID territoryId) {
		List<TerritoryHousingDto> totals = service.getOverview(territoryId).territories();
		assertEquals(1, totals.size());
		return totals.getFirst();
	}

	private static HousingGroupDto single(List<HousingGroupDto> groups, String id) {
		assertEquals(List.of(id), groups.stream().map(HousingGroupDto::id).toList());
		return groups.getFirst();
	}

	private void configure(boolean enabled, int coveragePercent, int nearbyMeters) {
		when(settings.getHousingSettings()).thenReturn(HousingSettingsDto.builder().enabled(enabled).coveragePercent(coveragePercent).nearbyMeters(nearbyMeters).build());
	}

	private static void activate() {
		UUID snapshot = UUID.randomUUID();
		jdbc.update("INSERT INTO housing_snapshot VALUES (?, NULL, now(), now(), true)", snapshot);
		jdbc.update("INSERT INTO housing_snapshot_import VALUES (?, 'BDNB', ?)", snapshot, IMPORT);
	}

	private static UUID city(String name, boolean business) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO city (id, name, zip_code, center, business) VALUES (?, ?, '91260', ST_SetSRID(ST_MakePoint(2.38, 48.69), 4326), ?)",
				id, name, business);
		return id;
	}

	private static UUID territory(String name, UUID cityId, boolean archived) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO territory (id, version, name, status, city_id, lost, archived_at) VALUES (?, 0, ?, 'AVAILABLE', ?, false, "
				+ (archived ? "now()" : "NULL") + ")", id, name, cityId);
		return id;
	}

	private static void block(UUID territoryId, int x1, int y1, int x2, int y2) {
		jdbc.update("INSERT INTO block (id, territory_id, block) VALUES (?, ?, ST_Transform(ST_MakeEnvelope(?, ?, ?, ?, 2154), 4326))",
				UUID.randomUUID(), territoryId, 650000 + x1, 6840000 + y1, 650000 + x2, 6840000 + y2);
	}

	private static void group(String id, Integer housing, int x1, int y1, int x2, int y2) {
		jdbc.update("INSERT INTO housing_group VALUES (?, ?, '91326', ?, ?, NULL, NULL, false, true, ST_Multi(ST_MakeEnvelope(?, ?, ?, ?, 2154)))",
				IMPORT, id, housing, housing != null, 650000 + x1, 6840000 + y1, 650000 + x2, 6840000 + y2);
	}

	private static void construction(String groupId, String id, String cleabs, int x1, int y1, int x2, int y2) {
		jdbc.update("INSERT INTO housing_construction VALUES (?, ?, ?, false, ST_Multi(ST_MakeEnvelope(?, ?, ?, ?, 2154)))",
				IMPORT, id, groupId, 650000 + x1, 6840000 + y1, 650000 + x2, 6840000 + y2);
		jdbc.update("INSERT INTO housing_construction_ign VALUES (?, ?, ?, false)", IMPORT, id, cleabs);
	}

	/** Ajoute un import de cette source à la version active, à la place du précédent. */
	private static UUID source(String name) {
		UUID id = UUID.randomUUID();
		jdbc.update("""
				INSERT INTO housing_import VALUES (?, ?, ?, '91326', 'a.json', repeat('0', 64), 1, 'Licence', 'https://exemple.test',
					now(), 0, 0, 0, 0)""", id, name, id.toString());
		jdbc.update("DELETE FROM housing_snapshot_import WHERE source = ?", name);
		jdbc.update("INSERT INTO housing_snapshot_import SELECT id, ?, ? FROM housing_snapshot WHERE active", name, id);
		return id;
	}

	private static void observation(UUID importId, String key, String banKey, String matchLabel, int count) {
		jdbc.update("INSERT INTO housing_observation VALUES (?, ?, '', '91326', ?, NULL, ?, ?, 'A 1.0')", importId, key, banKey, matchLabel, count);
	}

	private static void address(String groupId, String banKey) {
		jdbc.update("INSERT INTO housing_group_address VALUES (?, ?, ?, NULL, NULL)", IMPORT, groupId, banKey);
	}
}
