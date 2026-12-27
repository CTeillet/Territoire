package com.teillet.territoire.dto;

import com.teillet.territoire.record.HousingPart;

import java.util.List;

/**
 * Ce qu'une source dit de la répartition d'un bâtiment.
 *
 * @param total      somme de ce qu'elle donne pour le bâtiment, null si elle n'en dit rien
 * @param unassigned logements qu'elle ne permet pas de situer dans un territoire
 */
public record HousingReadingDto(Integer total, List<HousingPart> parts, int outside, int unassigned) {
}
