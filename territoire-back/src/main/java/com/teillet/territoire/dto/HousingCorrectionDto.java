package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingCorrectionEnd;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingReview;
import com.teillet.territoire.record.HousingAppliedCorrection;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingPart;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Correction manuelle, en vigueur ou ancienne.
 *
 * @param total       total retenu, null si inconnu (bâtiment exclu)
 * @param sourceTotal total de la source au moment de la décision
 * @param parts       parts décidées, y compris d'un territoire qui n'est plus en service
 * @param gone        territoires de la répartition qui ne sont plus en service
 * @param remainder   null pour une ancienne correction, dont le reste ne se calcule plus
 */
public record HousingCorrectionDto(UUID id, HousingCorrectionKind kind, Integer total, Integer sourceTotal, boolean totalCorrected,
								   List<HousingPart> parts, int outside, Integer remainder, String reason, HousingOrigin origin,
								   String author, Instant createdAt, Instant endedAt, String endedBy, HousingCorrectionEnd endReason,
								   Set<HousingReview> reviews, Set<UUID> gone) {
	public static HousingCorrectionDto of(HousingCorrection correction) {
		return of(correction, null, Set.of(), Set.of());
	}

	public static HousingCorrectionDto of(HousingAppliedCorrection applied) {
		if (applied == null) {
			return null;
		}
		Set<UUID> gone = applied.correction().parts().stream().filter(part -> !applied.parts().contains(part))
				.map(HousingPart::territoryId).collect(Collectors.toSet());
		return of(applied.correction(), applied.remainder(), applied.reviews(), gone);
	}

	/** Pour le journal des actions. */
	public String describe() {
		String decision = switch (kind) {
			case EXCLUSION -> "exclu";
			case TOTAL -> total + " logement(s)";
			case DISTRIBUTION -> total + " logement(s) : " + Stream.concat(
					parts.stream().map(part -> part.territoryName() + " " + part.housingCount()),
					Stream.of(outside > 0 ? "hors territoire " + outside : "", remainder != null && remainder > 0 ? "reste " + remainder : "")
							.filter(text -> !text.isEmpty())).collect(Collectors.joining(", "));
		};
		return decision + " (" + reason + ")";
	}

	private static HousingCorrectionDto of(HousingCorrection c, Integer remainder, Set<HousingReview> reviews, Set<UUID> gone) {
		return new HousingCorrectionDto(c.id(), c.kind(), c.total(), c.sourceTotal(), c.correctedTotal() != null, c.parts(), c.outside(),
				remainder, c.reason(), c.origin(), c.author(), c.createdAt(), c.endedAt(), c.endedBy(), c.endReason(), reviews, gone);
	}
}
