package com.teillet.territoire.enums;

/** Étapes d'un fichier envoyé depuis l'interface ou téléchargé par TMS. Seul {@link #LOADED} libère la place pour un autre envoi. */
public enum HousingUploadStatus {
	/** En cours d'envoi, ou reçu en entier et prêt à être chargé. */
	RECEIVING,
	/** TMS télécharge le fichier lui-même, puis le charge. */
	DOWNLOADING,
	LOADING,
	LOADED,
	/** Téléchargement ou chargement en échec : rien n'est resté en base, il peut être relancé. */
	FAILED,
	/** Le serveur s'est arrêté pendant le téléchargement ou le chargement. */
	INTERRUPTED
}
