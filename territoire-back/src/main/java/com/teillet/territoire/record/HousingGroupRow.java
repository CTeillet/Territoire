package com.teillet.territoire.record;

/**
 * Groupe de bâtiments de la BDNB.
 *
 * @param housingCount  logements d'après les fichiers fonciers ; null = inconnu, à ne jamais lire comme zéro
 * @param hasLandRecord fiche foncière présente (elle peut l'être sans nombre de logements)
 * @param wkt           emprise en Lambert-93
 */
public record HousingGroupRow(String groupId, String inseeCode, Integer housingCount, boolean hasLandRecord,
                              String landUsage, String mainUsage, boolean fictiveGeometry, boolean validGeometry,
                              String wkt) {
}
