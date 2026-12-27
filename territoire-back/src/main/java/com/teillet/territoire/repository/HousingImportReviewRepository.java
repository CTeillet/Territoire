package com.teillet.territoire.repository;

import com.teillet.territoire.dto.HousingImportDto;
import com.teillet.territoire.dto.HousingImportReviewDto.CountsDto;
import com.teillet.territoire.dto.HousingImportReviewDto.RejectDto;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingCommune;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/** Lecture des imports de logements, pour les comparer avant activation. En JDBC : ces tables n'ont pas d'entités. */
@Repository
@RequiredArgsConstructor
public class HousingImportReviewRepository {
	private static final int MAX_REASONS = 20;

	private final JdbcTemplate jdbc;

	public List<HousingImportDto> findImports() {
		return jdbc.query("""
				SELECT i.*, s.active IS NOT NULL AND s.active AS is_active, EXISTS (
					SELECT 1 FROM public.housing_snapshot a JOIN public.housing_snapshot_import p ON p.snapshot_id = a.previous_id
					WHERE a.active AND p.import_id = i.id) AS is_previous
				FROM public.housing_import i
				LEFT JOIN (public.housing_snapshot_import si JOIN public.housing_snapshot s ON s.id = si.snapshot_id AND s.active) ON si.import_id = i.id
				ORDER BY i.loaded_at DESC, i.id
				""", (row, index) -> {
			HousingSourceType source = HousingSourceType.valueOf(row.getString("source"));
			return new HousingImportDto(row.getObject("id", UUID.class), source, source.getLabel(), row.getString("vintage"),
					List.of(row.getString("perimeter").split(",")), row.getString("file_name"), row.getTimestamp("loaded_at").toInstant(),
					row.getInt("group_count"), row.getInt("reject_count"), row.getBoolean("is_active"), row.getBoolean("is_previous"));
		});
	}

	public boolean canRollback() {
		return Boolean.TRUE.equals(jdbc.queryForObject(
				"SELECT EXISTS (SELECT 1 FROM public.housing_snapshot WHERE active AND previous_id IS NOT NULL)", Boolean.class));
	}

	/** Codes INSEE de l'import actif de cette source ; vide sans import actif. */
	public Set<String> findActivePerimeter(HousingSourceType source) {
		return findImports().stream().filter(item -> item.active() && item.source() == source).findFirst()
				.<Set<String>>map(item -> new TreeSet<>(item.communes())).orElseGet(Set::of);
	}

	/** Emprise des bâtiments de la BDNB active en Lambert-93 (xmin,ymin,xmax,ymax), arrondie au mètre ; vide sans BDNB active. */
	public Optional<String> findActiveExtent() {
		return findImports().stream().filter(item -> item.active() && item.source() == HousingSourceType.BDNB).findFirst().map(item ->
				jdbc.queryForObject("""
						SELECT concat_ws(',', floor(ST_XMin(e))::bigint, floor(ST_YMin(e))::bigint, ceil(ST_XMax(e))::bigint, ceil(ST_YMax(e))::bigint)
						FROM (SELECT ST_Extent(geom) AS e FROM public.housing_group WHERE import_id = ?) box
						""", String.class, item.id()));
	}

	/** Communes de la BDNB active ; leur nom est lu dans leurs adresses (« 1 Rue Haute 91260 Juvisy-sur-Orge »). */
	public List<HousingCommune> findActiveCommunes() {
		return findImports().stream().filter(item -> item.active() && item.source() == HousingSourceType.BDNB).findFirst().map(item -> {
			Map<String, String> names = findNames(item.id());
			Map<String, CountsDto> counts = findCounts(item);
			return item.communes().stream().map(code -> new HousingCommune(code, names.get(code),
					counts.containsKey(code) ? counts.get(code).records() : 0)).toList();
		}).orElseGet(List::of);
	}

	/** Nom le plus fréquent dans les adresses de chaque commune ; vide hors BDNB. */
	public Map<String, String> findNames(UUID importId) {
		Map<String, String> names = new HashMap<>();
		jdbc.query("""
				SELECT insee_code, mode() WITHIN GROUP (ORDER BY substring(label FROM '\\m\\d{5}\\s+(\\D+)$')) AS name
				FROM public.housing_address WHERE import_id = ? AND insee_code IS NOT NULL GROUP BY insee_code
				""", row -> {
			if (row.getString("name") != null) {
				names.put(row.getString("insee_code"), row.getString("name").trim());
			}
		}, importId);
		return names;
	}

	/**
	 * Enregistrements par commune ; la clé est null si la source ne donne pas la commune. Une source qui répète ses adresses
	 * chaque année n'est comptée que sur la dernière.
	 */
	public Map<String, CountsDto> findCounts(HousingImportDto item) {
		boolean bdnb = item.source() == HousingSourceType.BDNB;
		// Sous-requête indépendante des lignes : elle n'est calculée qu'une fois
		String from = bdnb ? "public.housing_group WHERE import_id = ?" : """
				public.housing_observation WHERE import_id = ?
				AND period = (SELECT max(period) FROM public.housing_observation WHERE import_id = ?)""";
		Map<String, CountsDto> counts = new HashMap<>();
		jdbc.query("SELECT insee_code, count(*) AS records, coalesce(sum(housing_count), 0) AS housing, count(*) - count(housing_count) AS unknown FROM "
				+ from + " GROUP BY insee_code", row -> {
			counts.put(row.getString("insee_code"), new CountsDto(row.getInt("records"), row.getLong("housing"), row.getInt("unknown")));
		}, bdnb ? new Object[]{item.id()} : new Object[]{item.id(), item.id()});
		return counts;
	}

	public List<RejectDto> findRejects(UUID importId) {
		return jdbc.query("""
				SELECT reason, count(*) AS total FROM public.housing_import_reject WHERE import_id = ?
				GROUP BY reason ORDER BY total DESC, reason LIMIT ?
				""", (row, index) -> new RejectDto(row.getString("reason"), row.getInt("total")), importId, MAX_REASONS);
	}

	/** Corrections en vigueur qui ont leur bâtiment dans l'import actif et plus dans l'autre. */
	public List<String> findLostCorrections(UUID activeId, UUID importId) {
		return jdbc.queryForList("""
				SELECT coalesce(c.label, c.group_id) FROM public.housing_correction c
				WHERE c.ended_at IS NULL
				AND EXISTS (SELECT 1 FROM public.housing_group g WHERE g.import_id = ? AND g.group_id = c.group_id)
				AND NOT EXISTS (SELECT 1 FROM public.housing_group g WHERE g.import_id = ? AND g.group_id = c.group_id)
				ORDER BY 1
				""", String.class, activeId, importId);
	}
}
