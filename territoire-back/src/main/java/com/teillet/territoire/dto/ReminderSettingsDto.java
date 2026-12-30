package com.teillet.territoire.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Réglages des relances des territoires en retard. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReminderSettingsDto {
	/** Nombre de jours après une relance restée sans suite avant de pouvoir en refaire une. */
	@NotNull(message = "Le délai avant une nouvelle relance est obligatoire")
	@Min(value = 1, message = "Le délai avant une nouvelle relance doit être d'au moins 1 jour")
	@Max(value = 90, message = "Le délai avant une nouvelle relance ne peut pas dépasser 90 jours")
	private Integer delayDays;
}
