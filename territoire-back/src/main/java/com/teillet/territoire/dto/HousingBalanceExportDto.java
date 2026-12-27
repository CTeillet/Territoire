package com.teillet.territoire.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Bilan affiché, à écrire dans un classeur. Le mode, la référence et l'objectif se choisissent à l'écran : le classement
 * vient de lui, pour que le classeur donne les mêmes catégories. Les logements viennent du serveur.
 *
 * @param computedAt   calcul affiché, pour ne pas mêler deux estimations
 * @param commune      vide pour toutes
 * @param target       objectif de la simulation, null sans objectif
 * @param largePercent part de l'objectif encore équilibrée au plus ; smallPercent au moins
 * @param wholeCommune simulation sur toute la commune, et pas seulement les territoires actuels
 * @param territories  ceux qui sont affichés, dans l'ordre des catégories
 */
public record HousingBalanceExportDto(
		@NotNull(message = "La date du calcul est obligatoire") Instant computedAt,
		@NotNull(message = "La commune est obligatoire") @Size(max = 255, message = "La commune est trop longue") String commune,
		@Min(value = 1, message = "L'objectif doit être d'au moins 1 logement")
		@Max(value = 10000, message = "L'objectif ne peut pas dépasser 10 000 logements") Integer target,
		@Min(value = 1, message = "Les seuils vont de 1 à 1000 %") @Max(value = 1000, message = "Les seuils vont de 1 à 1000 %") int smallPercent,
		@Min(value = 1, message = "Les seuils vont de 1 à 1000 %") @Max(value = 1000, message = "Les seuils vont de 1 à 1000 %") int largePercent,
		boolean wholeCommune,
		@NotNull(message = "Les filtres sont obligatoires") @Size(max = 20, message = "Trop de filtres") @Valid List<@NotNull FilterDto> filters,
		@NotNull(message = "Les statistiques sont obligatoires") @Size(max = 20, message = "Trop de statistiques") @Valid List<@NotNull FigureDto> statistics,
		@NotNull(message = "Les territoires sont obligatoires") @Size(max = 10000, message = "Trop de territoires") @Valid List<@NotNull RankingDto> territories) {

	public record FilterDto(@NotNull(message = "Un filtre est incomplet") @Size(max = 255, message = "Un filtre est trop long") String label,
							@NotNull(message = "Un filtre est incomplet") @Size(max = 255, message = "Un filtre est trop long") String value) {
	}

	public record FigureDto(@NotNull(message = "Une statistique est incomplète") @Size(max = 255, message = "Une statistique est trop longue") String label,
							double value) {
	}

	/**
	 * @param ranking   catégorie, ou pourquoi il n'est pas classé
	 * @param included  pris dans les statistiques
	 * @param reference logements auxquels il est comparé, null s'il n'est pas classé
	 */
	public record RankingDto(@NotNull(message = "Un territoire est incomplet") UUID id,
							 @NotNull(message = "Un territoire est incomplet") @Size(max = 255, message = "Une catégorie est trop longue") String ranking,
							 boolean included, Double reference) {
	}
}
