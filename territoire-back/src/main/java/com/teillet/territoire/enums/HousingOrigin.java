package com.teillet.territoire.enums;

/** D'où vient une répartition : saisie, ou proposition d'une source acceptée telle quelle. */
public enum HousingOrigin {
	MANUAL,
	/** Bâtiment presque entièrement dans un territoire, qui déborde à peine chez un voisin. */
	OUTLINE,
	/** Logements de chaque construction (BD TOPO). */
	IGN,
	/** Locaux de chaque adresse. */
	ARCEP,
	/** Compteurs de chaque adresse : un indice, jamais une proposition. */
	ENEDIS
}
