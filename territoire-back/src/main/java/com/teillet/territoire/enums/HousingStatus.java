package com.teillet.territoire.enums;

/** Ce que vaut le nombre de logements d'un territoire. */
public enum HousingStatus {
	/** Tous les bâtiments sont comptés ; zéro est alors un vrai zéro. */
	COMPLETE,
	/** Des logements manquent peut-être : bâtiment qui déborde du territoire ou nombre inconnu. */
	PARTIAL,
	/** Au moins une résidence est à cheval sur plusieurs territoires : ses logements ne sont comptés dans aucun. */
	TO_DISTRIBUTE,
	/** Aucune donnée : territoire sans pâté, hors des communes chargées ou sans aucun nombre connu. */
	UNKNOWN,
	/** Zone d'activités, hors de l'estimation. */
	EXCLUDED
}
