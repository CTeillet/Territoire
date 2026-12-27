package com.teillet.territoire.record;

/** Lien entre un groupe de bâtiments et une adresse, avec l'origine et la fiabilité brutes de la source. */
public record HousingGroupAddressRow(String groupId, String banKey, String origin, String reliability) {
}
