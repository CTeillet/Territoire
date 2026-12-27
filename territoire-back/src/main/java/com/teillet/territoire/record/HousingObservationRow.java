package com.teillet.territoire.record;

/**
 * Nombre donné par l'IGN, l'Arcep ou Enedis.
 *
 * @param key          identifiant dans la source, unique par période
 * @param period       année, vide si la source n'en a qu'une version
 * @param banKey       clé d'adresse, null si la source n'en a pas
 * @param housingCount null si la source ne le donne pas
 */
public record HousingObservationRow(String key, String period, String inseeCode, String banKey, String label,
									Integer housingCount, String quality) {
}
