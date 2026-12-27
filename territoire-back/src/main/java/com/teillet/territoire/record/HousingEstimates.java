package com.teillet.territoire.record;

import com.teillet.territoire.dto.TerritoryHousingDto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Résultat d'un calcul sur tous les territoires.
 *
 * @param contacts  croisements dont viennent les bâtiments, pour rejouer le calcul avec un pâté de plus ou de moins
 * @param suspended corrections en vigueur dont le bâtiment n'est plus dans la source
 */
public record HousingEstimates(HousingSource source, Instant computedAt, int coveragePercent, int nearbyMeters,
							   Map<UUID, HousingTerritory> territories, List<TerritoryHousingDto> totals,
							   List<HousingContact> contacts, Map<String, HousingGroupPlacement> groups, List<HousingCorrection> suspended) {
}
