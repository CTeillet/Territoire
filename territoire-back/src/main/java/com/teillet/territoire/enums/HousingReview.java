package com.teillet.territoire.enums;

/** Ce qui a changé depuis une correction : elle reste appliquée, mais il faut la revoir. */
public enum HousingReview {
	TOTAL_CHANGED, SHAPE_CHANGED, TERRITORIES_CHANGED,
	/** Un territoire de la répartition n'est plus en service : ses logements reviennent dans le reste. */
	TERRITORY_GONE,
	/** La source de la répartition acceptée en donne maintenant une autre. */
	SOURCE_CHANGED
}
