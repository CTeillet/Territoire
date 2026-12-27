package com.teillet.territoire.service;

import com.teillet.territoire.dto.HousingBalanceDto;
import com.teillet.territoire.dto.HousingBalanceExportDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.enums.HousingBalanceItem;

/** Bilan global et par commune de l'estimation des logements ; introuvable si elle est désactivée ou sans données. */
public interface IHousingBalanceService {
	HousingBalanceDto getBalance();

	/**
	 * Bâtiments d'un poste, ceux qui y ont le plus de logements d'abord.
	 *
	 * @param commune nom de la commune dans le bilan, vide pour toutes
	 * @param search  texte cherché dans les adresses, vide pour tous
	 */
	HousingFarPageDto getBuildings(HousingBalanceItem item, String commune, String search, int page);

	/** Classeur Excel du bilan affiché, avec les bâtiments à traiter ; refusé si l'estimation a changé depuis. */
	byte[] export(HousingBalanceExportDto request);
}
