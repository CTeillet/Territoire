package com.teillet.territoire.dto;

import java.util.List;

/**
 * Bâtiments à contrôler, les plus grands d'abord.
 *
 * @param business  bâtiments avec logements dans une zone d'activités
 * @param corrected bâtiments corrigés à la main
 * @param review    ceux d'entre eux qui ont changé depuis
 * @param suspended corrections dont le bâtiment a disparu de la source
 */
public record HousingControlDto(HousingOverviewDto overview, List<HousingGroupDto> shared, List<HousingGroupDto> overflow,
								List<HousingGroupDto> nearby, List<HousingGroupDto> business,
								List<HousingGroupDto> corrected, List<HousingGroupDto> review, List<HousingSuspendedDto> suspended) {
}
