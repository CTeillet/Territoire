package com.teillet.territoire.record;

/**
 * Construction d'un groupe de bâtiments.
 *
 * @param height        en mètres, null si inconnue
 * @param fictiveHeight la BDNB l'a inventée, faute de mesure
 * @param wkt           en Lambert-93
 */
public record HousingConstructionRow(String constructionId, String groupId, boolean fictiveGeometry, Double height, boolean fictiveHeight, String wkt) {
}
