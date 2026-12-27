package com.teillet.territoire.dto;

import java.util.List;

/**
 * Données de logements et envoi en cours (Paramètres > Données).
 *
 * @param upload      envoi en cours, sinon le dernier terminé ; null s'il n'y en a jamais eu
 * @param imports     du plus récent au plus ancien
 * @param canRollback une version précédente peut être réactivée
 */
public record HousingDataDto(HousingUploadDto upload, List<HousingImportDto> imports, boolean canRollback) {
}
