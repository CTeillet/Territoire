package com.teillet.territoire.repository;

import com.teillet.territoire.enums.HousingCorrectionEnd;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.record.HousingSource;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Corrections manuelles (migration V13) : ajoutées ou closes, jamais modifiées ni supprimées. */
@Repository
@RequiredArgsConstructor
public class HousingCorrectionRepository {
	/** Part de l'emprise qui doit changer pour qu'une correction soit à revoir. */
	private static final double SHAPE_CHANGE = 0.05;
	private static final int MAX_CANDIDATES = 5;

	private final JdbcTemplate jdbc;

	/** Corrections en vigueur, dans un ordre stable. */
	public List<HousingCorrection> findActive() {
		return find("WHERE c.ended_at IS NULL ORDER BY c.group_id");
	}

	public List<HousingCorrection> findById(UUID id) {
		return find("WHERE c.id = ?", id);
	}

	/** Anciennes corrections du bâtiment et de celui dont il a repris la correction, la dernière d'abord. */
	public List<HousingCorrection> findHistory(String groupId) {
		return find("""
				WHERE c.ended_at IS NOT NULL AND c.group_id IN (
					WITH RECURSIVE origin AS (
						SELECT ?::text AS group_id
						UNION
						SELECT old.group_id::text FROM origin
						JOIN public.housing_correction moved ON moved.group_id = origin.group_id
						JOIN public.housing_correction old ON old.id = moved.moved_from
					)
					SELECT group_id FROM origin)
				ORDER BY c.ended_at DESC, c.created_at DESC""", groupId);
	}

	private List<HousingCorrection> find(String filter, Object... args) {
		record Row(UUID id, String groupId, HousingCorrectionKind kind, Integer correctedTotal, Integer sourceTotal, int outside,
				   String reason, HousingOrigin origin, String author, Instant createdAt, Instant endedAt, String endedBy,
				   HousingCorrectionEnd endReason, String label) {
		}
		List<Row> rows = jdbc.query("SELECT c.* FROM public.housing_correction c " + filter, (row, index) -> {
			Timestamp endedAt = row.getTimestamp("ended_at");
			String endReason = row.getString("end_reason");
			return new Row(row.getObject("id", UUID.class), row.getString("group_id"), HousingCorrectionKind.valueOf(row.getString("kind")),
					row.getObject("corrected_total", Integer.class), row.getObject("source_total", Integer.class), row.getInt("outside_count"),
					row.getString("reason"), HousingOrigin.valueOf(row.getString("origin")), row.getString("author"),
					row.getTimestamp("created_at").toInstant(), endedAt == null ? null : endedAt.toInstant(), row.getString("ended_by"),
					endReason == null ? null : HousingCorrectionEnd.valueOf(endReason), row.getString("label"));
		}, args);
		if (rows.isEmpty()) {
			return List.of();
		}
		SqlArrayValue ids = new SqlArrayValue("uuid", rows.stream().map(Row::id).toArray());
		Map<UUID, List<HousingPart>> parts = new HashMap<>();
		jdbc.query("""
				SELECT * FROM public.housing_correction_part WHERE correction_id = ANY (?)
				ORDER BY correction_id, housing_count DESC, territory_name, territory_id""", row -> {
			parts.computeIfAbsent(row.getObject("correction_id", UUID.class), id -> new ArrayList<>())
					.add(new HousingPart(row.getObject("territory_id", UUID.class), row.getString("territory_name"), row.getInt("housing_count")));
		}, ids);
		Map<UUID, Map<UUID, Double>> coverages = new HashMap<>();
		jdbc.query("SELECT * FROM public.housing_correction_coverage WHERE correction_id = ANY (?)", row -> {
			coverages.computeIfAbsent(row.getObject("correction_id", UUID.class), id -> new HashMap<>())
					.put(row.getObject("territory_id", UUID.class), row.getDouble("coverage"));
		}, ids);
		return rows.stream().map(r -> new HousingCorrection(r.id(), r.groupId(), r.kind(), r.correctedTotal(), r.sourceTotal(), r.outside(),
				parts.getOrDefault(r.id(), List.of()), coverages.getOrDefault(r.id(), Map.of()), r.reason(), r.origin(), r.author(),
				r.createdAt(), r.endedAt(), r.endedBy(), r.endReason(), r.label())).toList();
	}

	/** Bâtiments corrigés dont l'emprise a nettement changé depuis la décision. */
	public Set<String> findChangedShapes(UUID importId) {
		return new HashSet<>(jdbc.queryForList("""
				SELECT c.group_id
				FROM public.housing_correction c
				JOIN public.housing_group h ON h.import_id = ? AND h.group_id = c.group_id
				CROSS JOIN LATERAL (SELECT ST_CollectionExtract(ST_MakeValid(c.geom), 3) AS before, ST_CollectionExtract(ST_MakeValid(h.geom), 3) AS now) s
				WHERE c.ended_at IS NULL AND ST_Area(ST_SymDifference(s.before, s.now)) > ? * greatest(ST_Area(s.before), ST_Area(s.now))
				""", String.class, importId, SHAPE_CHANGE));
	}

	/** Bâtiments actuels à l'endroit ou à une adresse de celui de la correction, le plus de surface commune d'abord. */
	public List<String> findCandidates(UUID importId, UUID correctionId) {
		return jdbc.queryForList("""
				WITH c AS (SELECT ST_CollectionExtract(ST_MakeValid(geom), 3) AS geom, ban_keys FROM public.housing_correction WHERE id = ?),
				ids AS (
					SELECT h.group_id FROM c JOIN public.housing_group h ON ST_DWithin(h.geom, c.geom, 0) WHERE h.import_id = ?
					UNION
					SELECT l.group_id FROM c JOIN public.housing_group_address l ON l.ban_key = ANY (c.ban_keys) WHERE l.import_id = ?
				)
				SELECT h.group_id FROM ids JOIN public.housing_group h ON h.import_id = ? AND h.group_id = ids.group_id CROSS JOIN c
				ORDER BY ST_Area(ST_Intersection(ST_CollectionExtract(ST_MakeValid(h.geom), 3), c.geom)) DESC, h.group_id
				LIMIT ?
				""", String.class, correctionId, importId, importId, importId, MAX_CANDIDATES);
	}

	/** Ajoute une correction et l'état actuel de son bâtiment. L'index unique refuse une seconde correction en vigueur. */
	public void insert(HousingCorrection correction, HousingSource source, UUID movedFrom) {
		jdbc.update("""
				INSERT INTO public.housing_correction (id, group_id, kind, corrected_total, outside_count, reason, origin, author, created_at,
					moved_from, source, vintage, source_total, ban_keys, label, geom)
				SELECT ?, h.group_id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, h.housing_count,
					ARRAY(SELECT l.ban_key::text FROM public.housing_group_address l
						WHERE l.import_id = h.import_id AND l.group_id = h.group_id ORDER BY l.ban_key),
					(SELECT string_agg(a.label, ' ; ' ORDER BY a.ban_key) FROM public.housing_group_address l
						JOIN public.housing_address a ON a.import_id = l.import_id AND a.ban_key = l.ban_key
						WHERE l.import_id = h.import_id AND l.group_id = h.group_id),
					h.geom
				FROM public.housing_group h WHERE h.import_id = ? AND h.group_id = ?
				""", correction.id(), correction.kind().name(), correction.correctedTotal(), correction.outside(), correction.reason(),
				correction.origin().name(), correction.author(), Timestamp.from(correction.createdAt()), movedFrom, source.source(),
				source.vintage(), source.importId(), correction.groupId());
		Collection<HousingPart> parts = correction.parts();
		jdbc.batchUpdate("INSERT INTO public.housing_correction_part (correction_id, territory_id, territory_name, housing_count) VALUES (?, ?, ?, ?)",
				parts.stream().map(part -> new Object[]{correction.id(), part.territoryId(), part.territoryName(), part.housingCount()}).toList());
		jdbc.batchUpdate("INSERT INTO public.housing_correction_coverage (correction_id, territory_id, coverage) VALUES (?, ?, ?)",
				correction.coverages().entrySet().stream().map(entry -> new Object[]{correction.id(), entry.getKey(), entry.getValue()}).toList());
	}

	/** @return false si elle n'était plus en vigueur */
	public boolean end(UUID id, HousingCorrectionEnd reason, String author, Instant at) {
		return jdbc.update("UPDATE public.housing_correction SET ended_at = ?, ended_by = ?, end_reason = ? WHERE id = ? AND ended_at IS NULL",
				Timestamp.from(at), author, reason.name(), id) == 1;
	}
}
