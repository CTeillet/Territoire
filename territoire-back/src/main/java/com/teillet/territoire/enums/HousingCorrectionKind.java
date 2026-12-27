package com.teillet.territoire.enums;

/** Ce que décide une correction manuelle. */
public enum HousingCorrectionKind {
	/** Le nombre de logements ; le bâtiment reste placé automatiquement. */
	TOTAL,
	/** Les logements de chaque territoire, éventuellement avec un reste à attribuer. */
	DISTRIBUTION,
	/** Le bâtiment ne compte pas, volontairement. */
	EXCLUSION
}
