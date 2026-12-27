package com.teillet.territoire.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.teillet.territoire.enums.HousingSourceType;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Tout ce qui permet de décider pour un bâtiment.
 *
 * @param geometry    emprise en GeoJSON
 * @param shapes      emprise en GeoJSON de chaque construction, par identifiant ; elles sont détaillées dans breakdown
 * @param territories territoires touchés ou proches, avec leur forme
 * @param sources     nombre de logements d'après chaque source, chargée ou non
 * @param history     anciennes corrections, la dernière d'abord
 */
public record HousingGroupDetailDto(HousingGroupDto group, @JsonRawValue String geometry, @JsonRawValue String shapes, List<NeighbourDto> territories,
									List<SourceValueDto> sources, List<HousingHypothesisDto> hypotheses, HousingBreakdownDto breakdown,
									List<HousingCorrectionDto> history) {

	public record NeighbourDto(UUID id, String name, String city, boolean business, int coveragePercent, long distanceMeters,
							   @JsonRawValue String geometry) {
	}

	/**
	 * @param vintage      null si la source n'est pas chargée
	 * @param housingCount null si la source ne le donne pas
	 * @param reading      répartition selon cette source, null pour la BDNB qui n'en donne pas
	 */
	public record SourceValueDto(HousingSourceType source, String name, String vintage, Instant loadedAt, Integer housingCount, HousingReadingDto reading) {
	}
}
