package com.teillet.territoire.enums;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/** Sources de données sur les logements. Seule la BDNB est indispensable ; les autres aident à répartir un bâtiment. */
@Getter
@RequiredArgsConstructor
public enum HousingSourceType {
	BDNB("BDNB", 3, "Licence Ouverte 2.0 (Etalab) - BDNB, CSTB", "https://www.bdnb.io/download/"),
	IGN("IGN", 1, "Licence Ouverte 2.0 (Etalab) - BD TOPO, IGN", "https://data.geopf.fr/wfs/ows"),
	ARCEP("Arcep", 1, "Licence Ouverte 2.0 (Etalab) - Ma connexion internet, Arcep", "https://www.data.gouv.fr/datasets/ma-connexion-internet"),
	ENEDIS("Enedis", 1, "Licence Ouverte 2.0 (Etalab) - Consommation annuelle résidentielle par adresse, Enedis",
			"https://opendata.enedis.fr/datasets/consommation-annuelle-residentielle-par-adresse");

	private final String label;
	/** À augmenter quand le lecteur garde plus de données : le même fichier peut alors être rechargé. */
	private final int readerVersion;
	private final String licence;
	private final String url;
}
