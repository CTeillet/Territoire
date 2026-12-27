package com.teillet.territoire.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Tout ce qui permet de décider pour un bâtiment.
 *
 * @param geometry    emprise en GeoJSON
 * @param territories territoires touchés ou proches, avec leur forme
 * @param sources     nombre de logements d'après chaque source
 * @param history     anciennes corrections, la dernière d'abord
 */
public record HousingGroupDetailDto(HousingGroupDto group, @JsonRawValue String geometry, List<NeighbourDto> territories,
									List<SourceValueDto> sources, List<HousingHypothesisDto> hypotheses, List<HousingCorrectionDto> history) {

	public record NeighbourDto(UUID id, String name, String city, boolean business, int coveragePercent, long distanceMeters,
							   @JsonRawValue String geometry) {
	}

	/**
	 * @param housingCount null si la source ne le donne pas
	 * @param reading      répartition selon cette source, null pour la BDNB qui n'en donne pas
	 */
	public record SourceValueDto(String name, String vintage, Instant loadedAt, Integer housingCount, HousingReadingDto reading) {
	}
}
