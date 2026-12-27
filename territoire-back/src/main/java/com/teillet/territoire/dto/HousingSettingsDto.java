package com.teillet.territoire.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Réglages de l'estimation des logements. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class HousingSettingsDto {
	@NotNull(message = "L'activation de l'estimation est obligatoire")
	private Boolean enabled;

	/** Part d'un bâtiment qui doit être dans le territoire pour qu'il y soit compté. */
	@NotNull(message = "Le seuil de couverture est obligatoire")
	@Min(value = 50, message = "Le seuil de couverture doit être d'au moins 50 %")
	@Max(value = 100, message = "Le seuil de couverture ne peut pas dépasser 100 %")
	private Integer coveragePercent;

	/** Distance jusqu'à laquelle un bâtiment hors territoire est signalé. */
	@NotNull(message = "La distance de détection est obligatoire")
	@Min(value = 0, message = "La distance de détection ne peut pas être négative")
	@Max(value = 500, message = "La distance de détection ne peut pas dépasser 500 m")
	private Integer nearbyMeters;

	/** En dessous de cette part de la référence (en %), un territoire est très petit. Null = valeur par défaut. */
	@Min(value = 1, message = "Les seuils des catégories vont de 1 à 1000 %")
	private Integer verySmallPercent;

	/** En dessous, il est petit. */
	private Integer smallPercent;

	/** Au-dessus, il est grand. */
	private Integer largePercent;

	/** Au-dessus, il est très grand. */
	@Max(value = 1000, message = "Les seuils des catégories vont de 1 à 1000 %")
	private Integer veryLargePercent;

	/** Logements voulus par territoire, null sans objectif. */
	@Min(value = 1, message = "L'objectif doit être d'au moins 1 logement")
	@Max(value = 10000, message = "L'objectif ne peut pas dépasser 10 000 logements")
	private Integer target;
}
