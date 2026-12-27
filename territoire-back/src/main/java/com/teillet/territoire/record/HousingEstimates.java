package com.teillet.territoire.record;

import com.teillet.territoire.dto.TerritoryHousingDto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Résultat d'un calcul sur tous les territoires. */
public record HousingEstimates(HousingSource source, Instant computedAt, int coveragePercent, int nearbyMeters,
							   Map<UUID, HousingTerritory> territories, List<TerritoryHousingDto> totals,
							   Map<String, HousingGroupPlacement> groups) {
}
