package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingReliability;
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
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** Règles des corrections manuelles et des propositions, sans base de données. */
final class HousingCorrector {
	/** Variation de la part d'un territoire à partir de laquelle une correction est à revoir. */
	private static final double COVERAGE_CHANGE = 0.05;

	private HousingCorrector() {
	}

	/** Un territoire archivé, supprimé ou devenu zone d'activités ne reçoit plus de logements. */
	static boolean accepts(HousingTerritory territory) {
		return territory != null && !territory.business();
	}

	/** Correction prioritaire sur le placement automatique, appliquée même s'il faut la revoir. */
	static HousingGroupPlacement apply(HousingGroupPlacement automatic, HousingCorrection correction,
									   Map<UUID, HousingTerritory> territories, boolean shapeChanged) {
		List<HousingPart> parts = correction.parts().stream().filter(part -> accepts(territories.get(part.territoryId()))).toList();
		int remainder = correction.kind() == HousingCorrectionKind.DISTRIBUTION
				? correction.total() - correction.outside() - sum(parts) : 0;
		HousingAppliedCorrection applied = new HousingAppliedCorrection(correction, automatic.buildings().housingCount(), parts, remainder,
				reviews(automatic, correction, parts.size() < correction.parts().size(), shapeChanged));
		HousingPlacement placement = switch (correction.kind()) {
			case TOTAL -> automatic.placement();
			case DISTRIBUTION -> HousingPlacement.DISTRIBUTED;
			case EXCLUSION -> HousingPlacement.EXCLUDED;
		};
		Integer retained = correction.kind() == HousingCorrectionKind.EXCLUSION ? automatic.buildings().housingCount() : correction.total();
		return new HousingGroupPlacement(automatic.buildings().withHousing(retained), placement, automatic.contacts(), applied);
	}

	private static Set<HousingReview> reviews(HousingGroupPlacement automatic, HousingCorrection correction, boolean territoryGone,
											  boolean shapeChanged) {
		Set<HousingReview> reviews = EnumSet.noneOf(HousingReview.class);
		if (!Objects.equals(automatic.buildings().housingCount(), correction.sourceTotal())) {
			reviews.add(HousingReview.TOTAL_CHANGED);
		}
		if (shapeChanged) {
			reviews.add(HousingReview.SHAPE_CHANGED);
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

	/**
	 * Propositions à valider à la main, jamais appliquées seules. Le tracé est la première source ; les suivantes
	 * (IGN, Arcep, Enedis) s'ajouteront à cette liste.
	 */
	static List<HousingHypothesisDto> hypotheses(HousingGroupPlacement group, Integer total, Map<UUID, HousingTerritory> territories,
												 int coveragePercent) {
		return outline(group, total, territories, coveragePercent / 100.0).stream().toList();
	}

	/** Bâtiment au seuil dans un territoire, et qui ne déborde chez aucun voisin de plus que ce que le seuil tolère. */
	private static Optional<HousingHypothesisDto> outline(HousingGroupPlacement group, Integer total, Map<UUID, HousingTerritory> territories,
														  double threshold) {
		List<HousingContact> claims = group.contacts().stream().filter(HousingContact::overlaps)
				.filter(contact -> accepts(territories.get(contact.territoryId()))).toList();
		if (total == null || total == 0 || claims.size() < 2 || claims.getFirst().coverage() < threshold
				|| claims.stream().skip(1).anyMatch(contact -> contact.coverage() > 1 - threshold)) {
			return Optional.empty();
		}
		HousingTerritory main = territories.get(claims.getFirst().territoryId());
		return Optional.of(new HousingHypothesisDto(HousingOrigin.OUTLINE, null, total,
				List.of(new HousingPart(main.id(), main.name(), total)), 0, 0, HousingReliability.HIGH, List.of()));
	}
}
