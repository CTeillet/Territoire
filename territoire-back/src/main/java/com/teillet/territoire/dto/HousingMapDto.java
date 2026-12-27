package com.teillet.territoire.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.teillet.territoire.enums.HousingMapCategory;
import com.teillet.territoire.enums.HousingReliability;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Ce qu'il faut pour ouvrir la carte des bâtiments, dont les emprises viennent ensuite par tuiles.
 *
 * @param version à redonner pour chaque tuile : change dès que l'estimation change
 * @param counts  bâtiments de chaque état, sans ceux qui sont loin de tout territoire
 * @param pending bâtiments qui attendent une décision, une seule fois chacun
 */
public record HousingMapDto(String version, int minZoom, int maxZoom, Map<HousingMapCategory, Long> counts,
							List<MapPendingDto> pending, List<MapTerritoryDto> territories) {
	/**
	 * @param territories territoires qu'il concerne : plusieurs s'il est partagé
	 * @param bounds      emprise : ouest, sud, est, nord
	 */
	public record MapPendingDto(String id, HousingMapCategory category, HousingReliability reliability, Set<UUID> territories, List<Double> bounds) {
	}

	/**
	 * @param pending  bâtiments du territoire qui attendent une décision ; un bâtiment partagé compte dans chacun des siens
	 * @param label    où écrire le nom : longitude, latitude
	 * @param geometry contour
	 * @param blocks   pâtés
	 */
	public record MapTerritoryDto(UUID id, String name, String city, boolean business, int pending, List<Double> label,
								  @JsonRawValue String geometry, @JsonRawValue String blocks) {
	}
}
