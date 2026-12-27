package com.teillet.territoire.repository;

import com.teillet.territoire.dto.HousingCorrectionRequestDto;
import com.teillet.territoire.dto.HousingCorrectionRequestDto.PartDto;
import com.teillet.territoire.dto.HousingMapDto;
import com.teillet.territoire.dto.HousingMapDto.MapPendingDto;
import com.teillet.territoire.dto.HousingMapDto.MapTerritoryDto;
import com.teillet.territoire.dto.HousingMapPlaceDto;
import com.teillet.territoire.dto.HousingSettingsDto;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingMapCategory;
import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.exception.NotFoundException;
import com.teillet.territoire.record.HousingTile;
import com.teillet.territoire.service.ISettingService;
import com.teillet.territoire.service.impl.HousingCorrectionService;
import com.teillet.territoire.service.impl.HousingEstimateService;
import com.teillet.territoire.service.impl.HousingMapService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Carte des bâtiments sur l'image PostGIS de production. Des rectangles en mètres, dans une seule tuile. */
@Testcontainers(disabledWithoutDocker = true)
class HousingMapIntegrationTest {
	private static final UUID IMPORT = UUID.randomUUID();
	private static final int X = 651_500;
	private static final int Y = 6_843_000;

	@Container
	static final PostgreSQLContainer POSTGIS = new PostgreSQLContainer(
			DockerImageName.parse("postgis/postgis:17-3.6").asCompatibleSubstituteFor("postgres"));

	private static JdbcTemplate jdbc;

	private final ISettingService settings = mock(ISettingService.class);
	private HousingMapService service;
	private HousingCorrectionService corrections;
	private UUID west;
	private UUID east;

	@BeforeAll
	static void migrate() {
		Flyway.configure().dataSource(POSTGIS.getJdbcUrl(), POSTGIS.getUsername(), POSTGIS.getPassword())
				.locations("classpath:db/migration").baselineOnMigrate(true).baselineVersion("1").load().migrate();
		jdbc = new JdbcTemplate(new DriverManagerDataSource(POSTGIS.getJdbcUrl(), POSTGIS.getUsername(), POSTGIS.getPassword()));
	}

	@BeforeEach
	void setUp() {
		for (String table : List.of("housing_correction", "housing_snapshot", "housing_import", "block", "territory", "city")) {
			jdbc.update("DELETE FROM " + table);
		}
		configure(true);
		HousingEstimateService estimates = new HousingEstimateService(new HousingEstimateRepository(jdbc), new HousingEvidenceRepository(jdbc),
				new HousingCorrectionRepository(jdbc), settings);
		service = new HousingMapService(estimates, new HousingMapRepository(jdbc));
		corrections = new HousingCorrectionService(new HousingCorrectionRepository(jdbc), estimates, Clock.systemUTC());

		UUID town = city("Ville", false);
		west = territory("Ouest", town);
		block(west, 0, 100);
		block(west, 100, 200);
		east = territory("Est", town);
		block(east, 200, 300);
		block(territory("MC01", city("Commerces", true)), 500, 600);
		territory("Sans pâté", town);
		jdbc.update("""
				INSERT INTO housing_import VALUES (?, 'BDNB', '2026-02.b', '91326', 'a.zip', repeat('0', 64), 3, 'Licence', 'https://exemple.test',
					now(), 0, 0, 0, 0)""", IMPORT);
		group("compte", 10, 10, 30);
		group("vide", 0, 40, 60);
		group("inconnu", null, 70, 90);
		group("abri", null, 95, 97);
		group("partage", 40, 190, 210);
		group("deborde-a-peine", 30, 104, 204);
		group("activites", 4, 510, 520);
		group("loin", 7, 340, 360);
		group("loin-vide", 0, 365, 380);
		construction("compte-a", "compte", 10, 20, 12.5, false);
		construction("compte-b", "compte", 20, 30, null, null);
		jdbc.update("INSERT INTO housing_address VALUES (?, 'b1', '91326', '10 Rue Haute 91260 Juvisy', NULL)", IMPORT);
		jdbc.update("INSERT INTO housing_address VALUES (?, 'b2', '91326', '1 Rue Basse 91260 Juvisy', NULL)", IMPORT);
		jdbc.update("INSERT INTO housing_group_address VALUES (?, 'partage', 'b1', NULL, NULL)", IMPORT);
		jdbc.update("INSERT INTO housing_group_address VALUES (?, 'loin', 'b2', NULL, NULL)", IMPORT);
	}

	@Test
	void eachBuildingHasOneState() {
		activate();
		HousingMapDto map = service.getMap();

		assertEquals(Map.of(HousingMapCategory.COUNTED, 1L, HousingMapCategory.NONE, 1L, HousingMapCategory.UNKNOWN, 2L,
				HousingMapCategory.TO_DISTRIBUTE, 1L, HousingMapCategory.PROPOSAL, 1L, HousingMapCategory.OUTSIDE, 1L), map.counts());
		assertEquals(3, map.territories().size(), "sans pâté, pas de contour");
		MapTerritoryDto territory = find(map, west);
		assertEquals("Ouest", territory.name());
		assertEquals(2, territory.pending(), "le partagé et celui qui a une proposition");
		assertEquals(2, find(map, east).pending());
		assertTrue(territory.geometry().contains("Polygon"));
		assertTrue(territory.blocks().length() > territory.geometry().length(), "les deux pâtés gardent leur limite commune");
		assertEquals(2, territory.label().size());
		assertEquals(0, map.territories().stream().filter(MapTerritoryDto::business).findFirst().orElseThrow().pending());
	}

	@Test
	void tilesSeparateGroupsFromTheirConstructions() {
		activate();
		String version = service.getMap().version();

		String close = text(tile(16, version));
		for (String expected : List.of("batiments", "constructions", "compte-a", "compte-b", "height", "fictive_height", "PROPOSAL", "abri")) {
			assertTrue(close.contains(expected), expected);
		}
		int layer = close.indexOf("constructions");
		assertTrue(close.indexOf("insights", layer) > layer, "les filtres de la page valent aussi pour les constructions");
		String far = text(tile(14, version));
		assertTrue(far.contains("batiments") && far.contains("compte") && far.contains("inconnu"));
		assertTrue(far.contains("loin") && far.contains("OUTSIDE"), "loin de tout territoire, montré quand même");
		assertFalse(far.contains("constructions") || far.contains("abri"), "trop petit pour se voir");
		assertEquals(0, service.getTile(16, 0, 0, version).content().length);
	}

	@Test
	void aCorrectionGivesANewVersion() {
		activate();
		HousingMapDto before = service.getMap();
		assertSame(before, service.getMap());
		assertTrue(tile(16, before.version()).current());

		save("partage", 5, new PartDto(west, 10), new PartDto(east, 25));
		HousingMapDto after = service.getMap();
		assertNotEquals(before.version(), after.version());
		assertEquals(1, after.counts().get(HousingMapCategory.CORRECTED));
		assertEquals(1, find(after, west).pending());
		assertFalse(tile(16, before.version()).current(), "l'ancienne version n'est plus gardée par le navigateur");
		assertTrue(text(tile(16, after.version())).contains("corrected"));

		// Un reste : toujours à répartir ; un nombre qui change : à revoir
		save("partage", 0, new PartDto(west, 10));
		assertEquals(1, service.getMap().counts().get(HousingMapCategory.TO_DISTRIBUTE));
		jdbc.update("UPDATE housing_group SET housing_count = 41 WHERE group_id = 'partage'");
		// Un territoire renommé suffit à relancer le calcul
		jdbc.update("UPDATE territory SET name = 'Est bis' WHERE id = ?", east);
		assertEquals(1, service.getMap().counts().get(HousingMapCategory.REVIEW));
	}

	@Test
	void aSharedBuildingIsPendingOnceForAllItsTerritories() {
		activate();
		List<MapPendingDto> pending = service.getMap().pending();
		assertEquals(Set.of("partage", "deborde-a-peine"), pending.stream().map(MapPendingDto::id).collect(Collectors.toSet()));
		assertEquals(2, pending.size());
		MapPendingDto shared = pending.stream().filter(item -> item.id().equals("partage")).findFirst().orElseThrow();
		assertEquals(Set.of(west, east), shared.territories());
		assertEquals(service.getPlace("partage").bounds(), shared.bounds());

		// Réparti en entier : plus rien à traiter, d'aucun côté
		save("partage", 0, new PartDto(west, 10), new PartDto(east, 30));
		assertEquals(List.of("deborde-a-peine"), service.getMap().pending().stream().map(MapPendingDto::id).toList());
		assertEquals(HousingMapCategory.CORRECTED, service.getPlace("partage").category());
	}

	@Test
	void anyBuildingCanBePlaced() {
		activate();
		assertEquals(HousingMapCategory.OUTSIDE, service.getPlace("loin").category());
		assertEquals(HousingMapCategory.NONE, service.getPlace("loin-vide").category());
		assertThrows(NotFoundException.class, () -> service.getPlace("absent"));
	}

	@Test
	void addressesAreFoundEvenFarFromTerritories() {
		activate();
		assertTrue(service.search("1").isEmpty(), "trop court");
		assertEquals(Set.of("loin", "partage"), service.search(" 91260 juvisy ").stream().map(HousingMapPlaceDto::buildingId).collect(Collectors.toSet()));
		HousingMapPlaceDto place = service.search("rue haute").getFirst();
		assertEquals("10 Rue Haute 91260 Juvisy", place.label());
		assertEquals(HousingMapCategory.TO_DISTRIBUTE, place.category());
		assertEquals(HousingReliability.LOW, place.reliability());
		assertEquals(HousingMapCategory.OUTSIDE, service.search("rue basse").getFirst().category());
		assertTrue(place.bounds().get(0) < place.bounds().get(2) && place.bounds().get(1) < place.bounds().get(3));
		assertTrue(service.search(null).isEmpty());
	}

	@Test
	void nothingWithoutDataAndNoUnknownTile() {
		assertThrows(NotFoundException.class, () -> service.getMap());
		activate();
		String version = service.getMap().version();
		for (int[] tile : new int[][]{{13, 0, 0}, {17, 0, 0}, {14, -1, 0}, {14, 0, -1}, {14, 1 << 14, 0}, {14, 0, 1 << 14}}) {
			assertThrows(IllegalArgumentException.class, () -> service.getTile(tile[0], tile[1], tile[2], version));
		}
		configure(false);
		assertThrows(NotFoundException.class, () -> service.getMap());
		assertThrows(NotFoundException.class, () -> service.search("rue"));
	}

	/** Tuile qui contient les bâtiments d'essai. */
	private HousingTile tile(int zoom, String version) {
		Map<String, Object> point = jdbc.queryForMap("""
				SELECT floor((ST_X(p) + 180) / 360 * 2 ^ ?)::int AS x,
					floor((1 - ln(tan(radians(ST_Y(p))) + 1 / cos(radians(ST_Y(p)))) / pi()) / 2 * 2 ^ ?)::int AS y
				FROM (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(?, ?), 2154), 4326) AS p) q""", zoom, zoom, X + 20, Y + 20);
		return service.getTile(zoom, (int) point.get("x"), (int) point.get("y"), version);
	}

	private static String text(HousingTile tile) {
		return new String(tile.content(), StandardCharsets.ISO_8859_1);
	}

	private static MapTerritoryDto find(HousingMapDto map, UUID id) {
		return map.territories().stream().filter(territory -> territory.id().equals(id)).findFirst().orElseThrow();
	}

	private void save(String groupId, int outside, PartDto... parts) {
		UUID active = jdbc.queryForList("SELECT id FROM housing_correction WHERE group_id = ? AND ended_at IS NULL", UUID.class, groupId)
				.stream().findFirst().orElse(null);
		corrections.save(groupId, new HousingCorrectionRequestDto(active, HousingCorrectionKind.DISTRIBUTION, null, outside, List.of(parts), "Vu", null), "a@b.fr");
	}

	private void configure(boolean enabled) {
		when(settings.getHousingSettings()).thenReturn(HousingSettingsDto.builder().enabled(enabled).coveragePercent(95).nearbyMeters(25).build());
	}

	private static void activate() {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO housing_snapshot VALUES (?, NULL, now(), now(), true)", id);
		jdbc.update("INSERT INTO housing_snapshot_import VALUES (?, 'BDNB', ?)", id, IMPORT);
	}

	private static UUID city(String name, boolean business) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO city (id, name, zip_code, center, business) VALUES (?, ?, '91260', ST_SetSRID(ST_MakePoint(2.38, 48.69), 4326), ?)",
				id, name, business);
		return id;
	}

	private static UUID territory(String name, UUID cityId) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO territory (id, version, name, status, city_id, lost) VALUES (?, 0, ?, 'AVAILABLE', ?, false)", id, name, cityId);
		return id;
	}

	private static void block(UUID territoryId, int west, int east) {
		jdbc.update("INSERT INTO block (id, territory_id, block) VALUES (?, ?, ST_Transform(ST_MakeEnvelope(?, ?, ?, ?, 2154), 4326))",
				UUID.randomUUID(), territoryId, X + west, Y, X + east, Y + 100);
	}

	private static void group(String id, Integer housing, int west, int east) {
		jdbc.update("INSERT INTO housing_group VALUES (?, ?, '91326', ?, ?, NULL, NULL, false, true, ST_Multi(ST_MakeEnvelope(?, ?, ?, ?, 2154)))",
				IMPORT, id, housing, housing != null, X + west, Y + 40, X + east, Y + 50);
	}

	private static void construction(String id, String groupId, int west, int east, Double height, Boolean fictive) {
		jdbc.update("""
				INSERT INTO housing_construction (import_id, construction_id, group_id, fictive_geometry, geom, height, fictive_height)
				VALUES (?, ?, ?, false, ST_Multi(ST_MakeEnvelope(?, ?, ?, ?, 2154)), ?, ?)""",
				IMPORT, id, groupId, X + west, Y + 40, X + east, Y + 50, height, fictive);
	}
}
