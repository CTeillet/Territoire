package com.teillet.territoire.enums;

/** Situation d'un groupe de bâtiments par rapport aux territoires (hors zones d'activités). */
public enum HousingPlacement {
	/** Dans un seul territoire, au moins au seuil de couverture : compté. */
	ASSIGNED,
	/** Dans un seul territoire, sous le seuil de couverture. */
	OVERFLOW,
	/** À cheval sur plusieurs territoires. */
	SHARED,
	/** Dans aucun territoire, mais à moins de la distance de détection de l'un d'eux. */
	NEARBY,
	/** Dans une zone d'activités seulement. */
	BUSINESS,
	/** Dans aucun territoire, au-delà de la distance de détection. */
	FAR,
	/** Réparti par une correction manuelle. */
	DISTRIBUTED,
	/** Volontairement exclu par une correction manuelle. */
	EXCLUDED
}
