package com.teillet.territoire.service;

import com.teillet.territoire.dto.HousingCorrectionRequestDto;
import com.teillet.territoire.record.HousingCorrection;

import java.util.UUID;

/** Corrections manuelles des logements d'un bâtiment, prioritaires sur le calcul et conservées d'un import à l'autre. */
public interface IHousingCorrectionService {
	/** Enregistre une correction à la place de celle en vigueur ; refusée si celle-ci n'est plus {@code expectedId}. */
	void save(String groupId, HousingCorrectionRequestDto request, String author);

	/** Revient au calcul automatique ; la correction reste dans l'historique. */
	HousingCorrection withdraw(UUID correctionId, String author);

	/** Reprend, sur un bâtiment actuel, la correction d'un bâtiment disparu de la source. */
	void move(UUID correctionId, String groupId, String author);
}
