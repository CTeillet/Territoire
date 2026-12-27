package com.teillet.territoire.record;

import com.teillet.territoire.enums.HousingPlacement;

import java.util.List;
import java.util.UUID;

/**
 * @param buildings  avec le nombre de logements retenu : celui de la correction s'il y en a une
 * @param contacts   territoires concernés, le plus couvrant puis le plus proche d'abord ; zones d'activités comprises
 * @param correction null sans correction manuelle
 */
public record HousingGroupPlacement(HousingBuildings buildings, HousingPlacement placement, List<HousingContact> contacts,
									HousingAppliedCorrection correction) {
	public HousingGroupPlacement(HousingBuildings buildings, HousingPlacement placement, List<HousingContact> contacts) {
		this(buildings, placement, contacts, null);
	}

	/** Nombre donné par la source, même corrigé. */
	public Integer sourceTotal() {
		return correction == null ? buildings.housingCount() : correction.sourceTotal();
	}

	public int part(UUID territoryId) {
		return correction == null ? 0 : correction.parts().stream().filter(part -> part.territoryId().equals(territoryId))
				.mapToInt(HousingPart::housingCount).sum();
	}

	public boolean hasRemainder() {
		return correction != null && correction.remainder() > 0;
	}
}
