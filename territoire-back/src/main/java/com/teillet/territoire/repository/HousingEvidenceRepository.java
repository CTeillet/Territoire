package com.teillet.territoire.repository;

import com.teillet.territoire.dto.HousingBreakdownDto.YearDto;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingEvidence;
import com.teillet.territoire.record.HousingEvidence.Address;
import com.teillet.territoire.record.HousingEvidence.Construction;
import com.teillet.territoire.record.HousingEvidence.IgnObject;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiConsumer;

/**
 * Constructions, adresses et nombres des autres sources (migration V14) pour quelques bâtiments. PostGIS les situe dans
 * les territoires ; les règles sont dans HousingDistributor.
 */
@Repository
@RequiredArgsConstructor
public class HousingEvidenceRepository {
	/** Territoires cherchés autour d'un bâtiment : une entrée peut s'ouvrir à côté de lui. */
	private static final int SEARCH_METERS = 200;
	/** Paramètres : import, bâtiments. */
	private static final String SHAPES = """
			WITH g AS MATERIALIZED (
				SELECT group_id, ST_Transform(ST_Expand(geom, %d), 4326) AS box
				FROM public.housing_group WHERE import_id = ? AND group_id = ANY (?)
			), near AS (
				SELECT DISTINCT b.territory_id FROM g JOIN public.block b ON b.block && g.box
			), shape AS MATERIALIZED (
				SELECT t.id, ST_CollectionExtract(ST_UnaryUnion(ST_Collect(ST_MakeValid(ST_Transform(b.block, 2154)))), 3) AS geom
				FROM near JOIN public.territory t ON t.id = near.territory_id JOIN public.block b ON b.territory_id = t.id
				WHERE t.archived_at IS NULL AND b.block IS NOT NULL
				GROUP BY t.id
			)
			""".formatted(SEARCH_METERS);

	private final JdbcTemplate jdbc;

	/**
	 * @param importId import de la BDNB
	 * @param sources  imports actifs des autres sources
	 */
	public Map<String, HousingEvidence> find(UUID importId, Map<HousingSourceType, UUID> sources, Collection<String> groupIds) {
		Map<String, HousingEvidence> evidence = new HashMap<>();
		if (groupIds.isEmpty()) {
			return evidence;
		}
		SqlArrayValue ids = new SqlArrayValue("text", groupIds.toArray());
		groupIds.forEach(id -> evidence.put(id, new HousingEvidence(new ArrayList<>(), new ArrayList<>())));
		findConstructions(importId, sources.get(HousingSourceType.IGN), ids, evidence);
		findAddresses(importId, sources, ids, evidence);
		return evidence;
	}

	private void findConstructions(UUID importId, UUID ignImportId, SqlArrayValue ids, Map<String, HousingEvidence> evidence) {
		Map<String, Construction> constructions = new HashMap<>();
		// Formes corrigées et boîtes préparées une seule fois : elles sont comparées à chaque territoire
		jdbc.query(SHAPES + """
				, part AS MATERIALIZED (
					SELECT c.group_id, c.construction_id, c.fictive_geometry, c.height, c.fictive_height, ST_CollectionExtract(ST_MakeValid(c.geom), 3) AS geom
					FROM g JOIN public.housing_construction c ON c.import_id = ? AND c.group_id = g.group_id
				)
				SELECT c.group_id, c.construction_id, c.fictive_geometry, c.height, c.fictive_height, p.territory_id, p.coverage
				FROM part c LEFT JOIN LATERAL (
					SELECT s.id AS territory_id, ST_Area(ST_Intersection(c.geom, s.geom)) / nullif(ST_Area(c.geom), 0) AS coverage
					FROM shape s WHERE s.geom && c.geom AND ST_Intersects(s.geom, c.geom)
				) p ON p.coverage > 0.0001
				ORDER BY c.construction_id
				""", row -> {
			String id = row.getString("construction_id");
			Construction construction = constructions.get(id);
			if (construction == null) {
				construction = new Construction(id, row.getBoolean("fictive_geometry"), row.getObject("height", Double.class),
						row.getBoolean("fictive_height"), new HashMap<>(), new ArrayList<>());
				constructions.put(id, construction);
				evidence.get(row.getString("group_id")).constructions().add(construction);
			}
			UUID territoryId = row.getObject("territory_id", UUID.class);
			if (territoryId != null) {
				construction.coverages().put(territoryId, Math.min(1, row.getDouble("coverage")));
			}
		}, importId, ids, importId);
		jdbc.query("""
				SELECT k.construction_id, k.cleabs, k.shared, o.housing_count, o.quality
				FROM public.housing_construction c
				JOIN public.housing_construction_ign k ON k.import_id = c.import_id AND k.construction_id = c.construction_id
				LEFT JOIN public.housing_observation o ON o.import_id = ? AND o.source_key = k.cleabs AND o.period = ''
				WHERE c.import_id = ? AND c.group_id = ANY (?)
				ORDER BY k.cleabs
				""", row -> {
			constructions.get(row.getString("construction_id")).ignObjects().add(new IgnObject(row.getString("cleabs"),
					row.getBoolean("shared"), row.getObject("housing_count", Integer.class), row.getString("quality")));
		}, ignImportId, importId, ids);
	}

	private void findAddresses(UUID importId, Map<HousingSourceType, UUID> sources, SqlArrayValue ids, Map<String, HousingEvidence> evidence) {
		Map<String, Map<HousingSourceType, Integer>> counts = new HashMap<>();
		for (HousingSourceType source : List.of(HousingSourceType.ARCEP, HousingSourceType.ENEDIS)) {
			if (sources.containsKey(source)) {
				findCounts(importId, sources.get(source), ids, true, (key, year) ->
						counts.computeIfAbsent(key, address -> new EnumMap<>(HousingSourceType.class)).put(source, year.housingCount()));
			}
		}
		Map<String, Set<String>> constructions = new HashMap<>();
		jdbc.query("""
				SELECT c.group_id, l.ban_key, l.construction_id
				FROM public.housing_construction c
				JOIN public.housing_construction_address l ON l.import_id = c.import_id AND l.construction_id = c.construction_id
				WHERE c.import_id = ? AND c.group_id = ANY (?)
				""", row -> {
			constructions.computeIfAbsent(row.getString("group_id") + '|' + row.getString("ban_key"), key -> new HashSet<>())
					.add(row.getString("construction_id"));
		}, importId, ids);
		jdbc.query(SHAPES + """
				SELECT l.group_id, l.ban_key, a.label,
					EXISTS (SELECT 1 FROM public.housing_group_address o
						JOIN public.housing_group h ON h.import_id = o.import_id AND h.group_id = o.group_id
						WHERE o.import_id = l.import_id AND o.ban_key = l.ban_key AND o.group_id <> l.group_id
						AND h.housing_count IS DISTINCT FROM 0) AS shared,
					ARRAY(SELECT s.id::text FROM shape s WHERE s.geom && a.geom AND ST_Covers(s.geom, a.geom)) AS territories
				FROM g JOIN public.housing_group_address l ON l.import_id = ? AND l.group_id = g.group_id
				LEFT JOIN public.housing_address a ON a.import_id = l.import_id AND a.ban_key = l.ban_key
				ORDER BY l.ban_key
				""", row -> {
			String key = row.getString("ban_key");
			Set<UUID> territories = new HashSet<>();
			for (String id : (String[]) row.getArray("territories").getArray()) {
				territories.add(UUID.fromString(id));
			}
			evidence.get(row.getString("group_id")).addresses().add(new Address(key, row.getString("label"), row.getBoolean("shared"),
					constructions.getOrDefault(row.getString("group_id") + '|' + key, Set.of()), territories, counts.getOrDefault(key, Map.of())));
		}, importId, ids, importId);
	}

	/** Toutes les années d'Enedis pour un bâtiment, par adresse, de la dernière à la première. */
	public Map<String, List<YearDto>> findHistory(UUID importId, UUID enedisImportId, String groupId) {
		Map<String, List<YearDto>> history = new HashMap<>();
		findCounts(importId, enedisImportId, new SqlArrayValue("text", groupId), false, (key, year) ->
				history.computeIfAbsent(key, address -> new ArrayList<>()).add(year));
		return history;
	}

	/**
	 * Nombres d'une source par adresse et par année : par la clé, ou à défaut par le libellé s'il est unique dans la commune.
	 * Une clé inconnue de la BDNB est cherchée par son libellé ; une clé connue n'est jamais contredite.
	 *
	 * @param latest seulement la dernière année de la source
	 */
	private void findCounts(UUID importId, UUID sourceId, SqlArrayValue ids, boolean latest, BiConsumer<String, YearDto> consumer) {
		jdbc.query("""
				WITH address AS MATERIALIZED (
					SELECT DISTINCT ban_key FROM public.housing_group_address WHERE import_id = ? AND group_id = ANY (?)
				), latest AS MATERIALIZED (
					SELECT max(period) AS period FROM public.housing_observation WHERE import_id = ? AND ?
				), observed AS (
					SELECT a.ban_key, o.period, o.housing_count
					FROM address a JOIN public.housing_observation o ON o.import_id = ? AND o.ban_key = a.ban_key
					WHERE o.period = coalesce((SELECT period FROM latest), o.period)
					UNION ALL
					SELECT a.ban_key, o.period, o.housing_count
					FROM address a
					JOIN public.housing_address_match m ON m.import_id = ? AND m.ban_key = a.ban_key
					JOIN public.housing_observation o ON o.import_id = ? AND o.insee_code = m.insee_code AND o.match_label = m.match_label
					WHERE o.period = coalesce((SELECT period FROM latest), o.period)
					AND NOT EXISTS (SELECT 1 FROM public.housing_address_match other WHERE other.import_id = m.import_id
						AND other.insee_code = m.insee_code AND other.match_label = m.match_label AND other.ban_key <> m.ban_key)
					AND NOT EXISTS (SELECT 1 FROM public.housing_address known WHERE known.import_id = m.import_id AND known.ban_key = o.ban_key)
				)
				SELECT ban_key, period, sum(housing_count) AS housing FROM observed
				GROUP BY ban_key, period HAVING bool_and(housing_count IS NOT NULL)
				ORDER BY ban_key, period DESC
				""", row -> {
			consumer.accept(row.getString("ban_key"), new YearDto(row.getString("period"), row.getInt("housing")));
		}, importId, ids, sourceId, latest, sourceId, importId, sourceId);
	}
}
