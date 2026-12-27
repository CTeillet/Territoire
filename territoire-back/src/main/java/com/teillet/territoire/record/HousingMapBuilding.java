package com.teillet.territoire.record;

import com.teillet.territoire.enums.HousingInsight;
import com.teillet.territoire.enums.HousingMapCategory;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingReliability;

import java.util.Set;

/**
 * Ce que la carte dit d'un bâtiment.
 *
 * @param reliability null s'il n'y a pas d'estimation (nombre inconnu, zéro ou hors territoire)
 * @param corrected   corrigé à la main, même s'il reste des logements à répartir
 */
public record HousingMapBuilding(HousingMapCategory category, HousingReliability reliability, Integer housingCount, boolean corrected,
								 Set<HousingInsight> insights) {
	public static HousingMapBuilding of(HousingGroupPlacement group, Set<HousingInsight> insights) {
		HousingMapCategory category = category(group, insights);
		return new HousingMapBuilding(category, reliability(category, group.buildings().fictiveGeometry()), group.buildings().housingCount(),
				group.correction() != null, insights);
	}

	private static HousingMapCategory category(HousingGroupPlacement group, Set<HousingInsight> insights) {
		HousingPlacement placement = group.placement();
		HousingBuildings buildings = group.buildings();
		if (group.correction() != null && !group.correction().reviews().isEmpty()) {
			return HousingMapCategory.REVIEW;
		}
		if (group.hasRemainder() || buildings.hasHousing() && (placement == HousingPlacement.SHARED || placement == HousingPlacement.OVERFLOW)) {
			return insights.contains(HousingInsight.PROPOSAL) ? HousingMapCategory.PROPOSAL
					: insights.contains(HousingInsight.CONTRADICTION) ? HousingMapCategory.CONTRADICTION : HousingMapCategory.TO_DISTRIBUTE;
		}
		if (group.correction() != null) {
			return HousingMapCategory.CORRECTED;
		}
		if (buildings.housingCount() != null && buildings.housingCount() == 0) {
			return HousingMapCategory.NONE;
		}
		if (placement == HousingPlacement.NEARBY || placement == HousingPlacement.BUSINESS || placement == HousingPlacement.FAR) {
			return HousingMapCategory.OUTSIDE;
		}
		return buildings.housingCount() == null ? HousingMapCategory.UNKNOWN : HousingMapCategory.COUNTED;
	}

	private static HousingReliability reliability(HousingMapCategory category, boolean fictiveGeometry) {
		return switch (category) {
			case CORRECTED -> HousingReliability.HIGH;
			case COUNTED -> fictiveGeometry ? HousingReliability.MEDIUM : HousingReliability.HIGH;
			case PROPOSAL, REVIEW -> HousingReliability.MEDIUM;
			case TO_DISTRIBUTE, CONTRADICTION -> HousingReliability.LOW;
			case UNKNOWN, NONE, OUTSIDE -> null;
		};
	}
}
