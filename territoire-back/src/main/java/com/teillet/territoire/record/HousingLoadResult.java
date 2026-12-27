package com.teillet.territoire.record;

import java.util.UUID;

/**
 * Résultat d'un chargement, écrit par la commande « logements » pour l'API qui l'a lancée.
 *
 * @param error motif de l'échec ; null si l'import est en base
 */
public record HousingLoadResult(UUID importId, boolean alreadyLoaded, String error) {
	public static HousingLoadResult failed(String error) {
		return new HousingLoadResult(null, false, error);
	}
}
