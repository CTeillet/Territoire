package com.teillet.territoire.dto;

/**
 * Commune que le fichier permet de charger.
 *
 * @param name      null si la source ne le donne pas
 * @param buildings bâtiments de la commune
 * @param selected  proposée : déjà chargée, ou du même nom qu'une ville de TMS
 */
public record HousingCommuneDto(String code, String name, int buildings, boolean selected) {
}
