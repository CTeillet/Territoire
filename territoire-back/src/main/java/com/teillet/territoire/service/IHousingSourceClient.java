package com.teillet.territoire.service;

import com.teillet.territoire.enums.HousingSourceType;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Optional;
import java.util.Set;
import java.util.function.LongConsumer;

/** Téléchargement des sources publiées par un service en ligne : IGN, Arcep et Enedis. */
public interface IHousingSourceClient {
	/**
	 * Écrit le fichier tel qu'un envoi manuel le donnerait. S'arrête si le fil d'exécution est interrompu.
	 *
	 * @param communes codes INSEE
	 * @param extent   emprise en Lambert-93 (xmin,ymin,xmax,ymax), pour l'IGN
	 * @param size     reçoit la taille attendue, en octets, dès qu'elle est connue ou estimée
	 * @return millésime de la source
	 */
	String download(HousingSourceType source, Set<String> communes, String extent, Path file, LongConsumer size) throws IOException, InterruptedException;

	/** Dernier millésime publié ; vide si la source n'en a pas (l'IGN change en continu). */
	Optional<String> latestVintage(HousingSourceType source, Set<String> communes) throws IOException, InterruptedException;
}
