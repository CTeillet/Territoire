package com.teillet.territoire.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.teillet.territoire.enums.HousingPreviewState;

import java.util.List;
import java.util.UUID;

/**
 * Logements d'un territoire avant et après un changement de pâté, sans rien enregistrer.
 *
 * @param cityMedian     médiane des autres territoires de la ville dont l'estimation est complète ; null s'il n'y en a pas
 * @param cityTerritories nombre de ces territoires
 * @param neighbours     autres territoires dont le nombre de logements change
 * @param buildings      bâtiments dont la situation change dans ce territoire
 */
public record HousingPreviewDto(TerritoryHousingDto before, TerritoryHousingDto after, String city, Integer cityMedian, int cityTerritories,
								List<NeighbourChangeDto> neighbours, List<PreviewBuildingDto> buildings) {
	public record NeighbourChangeDto(UUID id, String name, Integer before, Integer after) {
	}

	/**
	 * @param before     null si le bâtiment n'était pas dans le territoire
	 * @param after      null s'il n'y est plus
	 * @param sharedWith noms des autres territoires qu'il touche, s'il est à répartir
	 */
	public record PreviewBuildingDto(String id, Integer housingCount, HousingPreviewState before, HousingPreviewState after,
									 List<String> sharedWith, @JsonRawValue String geometry) {
	}
}
