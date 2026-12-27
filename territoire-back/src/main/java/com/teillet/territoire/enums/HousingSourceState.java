package com.teillet.territoire.enums;

public enum HousingSourceState {
	ACTIVE,
	/** Active, mais chargée par une version de l'application qui en lisait moins : le même fichier est à recharger. */
	OUTDATED,
	/** Chargée, jamais activée ou plus active. */
	LOADED,
	MISSING
}
