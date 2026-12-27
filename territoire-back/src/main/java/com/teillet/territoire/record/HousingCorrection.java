package com.teillet.territoire.record;

import com.teillet.territoire.enums.HousingCorrectionEnd;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Décision prise sur un bâtiment, en vigueur tant que {@code endedAt} est null.
 *
 * @param correctedTotal null si le total de la source a été gardé
 * @param sourceTotal    total de la source au moment de la décision, null si inconnu
 * @param outside        logements établis hors de tout territoire
 * @param coverages      part du bâtiment (0 à 1) dans chaque territoire touché au moment de la décision
 */
public record HousingCorrection(UUID id, String groupId, HousingCorrectionKind kind, Integer correctedTotal, Integer sourceTotal,
								int outside, List<HousingPart> parts, Map<UUID, Double> coverages, String reason, HousingOrigin origin,
								String author, Instant createdAt, Instant endedAt, String endedBy, HousingCorrectionEnd endReason,
								String label) {
	/** Total retenu : un changement de la source ne le modifie pas sans nouvelle décision. */
	public Integer total() {
		return correctedTotal != null ? correctedTotal : sourceTotal;
	}
}
