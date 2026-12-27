package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingInsight;
import com.teillet.territoire.enums.HousingPlacement;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Groupe de bâtiments et les territoires concernés.
 *
 * @param housingCount nombre retenu : celui de la correction s'il y en a une
 * @param correction   null sans correction manuelle
 * @param insights     ce qu'apportent les sources, vide s'il n'y a rien à répartir
 */
public record HousingGroupDto(String id, List<String> addresses, Integer housingCount, boolean landRecord, String usage,
							  boolean fictiveGeometry, long area, HousingPlacement placement, List<GroupTerritoryDto> territories,
							  HousingCorrectionDto correction, Set<HousingInsight> insights) {

	/** @param coveragePercent part du groupe dans le territoire, arrondie vers le bas : 100 veut dire en entier */
	public record GroupTerritoryDto(UUID id, String name, String city, boolean business, int coveragePercent, long distanceMeters) {
	}
}
