package com.teillet.territoire.repository;

import com.teillet.territoire.dto.HousingMapPlaceDto;
import com.teillet.territoire.enums.HousingMapCategory;
import com.teillet.territoire.record.HousingMapBuilding;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Carte des bâtiments : tuiles vectorielles préparées par PostGIS, contours des territoires et recherche d'adresse. */
@Repository
@RequiredArgsConstructor
public class HousingMapRepository {
	/** Emprise d'une tuile en Lambert-93, un peu élargie : un bâtiment coupé par le bord ne montre pas la coupure. */
	private static final String TILE_AREA = "ST_Transform(ST_TileEnvelope(?, ?, ?, margin => 64.0 / 4096), 2154)";

	private final JdbcTemplate jdbc;

	/** @param blocks pâtés du territoire, en une seule géométrie */
	public record Outline(UUID territoryId, double labelLongitude, double labelLatitude, String geometry, String blocks) {
	}

	/** Contours des territoires en service, en GeoJSON ; ceux qui n'ont pas de pâté n'y sont pas. */
	public List<Outline> findOutlines() {
		return jdbc.query("""
				WITH shape AS MATERIALIZED (
					SELECT b.territory_id, ST_CollectionExtract(ST_Collect(ST_MakeValid(b.block)), 3) AS blocks,
						ST_CollectionExtract(ST_UnaryUnion(ST_Collect(ST_MakeValid(b.block))), 3) AS geom
					FROM public.block b JOIN public.territory t ON t.id = b.territory_id
					WHERE t.archived_at IS NULL AND b.block IS NOT NULL
					GROUP BY b.territory_id
				)
				SELECT territory_id, ST_X(p.label) AS longitude, ST_Y(p.label) AS latitude,
					ST_AsGeoJSON(geom, 6) AS geometry, ST_AsGeoJSON(blocks, 6) AS blocks
				FROM shape CROSS JOIN LATERAL (SELECT ST_PointOnSurface(geom) AS label) p
				WHERE NOT ST_IsEmpty(geom)
				ORDER BY territory_id
				""", (row, index) -> new Outline(row.getObject("territory_id", UUID.class), row.getDouble("longitude"),
				row.getDouble("latitude"), row.getString("geometry"), row.getString("blocks")));
	}

	/**
	 * Une couche par sorte d'objet, pour ne pas confondre un groupe de bâtiments et ses constructions.
	 *
	 * @param constructions ajoute la couche des constructions
	 * @param minArea       en m² : les bâtiments plus petits, sans logement connu, sont omis
	 * @param buildings     état des bâtiments ; ceux qui n'y sont pas sont loin de tout territoire
	 */
	public byte[] findTile(UUID importId, int zoom, int x, int y, boolean constructions, double minArea, Map<String, HousingMapBuilding> buildings) {
		// L'état n'est pas en base : d'abord les bâtiments de la tuile, puis leur état joint à leur emprise
		List<String> ids = jdbc.queryForList("SELECT group_id FROM public.housing_group WHERE import_id = ? AND geom && " + TILE_AREA,
				String.class, importId, zoom, x, y).stream().filter(buildings::containsKey).toList();
		return jdbc.queryForObject("""
				WITH tile AS MATERIALIZED (
					SELECT ST_TileEnvelope(?, ?, ?) AS box, %s AS area
				), state AS MATERIALIZED (
					SELECT * FROM unnest(?::text[], ?::text[], ?::text[], ?::int[], ?::boolean[], ?::text[])
						AS s(id, category, reliability, housing, corrected, insights)
				), groups AS MATERIALIZED (
					SELECT h.group_id AS id, coalesce(s.category, CASE WHEN h.housing_count = 0 THEN 'NONE' ELSE 'OUTSIDE' END) AS category,
						s.reliability, coalesce(s.housing, h.housing_count) AS housing, nullif(s.corrected, false) AS corrected,
						nullif(s.insights, '') AS insights, h.geom AS shape
					FROM tile JOIN public.housing_group h ON h.import_id = ? AND h.geom && tile.area
						AND (h.housing_count > 0 OR ST_Area(h.geom) >= ?)
					LEFT JOIN state s ON s.id = h.group_id
				), building AS (
					SELECT g.id, g.category, g.reliability, g.housing, g.corrected, g.insights,
						ST_AsMVTGeom(ST_Transform(g.shape, 3857), tile.box, 4096, 64) AS geom
					FROM tile CROSS JOIN groups g
				), construction AS (
					SELECT c.construction_id AS id, c.group_id AS building, g.category, g.reliability, g.insights, c.height, c.fictive_height,
						ST_AsMVTGeom(ST_Transform(c.geom, 3857), tile.box, 4096, 64) AS geom
					FROM tile JOIN public.housing_construction c ON ? AND c.import_id = ? AND c.geom && tile.area
					JOIN groups g ON g.id = c.group_id
				)
				SELECT coalesce((SELECT ST_AsMVT(b, 'batiments', 4096, 'geom') FROM building b WHERE b.geom IS NOT NULL), ''::bytea)
					|| coalesce((SELECT ST_AsMVT(c, 'constructions', 4096, 'geom') FROM construction c WHERE c.geom IS NOT NULL), ''::bytea)
				""".formatted(TILE_AREA), byte[].class, zoom, x, y, zoom, x, y,
				new SqlArrayValue("text", ids.toArray()), column("text", ids, buildings, building -> building.category().name()),
				column("text", ids, buildings, building -> building.reliability() == null ? null : building.reliability().name()),
				column("int4", ids, buildings, HousingMapBuilding::housingCount),
				column("bool", ids, buildings, HousingMapBuilding::corrected),
				column("text", ids, buildings, building -> building.insights().stream().map(Enum::name).sorted().collect(Collectors.joining(","))),
				importId, minArea, constructions, importId);
	}

	private static SqlArrayValue column(String type, List<String> ids, Map<String, HousingMapBuilding> buildings,
										Function<HousingMapBuilding, Object> value) {
		return new SqlArrayValue(type, ids.stream().map(buildings::get).map(value).toArray());
	}

	/** @param buildings comme pour {@link #findTile} */
	public List<HousingMapPlaceDto> search(UUID importId, String text, int limit, Map<String, HousingMapBuilding> buildings) {
		return jdbc.query("""
				SELECT l.group_id, a.label, h.housing_count = 0 AS empty, ST_XMin(g.box) AS west, ST_YMin(g.box) AS south, ST_XMax(g.box) AS east, ST_YMax(g.box) AS north
				FROM (SELECT ban_key, label FROM public.housing_address
					WHERE import_id = ? AND strpos(lower(label), lower(?)) > 0) a
				JOIN public.housing_group_address l ON l.import_id = ? AND l.ban_key = a.ban_key
				JOIN public.housing_group h ON h.import_id = l.import_id AND h.group_id = l.group_id
				CROSS JOIN LATERAL (SELECT ST_Transform(ST_Envelope(h.geom), 4326) AS box) g
				ORDER BY strpos(lower(a.label), lower(?)), length(a.label), a.label, l.group_id
				LIMIT ?
				""", place(buildings), importId, text, importId, text, limit);
	}

	/** @param buildings comme pour {@link #findTile} */
	public List<HousingMapPlaceDto> findPlaces(UUID importId, Collection<String> ids, Map<String, HousingMapBuilding> buildings) {
		return jdbc.query("""
				SELECT h.group_id, NULL AS label, h.housing_count = 0 AS empty, ST_XMin(g.box) AS west, ST_YMin(g.box) AS south, ST_XMax(g.box) AS east, ST_YMax(g.box) AS north
				FROM public.housing_group h
				CROSS JOIN LATERAL (SELECT ST_Transform(ST_Envelope(h.geom), 4326) AS box) g
				WHERE h.import_id = ? AND h.group_id = ANY (?)
				""", place(buildings), importId, new SqlArrayValue("text", ids.toArray()));
	}

	private static RowMapper<HousingMapPlaceDto> place(Map<String, HousingMapBuilding> buildings) {
		return (row, index) -> {
			HousingMapBuilding building = buildings.get(row.getString("group_id"));
			return new HousingMapPlaceDto(row.getString("group_id"), row.getString("label"),
					building != null ? building.category() : row.getBoolean("empty") ? HousingMapCategory.NONE : HousingMapCategory.OUTSIDE,
					building == null ? null : building.reliability(),
					List.of(row.getDouble("west"), row.getDouble("south"), row.getDouble("east"), row.getDouble("north")));
		};
	}
}
