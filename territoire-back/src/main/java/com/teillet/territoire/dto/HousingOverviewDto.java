package com.teillet.territoire.dto;

import java.time.Instant;
import java.util.List;

/**
 * Estimation des logements, avec sa provenance et sa date de calcul.
 *
 * @param enabled false si l'estimation est désactivée dans les paramètres
 * @param source  null si aucune donnée n'est active ; il n'y a alors aucun territoire
 */
public record HousingOverviewDto(boolean enabled, HousingSourceDto source, Instant computedAt, Integer coveragePercent,
								 Integer nearbyMeters, List<TerritoryHousingDto> territories) {
}
