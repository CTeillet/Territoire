package com.teillet.territoire.enums;

/** Ce que devient un bâtiment dans un territoire dont on dessine un pâté. */
public enum HousingPreviewState {
	/** Compté, en entier ou pour la part qu'une correction donne au territoire. */
	COUNTED,
	/** À répartir avec d'autres territoires. */
	TO_DISTRIBUTE,
	/** Sous le seuil de couverture : à vérifier, non compté. */
	OVERFLOW,
	UNKNOWN,
	/** Connu, sans aucun logement. */
	ZERO,
	/** Une correction ne lui donne rien ici : exclu, ou réparti ailleurs. */
	SET_ASIDE
}
