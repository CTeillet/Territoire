package com.teillet.territoire.enums;

/** État d'un bâtiment sur la carte ; un seul par bâtiment, le plus utile à qui doit décider. */
public enum HousingMapCategory {
	/** Compté dans un seul territoire. */
	COUNTED,
	/** Décidé à la main, sans rien qui reste à répartir. */
	CORRECTED,
	/** À répartir, avec une proposition à valider. */
	PROPOSAL,
	/** À répartir ou à vérifier, sans proposition ni contradiction. */
	TO_DISTRIBUTE,
	/** À répartir, mais les sources se contredisent. */
	CONTRADICTION,
	/** Corrigé à la main, mais les données ont changé depuis. */
	REVIEW,
	/** Nombre de logements inconnu, à distinguer de zéro. */
	UNKNOWN,
	/** Zéro logement. */
	NONE,
	/** Hors de tout territoire, ou dans une zone d'activités. */
	OUTSIDE;

	/** Une décision est attendue. */
	public boolean isPending() {
		return this == PROPOSAL || this == TO_DISTRIBUTE || this == CONTRADICTION || this == REVIEW;
	}
}
