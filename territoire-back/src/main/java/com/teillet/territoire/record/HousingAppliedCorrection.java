package com.teillet.territoire.record;

import com.teillet.territoire.enums.HousingReview;

import java.util.List;
import java.util.Set;

/**
 * Correction en vigueur confrontée aux données actuelles.
 *
 * @param sourceTotal total actuel de la source, null si inconnu
 * @param parts       parts des territoires encore en service
 * @param remainder   logements restant à attribuer (répartition seulement)
 */
public record HousingAppliedCorrection(HousingCorrection correction, Integer sourceTotal, List<HousingPart> parts, int remainder,
									   Set<HousingReview> reviews) {
}
