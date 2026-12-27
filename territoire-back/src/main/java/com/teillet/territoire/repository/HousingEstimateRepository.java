package com.teillet.territoire.repository;

import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingSource;
import com.teillet.territoire.record.HousingTerritory;
import lombok.RequiredArgsConstructor;
import org.locationtech.jts.geom.Polygon;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Lecture des données de logements (migration V11) et croisement avec les territoires, en Lambert-93. PostGIS trouve les
 * bâtiments concernés et mesure les surfaces ; les règles sont dans HousingEstimator.
 */
@Repository
@RequiredArgsConstructor
public class HousingEstimateRepository {
	private static final String BUILDINGS_COLUMNS = """
			h.group_id, h.housing_count, h.has_land_record, h.main_usage, h.fictive_geometry""";
	private static final String FAR_FILTER = """
			FROM public.housing_group h
			WHERE h.import_id = ? AND h.housing_count > 0
			AND NOT EXISTS (SELECT 1 FROM unnest(?) k WHERE k = h.group_id)
			AND (? = '' OR EXISTS (SELECT 1 FROM public.housing_group_address l
				JOIN public.housing_address a ON a.import_id = l.import_id AND a.ban_key = l.ban_key
				WHERE l.import_id = h.import_id AND l.group_id = h.group_id AND strpos(lower(a.label), lower(?)) > 0))
			""";

	private final JdbcTemplate jdbc;

	/** Import chargé, actif ou non. */
	public record LoadedImport(String source, String vintage, String perimeter, Instant loadedAt, int records, int rejects, int readerVersion,
							   boolean active) {
	}

	/** Tous les imports, du plus récent au plus ancien. */
	public List<LoadedImport> findImports() {
		return jdbc.query("""
				SELECT i.*, EXISTS (SELECT 1 FROM public.housing_snapshot_import si JOIN public.housing_snapshot s ON s.id = si.snapshot_id
					WHERE s.active AND si.import_id = i.id) AS active
				FROM public.housing_import i
				ORDER BY i.loaded_at DESC
				""", (row, index) -> new LoadedImport(row.getString("source"), row.getString("vintage"), row.getString("perimeter"),
				row.getTimestamp("loaded_at").toInstant(), row.getInt("group_count"), row.getInt("reject_count"),
				row.getInt("reader_version"), row.getBoolean("active")));
	}

	/** Imports de la version active, un par source. */
	public List<HousingSource> findActiveSources() {
		return jdbc.query("""
				SELECT i.id, i.source, i.vintage, i.licence, i.perimeter, i.loaded_at
				FROM public.housing_snapshot s
				JOIN public.housing_snapshot_import si ON si.snapshot_id = s.id
				JOIN public.housing_import i ON i.id = si.import_id
				WHERE s.active
				ORDER BY i.source
				""", (row, index) -> new HousingSource(row.getObject("id", UUID.class), row.getString("source"),
				row.getString("vintage"), row.getString("licence"), row.getString("perimeter"),
				row.getTimestamp("loaded_at").toInstant()));
	}

	/** Territoires en service, avec ou sans pâtés. */
	public List<HousingTerritory> findTerritories() {
		return jdbc.query("""
				SELECT t.id, t.name, c.name AS city, c.business,
					coalesce(string_agg(b.id::text, ',' ORDER BY b.id) FILTER (WHERE b.block IS NOT NULL), '') AS blocks
				FROM public.territory t
				JOIN public.city c ON c.id = t.city_id
				LEFT JOIN public.block b ON b.territory_id = t.id
				WHERE t.archived_at IS NULL
				GROUP BY t.id, t.name, c.name, c.business
				ORDER BY t.id
				""", (row, index) -> new HousingTerritory(row.getObject("id", UUID.class), row.getString("name"),
				row.getString("city"), row.getBoolean("business"), row.getString("blocks")));
	}

	/** Croise les bâtiments avec {@code shape(id, geom)}, défini avant ; paramètres : distance, import. */
	private static final String CONTACTS = """
			SELECT %s, shape.id AS territory_id, ST_Area(g.geom) AS area,
				CASE WHEN ST_Intersects(g.geom, shape.geom) THEN ST_Area(ST_Intersection(g.geom, shape.geom)) ELSE 0 END AS shared_area,
				ST_Distance(g.geom, shape.geom) AS distance
			FROM shape
			JOIN public.housing_group h ON ST_DWithin(h.geom, shape.geom, ?)
			CROSS JOIN LATERAL (SELECT CASE WHEN h.valid_geometry THEN h.geom
				ELSE ST_CollectionExtract(ST_MakeValid(h.geom), 3) END AS geom) g
			WHERE h.import_id = ?
			""".formatted(BUILDINGS_COLUMNS);

	/** Bâtiments dans un territoire ou à cette distance au plus, une ligne par bâtiment et par territoire. */
	public List<HousingContact> findContacts(UUID importId, int nearbyMeters) {
		return jdbc.query("""
				WITH shape AS MATERIALIZED (
					SELECT t.id, ST_CollectionExtract(ST_UnaryUnion(ST_Collect(ST_MakeValid(ST_Transform(b.block, 2154)))), 3) AS geom
					FROM public.territory t
					JOIN public.block b ON b.territory_id = t.id
					WHERE t.archived_at IS NULL AND b.block IS NOT NULL
					GROUP BY t.id
				)
				""" + CONTACTS, CONTACT, nearbyMeters, importId);
	}

	/**
	 * La même chose pour un seul territoire, avec un pâté de plus ou de moins que ceux enregistrés.
	 *
	 * @param added   en WGS 84, null si aucun
	 * @param removed null si aucun
	 */
	public List<HousingContact> findContacts(UUID importId, int nearbyMeters, UUID territoryId, Polygon added, UUID removed) {
		return jdbc.query("""
				WITH part AS (
					SELECT b.block AS geom FROM public.block b
					WHERE b.territory_id = ? AND b.block IS NOT NULL AND b.id IS DISTINCT FROM ?::uuid
					UNION ALL
					SELECT ST_GeomFromText(?, 4326)
				), shape AS MATERIALIZED (
					SELECT ?::uuid AS id, ST_CollectionExtract(ST_UnaryUnion(ST_Collect(ST_MakeValid(ST_Transform(geom, 2154)))), 3) AS geom
					FROM part WHERE geom IS NOT NULL
				)
				""" + CONTACTS, CONTACT, territoryId, removed, added == null ? null : added.toText(), territoryId, nearbyMeters, importId);
	}

	/** Emprises de ces bâtiments, en GeoJSON. */
	public Map<String, String> findGeometries(UUID importId, Collection<String> ids) {
		Map<String, String> geometries = new HashMap<>();
		if (!ids.isEmpty()) {
			jdbc.query("SELECT group_id, ST_AsGeoJSON(ST_Transform(geom, 4326), 6) AS geometry FROM public.housing_group WHERE import_id = ? AND group_id = ANY (?)",
					row -> {
						geometries.put(row.getString("group_id"), row.getString("geometry"));
					}, importId, textArray(ids));
		}
		return geometries;
	}

	/** Ces bâtiments, sans ceux qui ne sont pas dans l'import. */
	public List<HousingBuildings> findGroups(UUID importId, Collection<String> ids) {
		return ids.isEmpty() ? List.of() : jdbc.query("SELECT " + BUILDINGS_COLUMNS + ", ST_Area(h.geom) AS area "
				+ "FROM public.housing_group h WHERE h.import_id = ? AND h.group_id = ANY (?)", BUILDINGS, importId, textArray(ids));
	}

	/** Emprise d'un bâtiment, en GeoJSON. */
	public String findGeometry(UUID importId, String groupId) {
		return jdbc.queryForObject("SELECT ST_AsGeoJSON(ST_Transform(geom, 4326), 7) FROM public.housing_group WHERE import_id = ? AND group_id = ?",
				String.class, importId, groupId);
	}

	/** Emprise de chaque construction d'un bâtiment : objet JSON, de l'identifiant à la géométrie. */
	public String findShapes(UUID importId, String groupId) {
		return jdbc.queryForObject("""
				SELECT coalesce(json_object_agg(construction_id, ST_AsGeoJSON(ST_Transform(geom, 4326), 7)::json), '{}')::text
				FROM public.housing_construction WHERE import_id = ? AND group_id = ?
				""", String.class, importId, groupId);
	}

	/** Territoires à cette distance au plus d'un bâtiment, avec leur forme, le plus couvrant puis le plus proche d'abord. */
	public List<Neighbour> findNeighbours(UUID importId, String groupId, int meters) {
		return jdbc.query("""
				WITH g AS MATERIALIZED (
					SELECT ST_CollectionExtract(ST_MakeValid(geom), 3) AS geom FROM public.housing_group WHERE import_id = ? AND group_id = ?
				), near AS (
					SELECT DISTINCT b.territory_id FROM g JOIN public.block b
						ON b.block && ST_Transform(ST_Expand(g.geom, ?), 4326) AND ST_DWithin(ST_Transform(b.block, 2154), g.geom, ?)
				), shape AS (
					SELECT b.territory_id, ST_CollectionExtract(ST_UnaryUnion(ST_Collect(ST_MakeValid(ST_Transform(b.block, 2154)))), 3) AS geom
					FROM near JOIN public.block b ON b.territory_id = near.territory_id
					JOIN public.territory t ON t.id = b.territory_id
					WHERE t.archived_at IS NULL AND b.block IS NOT NULL
					GROUP BY b.territory_id
				)
				SELECT s.territory_id, ST_Area(ST_Intersection(g.geom, s.geom)) / nullif(ST_Area(g.geom), 0) AS coverage,
					ST_Distance(g.geom, s.geom) AS distance, ST_AsGeoJSON(ST_Transform(s.geom, 4326), 7) AS geometry
				FROM g CROSS JOIN shape s
				ORDER BY coverage DESC, distance, s.territory_id
				""", (row, index) -> new Neighbour(row.getObject("territory_id", UUID.class), Math.min(1, row.getDouble("coverage")),
				row.getDouble("distance"), row.getString("geometry")), importId, groupId, meters, meters);
	}

	/** Bâtiments avec logements hors de {@code excludedIds}, dont une adresse contient {@code search} (vide : tous). */
	public FarTotals countFar(UUID importId, Collection<String> excludedIds, String search) {
		return jdbc.queryForObject("SELECT count(*) AS buildings, coalesce(sum(h.housing_count), 0) AS housing " + FAR_FILTER,
				(row, index) -> new FarTotals(row.getLong("buildings"), row.getLong("housing")),
				importId, textArray(excludedIds), search, search);
	}

	public List<HousingBuildings> findFar(UUID importId, Collection<String> excludedIds, String search, int limit, long offset) {
		return jdbc.query("SELECT " + BUILDINGS_COLUMNS + ", ST_Area(h.geom) AS area " + FAR_FILTER
						+ "ORDER BY h.housing_count DESC, h.group_id LIMIT ? OFFSET ?", BUILDINGS,
				importId, textArray(excludedIds), search, search, limit, offset);
	}

	/** Adresses de chaque bâtiment. */
	public Map<String, List<String>> findAddresses(UUID importId, Collection<String> groupIds) {
		Map<String, List<String>> addresses = new HashMap<>();
		if (groupIds.isEmpty()) {
			return addresses;
		}
		jdbc.query("""
				SELECT l.group_id, a.label
				FROM public.housing_group_address l
				JOIN public.housing_address a ON a.import_id = l.import_id AND a.ban_key = l.ban_key
				WHERE l.import_id = ? AND l.group_id = ANY (?) AND a.label IS NOT NULL
				ORDER BY l.group_id, a.ban_key
				""", row -> {
			addresses.computeIfAbsent(row.getString("group_id"), id -> new ArrayList<>()).add(row.getString("label"));
		}, importId, textArray(groupIds));
		return addresses;
	}

	private static SqlArrayValue textArray(Collection<String> values) {
		return new SqlArrayValue("text", values.toArray());
	}

	private static final RowMapper<HousingBuildings> BUILDINGS = (row, index) -> new HousingBuildings(row.getString("group_id"),
			row.getObject("housing_count", Integer.class), row.getBoolean("has_land_record"), row.getString("main_usage"),
			row.getBoolean("fictive_geometry"), row.getDouble("area"));

	private static final RowMapper<HousingContact> CONTACT = (row, index) -> new HousingContact(BUILDINGS.mapRow(row, index),
			row.getObject("territory_id", UUID.class), row.getDouble("shared_area"), row.getDouble("distance"));

	/** @param coverage part du bâtiment dans le territoire, de 0 à 1 */
	public record Neighbour(UUID territoryId, double coverage, double distance, String geometry) {
	}

	public record FarTotals(long buildings, long housing) {
	}
}
