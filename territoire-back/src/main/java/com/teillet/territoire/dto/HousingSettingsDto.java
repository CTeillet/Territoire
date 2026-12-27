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
}
