package com.teillet.territoire.repository;

import com.teillet.territoire.enums.TerritoryType;
import com.teillet.territoire.record.HousingBuildings;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Lectures propres au bilan des logements : tous les bâtiments des communes chargées, même loin des territoires. */
@Repository
@RequiredArgsConstructor
public class HousingBalanceRepository {
	private final JdbcTemplate jdbc;

	/** Bâtiment avec sa commune. */
	public record CommuneBuildings(String inseeCode, HousingBuildings buildings) {
	}

	public List<CommuneBuildings> findBuildings(UUID importId) {
		return jdbc.query("""
				SELECT insee_code, group_id, housing_count, has_land_record, main_usage, fictive_geometry, ST_Area(geom) AS area
				FROM public.housing_group WHERE import_id = ?
				""", (row, index) -> new CommuneBuildings(row.getString("insee_code"), new HousingBuildings(row.getString("group_id"),
				row.getObject("housing_count", Integer.class), row.getBoolean("has_land_record"), row.getString("main_usage"),
				row.getBoolean("fictive_geometry"), row.getDouble("area"))), importId);
	}

	/** Type de chaque territoire, sans ceux qui n'en ont pas. */
	public Map<UUID, TerritoryType> findTypes() {
		Map<UUID, TerritoryType> types = new HashMap<>();
		jdbc.query("SELECT id, type FROM public.territory WHERE type IS NOT NULL AND archived_at IS NULL", row -> {
			types.put(row.getObject("id", UUID.class), TerritoryType.valueOf(row.getString("type")));
		});
		return types;
	}

	/** Bâtiments dont une adresse contient ce texte. */
	public Set<String> findByAddress(UUID importId, String text) {
		return new HashSet<>(jdbc.queryForList("""
				SELECT DISTINCT l.group_id FROM public.housing_group_address l
				JOIN public.housing_address a ON a.import_id = l.import_id AND a.ban_key = l.ban_key
				WHERE l.import_id = ? AND strpos(lower(a.label), lower(?)) > 0
				""", String.class, importId, text));
	}
}
