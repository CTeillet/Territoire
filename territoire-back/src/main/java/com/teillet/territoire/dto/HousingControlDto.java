package com.teillet.territoire.dto;

import java.util.List;

/**
 * Bâtiments à contrôler, les plus grands d'abord.
 *
 * @param business bâtiments avec logements dans une zone d'activités
 */
public record HousingControlDto(HousingOverviewDto overview, List<HousingGroupDto> shared, List<HousingGroupDto> overflow,
								List<HousingGroupDto> nearby, List<HousingGroupDto> business) {
}
