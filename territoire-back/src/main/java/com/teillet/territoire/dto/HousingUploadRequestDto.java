package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingSourceType;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** Fichier que l'interface s'apprête à envoyer ; {@code fileSize} en octets. */
public record HousingUploadRequestDto(
		@NotNull(message = "La source est obligatoire") HousingSourceType source,
		@NotBlank(message = "Le nom du fichier est obligatoire") String fileName,
		@Min(value = 1, message = "Le fichier est vide") long fileSize) {
}
