package com.teillet.territoire.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.Set;

/** @param communes codes INSEE à garder */
public record HousingLoadRequestDto(
		@NotBlank(message = "Le millésime est obligatoire")
		@Size(max = 64, message = "Le millésime ne peut pas dépasser 64 caractères") String vintage,
		@NotEmpty(message = "Choisissez au moins une commune")
		@Size(max = 100, message = "Pas plus de 100 communes à la fois") Set<String> communes) {
}
