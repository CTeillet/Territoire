package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingSourceType;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Import chargé.
 *
 * @param records  bâtiments pour la BDNB, lignes pour les autres sources
 * @param active   il fait partie de la version utilisée
 * @param previous il fait partie de la version qu'un retour en arrière réactiverait
 */
public record HousingImportDto(UUID id, HousingSourceType source, String name, String vintage, List<String> communes, String fileName,
							   Instant loadedAt, int records, int rejects, boolean active, boolean previous) {
}
