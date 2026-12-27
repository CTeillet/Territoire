package com.teillet.territoire.record;

/**
 * Lien d'une construction vers un objet IGN ou vers une adresse.
 *
 * @param shared l'objet IGN correspond aussi à un autre groupe de bâtiments
 */
public record HousingConstructionLinkRow(String constructionId, String key, boolean shared) {
}
