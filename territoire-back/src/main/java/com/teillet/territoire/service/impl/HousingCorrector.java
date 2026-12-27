package com.teillet.territoire.service.impl;

import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingReview;
import com.teillet.territoire.record.HousingAppliedCorrection;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.record.HousingTerritory;

import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** Règles des corrections manuelles, sans base de données. */
final class HousingCorrector {
	/** Variation de la part d'un territoire à partir de laquelle une correction est à revoir. */
	private static final double COVERAGE_CHANGE = 0.05;

	private HousingCorrector() {
	}

	/** Un territoire archivé, supprimé ou devenu zone d'activités ne reçoit plus de logements. */
	static boolean accepts(HousingTerritory territory) {
		return territory != null && !territory.business();
	}

	/**
	 * Correction prioritaire sur le placement automatique, appliquée même s'il faut la revoir.
	 *
	 * @param detected motifs déjà connus : emprise ou source changées
	 */
	static HousingGroupPlacement apply(HousingGroupPlacement automatic, HousingCorrection correction,
									   Map<UUID, HousingTerritory> territories, Set<HousingReview> detected) {
		List<HousingPart> parts = correction.parts().stream().filter(part -> accepts(territories.get(part.territoryId()))).toList();
		int remainder = correction.kind() == HousingCorrectionKind.DISTRIBUTION
				? correction.total() - correction.outside() - sum(parts) : 0;
		HousingAppliedCorrection applied = new HousingAppliedCorrection(correction, automatic.buildings().housingCount(), parts, remainder,
				reviews(automatic, correction, parts.size() < correction.parts().size(), detected));
		HousingPlacement placement = switch (correction.kind()) {
			case TOTAL -> automatic.placement();
			case DISTRIBUTION -> HousingPlacement.DISTRIBUTED;
			case EXCLUSION -> HousingPlacement.EXCLUDED;
		};
		Integer retained = correction.kind() == HousingCorrectionKind.EXCLUSION ? automatic.buildings().housingCount() : correction.total();
		return new HousingGroupPlacement(automatic.buildings().withHousing(retained), placement, automatic.contacts(), applied);
	}

	private static Set<HousingReview> reviews(HousingGroupPlacement automatic, HousingCorrection correction, boolean territoryGone,
											  Set<HousingReview> detected) {
		Set<HousingReview> reviews = EnumSet.noneOf(HousingReview.class);
		reviews.addAll(detected);
		if (!Objects.equals(automatic.buildings().housingCount(), correction.sourceTotal())) {
			reviews.add(HousingReview.TOTAL_CHANGED);
		}
		if (territoryGone) {
			reviews.add(HousingReview.TERRITORY_GONE);
		}
		// Un total corrigé suit de toute façon les territoires actuels
		if (correction.kind() != HousingCorrectionKind.TOTAL && coveragesChanged(correction.coverages(), coverages(automatic))) {
			reviews.add(HousingReview.TERRITORIES_CHANGED);
		}
		return reviews;
	}

	private static boolean coveragesChanged(Map<UUID, Double> before, Map<UUID, Double> now) {
		Set<UUID> ids = new HashSet<>(before.keySet());
		ids.addAll(now.keySet());
		return ids.stream().anyMatch(id -> Math.abs(before.getOrDefault(id, 0.0) - now.getOrDefault(id, 0.0)) > COVERAGE_CHANGE);
	}

	static Map<UUID, Double> coverages(HousingGroupPlacement group) {
		return group.contacts().stream().filter(HousingContact::overlaps)
				.collect(Collectors.toMap(HousingContact::territoryId, HousingContact::coverage, (a, b) -> a, HashMap::new));
	}

	static int sum(List<HousingPart> parts) {
		return parts.stream().mapToInt(HousingPart::housingCount).sum();
	}
}
