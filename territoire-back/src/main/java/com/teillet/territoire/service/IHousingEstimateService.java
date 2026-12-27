package com.teillet.territoire.service;

import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingOverviewDto;

import java.util.List;
import java.util.UUID;

/** Estimation du nombre de logements par territoire, calculée à la demande depuis la version active des données. */
public interface IHousingEstimateService {
	HousingOverviewDto getOverview();

	/** La même chose pour un seul territoire ; liste vide si le territoire est archivé ou n'existe pas. */
	HousingOverviewDto getOverview(UUID territoryId);

	/** Bâtiments d'un territoire, ceux qui ont le plus de logements d'abord, les nombres inconnus à la fin. */
	List<HousingGroupDto> getBuildings(UUID territoryId);

	HousingControlDto getControl();

	/** Bâtiments avec logements au-delà de la distance de détection. */
	HousingFarPageDto getFar(String search, int page);
}
