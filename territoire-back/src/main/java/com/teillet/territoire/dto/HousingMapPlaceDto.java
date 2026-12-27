package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingMapCategory;
import com.teillet.territoire.enums.HousingReliability;

import java.util.List;

/**
 * Bâtiment à situer sur la carte.
 *
 * @param label       adresse trouvée par la recherche, null si le bâtiment est demandé par son identifiant
 * @param reliability null s'il n'y a pas d'estimation
 * @param bounds      emprise du bâtiment : ouest, sud, est, nord
 */
public record HousingMapPlaceDto(String buildingId, String label, HousingMapCategory category, HousingReliability reliability,
								 List<Double> bounds) {
}
