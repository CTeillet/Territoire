package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.enums.HousingStatus;

import java.util.UUID;

/**
 * Logements d'un territoire.
 *
 * @param housingCount      logements comptés avec certitude ; null si inconnu ou hors de l'estimation
 * @param reliability       null si le nombre est inconnu ou hors de l'estimation
 * @param sharedBuildings   résidences à répartir entre plusieurs territoires
 * @param sharedHousing     total de ces résidences, ou ce qu'il en reste à attribuer ; une partie seulement est dans ce territoire
 * @param overflowBuildings bâtiments sous le seuil de couverture, à vérifier
 * @param correctedHousing  logements comptés ici grâce à une correction manuelle
 * @param unknownBuildings  bâtiments sans nombre de logements, petites annexes comprises
 * @param unknownToCheck    ceux d'entre eux qui pourraient être habités (cf. HousingEstimator)
 */
public record TerritoryHousingDto(UUID territoryId, HousingStatus status, HousingReliability reliability, Integer housingCount,
								  int sharedBuildings, int sharedHousing, int overflowBuildings, int overflowHousing,
								  int unknownBuildings, int unknownToCheck, int zeroBuildings, int correctedHousing) {
}
