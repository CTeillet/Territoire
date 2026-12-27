package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingBalanceItem;
import com.teillet.territoire.enums.TerritoryType;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Bilan des logements. Les totaux des communes comptent chaque bâtiment une fois ; ils ne se déduisent pas des
 * territoires, où un bâtiment partagé est répété.
 *
 * @param settings    seuils des catégories et objectif en vigueur
 * @param territories sans les zones d'activités
 */
public record HousingBalanceDto(HousingSourceDto source, Instant computedAt, HousingSettingsDto settings,
								List<CommuneBalanceDto> communes, List<TerritoryBalanceDto> territories) {

	/**
	 * Un logement compte dans la commune de son bâtiment, même si son territoire est rattaché à une autre ville.
	 *
	 * @param name          ville de l'application, ou « Commune 91326 » si aucun de ses territoires n'y est
	 * @param sourceHousing logements de la source, avant toute correction
	 * @param unknownInside bâtiments au nombre inconnu (poste UNKNOWN) qui touchent un territoire
	 */
	public record CommuneBalanceDto(String name, String inseeCode, int sourceHousing, int unknownInside,
									Map<HousingBalanceItem, TallyDto> items) {
	}

	public record TallyDto(int buildings, int housing) {
	}

	/** @param type null s'il n'est pas renseigné */
	public record TerritoryBalanceDto(UUID id, String name, String city, TerritoryType type, TerritoryHousingDto housing) {
	}
}
