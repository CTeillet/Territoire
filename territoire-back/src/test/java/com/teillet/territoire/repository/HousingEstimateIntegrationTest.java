package com.teillet.territoire.repository;

import com.teillet.territoire.dto.HousingBalanceDto;
import com.teillet.territoire.dto.HousingBalanceDto.CommuneBalanceDto;
import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.dto.HousingSettingsDto;
import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingBalanceItem;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingStatus;
import com.teillet.territoire.enums.TerritoryType;
import com.teillet.territoire.service.ISettingService;
import com.teillet.territoire.service.impl.HousingBalanceService;
import com.teillet.territoire.service.impl.HousingEstimateService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Croisement des bâtiments et des territoires sur l'image PostGIS de production, avec le rôle de l'application. Les
 * formes sont des rectangles en mètres (Lambert-93) ; les pâtés passent par 4326, comme dans l'application.
 */
@Testcontainers(disabledWithoutDocker = true)
class HousingEstimateIntegrationTest {
	private static final String APP_PASSWORD = "mot-de-passe-app";
	private static final UUID IMPORT = UUID.randomUUID();

	@Container
	static final PostgreSQLContainer POSTGIS = new PostgreSQLContainer(
			DockerImageName.parse("postgis/postgis:17-3.6").asCompatibleSubstituteFor("postgres"))
			.withCopyFileToContainer(MountableFile.forHostPath(Path.of("..", "config", "postgres", "roles.sql")), "/tmp/roles.sql");

	private static JdbcTemplate jdbc;

	private final ISettingService settings = mock(ISettingService.class);
	private HousingEstimateService service;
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
		jdbc.update("DELETE FROM housing_snapshot");
		jdbc.update("DELETE FROM housing_import");
		jdbc.update("DELETE FROM block");
		jdbc.update("DELETE FROM territory");
		jdbc.update("DELETE FROM city");
		configure(true, 95, 25);
		service = new HousingEstimateService(new HousingEstimateRepository(jdbc), new HousingEvidenceRepository(jdbc), new HousingCorrectionRepository(jdbc), settings);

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
	void nothingWithoutActiveDataOrWhenDisabled() {
		HousingOverviewDto inactive = service.getOverview();
		assertTrue(inactive.enabled());
		assertNull(inactive.source());
		assertTrue(inactive.territories().isEmpty());
		assertEquals(0, service.getFar("", 0).total());

		activate();
		configure(false, 95, 25);
		assertFalse(service.getOverview().enabled());
		assertNull(service.getControl().overview().source());
		assertTrue(service.getBuildings(west).isEmpty());
	}

	@Test
	void totalsPerTerritory() {
		activate();

		HousingOverviewDto overview = service.getOverview();
		assertEquals("2026-02.b", overview.source().vintage());
		assertNotNull(overview.computedAt());
		assertEquals(3, overview.territories().size(), "sans le territoire archivé");
		// Un contact sans surface commune avec le territoire voisin ne gêne pas ; le bâtiment sur deux pâtés est compté une fois
		TerritoryHousingDto westTotal = total(west);
		assertEquals(15, westTotal.housingCount());
		assertEquals(HousingStatus.TO_DISTRIBUTE, westTotal.status());
		assertEquals(40, westTotal.sharedHousing());
		assertEquals(2, westTotal.unknownBuildings());
		assertEquals(1, westTotal.unknownToCheck(), "géométrie croisée réparée : 200 m²");
		TerritoryHousingDto eastTotal = total(east);
		assertEquals(0, eastTotal.housingCount());
		assertEquals(7, eastTotal.overflowHousing());
		assertEquals(HousingStatus.EXCLUDED, total(shops).status());
	}

	@Test
	void controlListsEachReason() {
		activate();

		HousingControlDto control = service.getControl();
		HousingGroupDto shared = single(control.shared(), "partage");
		assertEquals(List.of("1 Rue Haute 91260 Juvisy", "2 Rue Basse 91260 Juvisy"), shared.addresses());
		assertEquals(2, shared.territories().size());
		assertTrue(shared.territories().stream().allMatch(t -> t.coveragePercent() >= 49 && t.coveragePercent() <= 50));
		assertEquals(83, single(control.overflow(), "deborde").territories().getFirst().coveragePercent());
		assertEquals(10, single(control.nearby(), "proche").territories().getFirst().distanceMeters());
		assertTrue(single(control.business(), "activites").territories().getFirst().business());
		assertEquals(100, service.getBuildings(west).stream().filter(g -> g.id().equals("deux-pates")).findFirst().orElseThrow()
				.territories().getFirst().coveragePercent());
		assertNull(service.getBuildings(west).getLast().housingCount(), "les inconnus à la fin");
	}

	@Test
	void farBuildingsAreSearchedAndPaged() {
		activate();

		HousingFarPageDto far = service.getFar(null, 0);
		assertEquals(2, far.total());
		assertEquals(22, far.totalHousing());
		assertEquals(List.of("loin", "loin-aussi"), far.groups().stream().map(HousingGroupDto::id).toList());
		assertEquals(HousingPlacement.FAR, far.groups().getFirst().placement());
		assertEquals(List.of("2 Rue Basse 91260 Juvisy"), far.groups().getFirst().addresses());
		assertEquals(1, service.getFar(" rue basse ", 0).total());
		assertEquals(0, service.getFar("%", 0).total(), "le texte cherché n'est pas un motif");
		assertTrue(service.getFar("", 1).groups().isEmpty());
	}

	@Test
	void settingsChangeTheResult() {
		activate();
		configure(true, 80, 0);

		assertEquals(7, total(east).housingCount());
		assertTrue(service.getControl().nearby().isEmpty());
		assertEquals(3, service.getFar("", 0).total());
	}

	@Test
	void resultIsKeptUntilSomethingChanges() {
		activate();
		HousingOverviewDto first = service.getOverview();
		assertEquals(first.computedAt(), service.getOverview().computedAt());

		jdbc.update("DELETE FROM block WHERE territory_id = ?", east);

		assertEquals(HousingStatus.UNKNOWN, total(east).status(), "territoire sans pâté");
		assertEquals(HousingStatus.PARTIAL, total(west).status(), "le bâtiment n'est plus partagé, il déborde");
		assertNotEquals(first.computedAt(), service.getOverview().computedAt());

		jdbc.update("UPDATE city SET business = true WHERE name = 'Ville'");
		assertEquals(HousingStatus.EXCLUDED, total(west).status());
	}

	@Test
	void balanceReadsEveryBuildingOnce() {
		activate();
		jdbc.update("UPDATE territory SET type = 'HOUSE' WHERE id = ?", west);
		HousingBalanceService balanceService = new HousingBalanceService(service, new HousingBalanceRepository(jdbc), settings);

		HousingBalanceDto balance = balanceService.getBalance();
		CommuneBalanceDto town = balance.communes().getFirst();
		assertEquals("Ville", town.name());
		assertEquals("91326", town.inseeCode());
		assertEquals(91, town.items().get(HousingBalanceItem.ALL).housing());
		assertEquals(15, town.items().get(HousingBalanceItem.ASSIGNED).housing());
		assertEquals(40, town.items().get(HousingBalanceItem.TO_DISTRIBUTE).housing());
		assertEquals(25, town.items().get(HousingBalanceItem.OUTSIDE).housing());
		assertEquals(2, balance.territories().size());
		assertEquals(TerritoryType.HOUSE, balance.territories().stream().filter(t -> t.id().equals(west)).findFirst().orElseThrow().type());

		HousingFarPageDto outside = balanceService.getBuildings(HousingBalanceItem.OUTSIDE, "Ville", "", 0);
		assertEquals(List.of("loin", "proche", "loin-aussi"), outside.groups().stream().map(HousingGroupDto::id).toList());
		assertEquals(1, balanceService.getBuildings(HousingBalanceItem.OUTSIDE, "", "RUE basse", 0).total());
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

	private static void address(String groupId, String banKey) {
		jdbc.update("INSERT INTO housing_group_address VALUES (?, ?, ?, NULL, NULL)", IMPORT, groupId, banKey);
	}
}
