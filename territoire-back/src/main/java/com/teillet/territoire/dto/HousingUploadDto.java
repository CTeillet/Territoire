package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.enums.HousingUploadStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Envoi en cours, ou le dernier terminé.
 *
 * @param fileSize estimée pendant un téléchargement, null si inconnue ; null aussi après un téléchargement en échec
 * @param received octets reçus : l'envoi reprend là. Zéro si le fichier a disparu (nouvelle version de TMS)
 * @param importId import chargé, à relire puis à activer ; null avant
 */
public record HousingUploadDto(UUID id, HousingSourceType source, String fileName, Long fileSize, long received,
							   HousingUploadStatus status, String vintage, List<String> communes, UUID importId, String message,
							   String author, Instant createdAt, Instant updatedAt) {
}
