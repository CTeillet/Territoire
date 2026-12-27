package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingCondition;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.record.HousingPart;

import java.util.List;

/**
 * Répartition proposée par une source, à valider à la main.
 *
 * @param vintage   millésime de la source, null si elle n'en a pas (tracé des territoires)
 * @param total     logements du bâtiment, à répartir
 * @param remainder logements qu'elle ne permet pas d'attribuer
 * @param proposal  toutes les conditions sont remplies : peut être acceptée telle quelle ; sinon, à consulter
 */
public record HousingHypothesisDto(HousingOrigin origin, String vintage, int total, List<HousingPart> parts, int outside, int remainder,
								   HousingReliability reliability, boolean proposal, List<ConditionDto> conditions) {

	/** @param problems vide si la condition est remplie */
	public record ConditionDto(HousingCondition condition, List<String> problems) {
	}
}
