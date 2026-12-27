package com.teillet.territoire.enums;

/** Postes du bilan des logements. Les six premiers se partagent chaque logement sans le compter deux fois. */
public enum HousingBalanceItem {
	/** Comptés dans un territoire. */
	ASSIGNED,
	/** À cheval sur plusieurs territoires, ou reste d'une répartition. */
	TO_DISTRIBUTE,
	/** Dans un seul territoire, sous le seuil de couverture. */
	OVERFLOW,
	/** Dans une zone d'activités seulement. */
	BUSINESS,
	/** Dans aucun territoire. */
	OUTSIDE,
	/** Volontairement exclus par une correction. */
	EXCLUDED,
	/** Tous les logements de référence : la somme des postes précédents. */
	ALL,
	/** Bâtiments corrigés à la main, déjà comptés dans les postes précédents. */
	CORRECTED,
	/** Bâtiments au nombre inconnu qui pourraient être habités. */
	UNKNOWN
}
