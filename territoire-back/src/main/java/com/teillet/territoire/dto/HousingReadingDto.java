package com.teillet.territoire.dto;

import com.teillet.territoire.record.HousingPart;

import java.util.List;
import java.util.UUID;

/**
 * Ce qu'une source dit de la répartition d'un bâtiment.
 *
 * @param total      somme de ce qu'elle donne pour le bâtiment, null si elle n'en dit rien
 * @param unassigned logements qu'elle ne permet pas de situer dans un territoire
 * @param items      détail par construction (IGN) ou par adresse
 */
public record HousingReadingDto(Integer total, List<HousingPart> parts, int outside, int unassigned, List<ItemDto> items) {

	/**
	 * @param housingCount null si la source ne le donne pas
	 * @param territoryId  null hors de tout territoire, ou s'il y a un problème
	 * @param problem      pourquoi il ne peut pas être situé avec certitude, null si rien à signaler
	 */
	public record ItemDto(String label, Integer housingCount, UUID territoryId, String problem) {
	}
}
