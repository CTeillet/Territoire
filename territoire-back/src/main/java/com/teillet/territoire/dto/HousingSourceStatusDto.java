package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingSourceState;
import com.teillet.territoire.enums.HousingSourceType;

import java.time.Instant;

/**
 * État d'une source de données sur les logements. Tout est null sans import.
 *
 * @param perimeter codes INSEE des communes chargées
 * @param records   enregistrements gardés
 * @param rejects   lignes mises de côté
 * @param pending   millésime d'un import plus récent qui n'est pas activé, null s'il n'y en a pas
 */
public record HousingSourceStatusDto(HousingSourceType source, String name, HousingSourceState state, String vintage, Instant loadedAt,
									 String perimeter, Integer records, Integer rejects, String pending) {
}
