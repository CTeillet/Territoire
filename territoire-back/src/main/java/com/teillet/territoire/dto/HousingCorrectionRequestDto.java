package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Correction à enregistrer.
 *
 * @param expectedId correction en vigueur vue par l'utilisateur, null s'il n'y en avait pas : évite d'écraser celle d'un autre
 * @param total      null pour garder celui de la source
 * @param origin     proposition acceptée, null pour une saisie
 */
public record HousingCorrectionRequestDto(
		UUID expectedId,
		@NotNull(message = "Le type de correction est obligatoire") HousingCorrectionKind kind,
		@Min(value = 0, message = "Le nombre de logements ne peut pas être négatif")
		@Max(value = 10000, message = "Le nombre de logements ne peut pas dépasser 10 000") Integer total,
		@Min(value = 0, message = "Le nombre de logements hors territoire ne peut pas être négatif")
		@Max(value = 10000, message = "Le nombre de logements hors territoire ne peut pas dépasser 10 000") int outside,
		@Valid List<@NotNull PartDto> parts,
		@NotBlank(message = "Le motif est obligatoire")
		@Size(max = 500, message = "Le motif ne peut pas dépasser 500 caractères") String reason,
		HousingOrigin origin) {

	public HousingCorrectionRequestDto {
		parts = parts == null ? List.of() : parts;
	}

	public record PartDto(
			@NotNull(message = "Le territoire est obligatoire") UUID territoryId,
			@Min(value = 1, message = "Une part compte au moins un logement")
			@Max(value = 10000, message = "Une part ne peut pas dépasser 10 000 logements") int housingCount) {
	}
}
