package com.teillet.territoire.service;

import com.teillet.territoire.dto.HousingMapDto;
import com.teillet.territoire.dto.HousingMapPlaceDto;
import com.teillet.territoire.record.HousingTile;

import java.util.List;

/** Carte des bâtiments ; tout est introuvable si l'estimation est désactivée ou sans données. */
public interface IHousingMapService {
	HousingMapDto getMap();

	/**
	 * Tuile vectorielle (MVT) : couche « batiments » (groupes de la BDNB) et, au zoom le plus fort, couche
	 * « constructions » (constructions physiques de ces groupes, avec leur hauteur).
	 *
	 * @param version celle de {@link #getMap()}
	 */
	HousingTile getTile(int zoom, int x, int y, String version);

	/** État et emprise d'un bâtiment, où qu'il soit. */
	HousingMapPlaceDto getPlace(String buildingId);

	/** Adresses de bâtiments contenant ce texte, vingt au plus. */
	List<HousingMapPlaceDto> search(String text);
}
