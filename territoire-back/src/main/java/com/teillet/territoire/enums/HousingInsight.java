package com.teillet.territoire.enums;

/** Ce que les sources apportent à un bâtiment à répartir ; plusieurs à la fois possibles. */
public enum HousingInsight {
	PROPOSAL,
	/** Répartition possible, mais il lui manque une condition. */
	HYPOTHESIS,
	/** Une hypothèse est contredite par une autre source. */
	CONTRADICTION,
	/** Des sources le connaissent, mais ne permettent de situer aucun logement. */
	UNLOCATED,
	/** Aucune source autre que la BDNB n'a de nombre pour lui. */
	NO_DATA
}
