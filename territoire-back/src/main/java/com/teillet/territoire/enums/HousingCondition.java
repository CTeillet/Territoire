package com.teillet.territoire.enums;

/** Ce qu'il faut pour qu'une répartition soit proposée ; si une condition manque, ce n'est qu'une hypothèse. */
public enum HousingCondition {
	/** La source donne exactement le nombre de logements du bâtiment. */
	TOTAL,
	/** Elle connaît chaque construction ou chaque adresse. */
	COMPLETE,
	/** Tout ce qu'elle compte est dans un seul territoire, au seuil. */
	LOCATED,
	/** Rien n'est partagé avec un autre bâtiment. */
	OWN,
	/** La source peut proposer seule : pas Enedis. */
	PROPOSABLE,
	/** Aucune autre source ne la contredit. */
	AGREEMENT
}
