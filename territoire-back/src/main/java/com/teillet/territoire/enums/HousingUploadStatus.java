package com.teillet.territoire.enums;

/** Étapes d'un fichier envoyé depuis l'interface. Seul {@link #LOADED} libère la place pour un autre envoi. */
public enum HousingUploadStatus {
	/** En cours d'envoi, ou reçu en entier et prêt à être chargé. */
	RECEIVING,
	LOADING,
	LOADED,
	/** Chargement refusé : rien n'est resté en base, il peut être relancé. */
	FAILED,
	/** Le serveur s'est arrêté pendant le chargement. */
	INTERRUPTED
}
