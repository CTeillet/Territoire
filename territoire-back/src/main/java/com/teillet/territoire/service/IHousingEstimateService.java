package com.teillet.territoire.service;

import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDetailDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.dto.HousingSourceStatusDto;
import com.teillet.territoire.dto.HousingPreviewDto;
import com.teillet.territoire.dto.HousingPreviewRequestDto;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingGroupPlacement;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Estimation du nombre de logements par territoire, calculée à la demande depuis la version active des données. */
public interface IHousingEstimateService {
	HousingOverviewDto getOverview();

	/** La même chose pour un seul territoire ; liste vide si le territoire est archivé ou n'existe pas. */
	HousingOverviewDto getOverview(UUID territoryId);

	/** Bâtiments d'un territoire, ceux qui ont le plus de logements d'abord, les nombres inconnus à la fin. */
	List<HousingGroupDto> getBuildings(UUID territoryId);

	/** Ces bâtiments, même loin de tout territoire, sans ceux qui ne sont pas dans la source. */
	List<HousingGroupDto> getGroups(Collection<String> ids);

	HousingControlDto getControl();

	/** Bâtiment avec ses sources, ses propositions, sa correction et son historique. */
	HousingGroupDetailDto getGroup(String groupId);

	/** Logements du territoire si ce changement était enregistré ; vide si l'estimation est désactivée ou sans données. */
	Optional<HousingPreviewDto> preview(UUID territoryId, HousingPreviewRequestDto request);

	/** Résultat du calcul ; introuvable si l'estimation est désactivée ou sans données. */
	HousingEstimates getEstimates();

	/** Situation d'un bâtiment, même loin de tout territoire ; introuvable s'il n'est pas dans la source. */
	HousingGroupPlacement getPlacement(String groupId);

	/** Les quatre sources, chargées ou non, même si l'estimation est désactivée. */
	List<HousingSourceStatusDto> getSources();

	/** Répartitions proposées ou possibles pour un bâtiment ; celles sans contradiction peuvent être acceptées telles quelles. */
	List<HousingHypothesisDto> getHypotheses(HousingGroupPlacement group);

	/** Bâtiments avec logements au-delà de la distance de détection. */
	HousingFarPageDto getFar(String search, int page);
}
