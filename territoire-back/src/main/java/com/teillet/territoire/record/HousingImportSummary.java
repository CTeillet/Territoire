package com.teillet.territoire.record;

import java.time.Instant;
import java.util.UUID;

/** Import chargé en base ; {@code active} : il fait partie de la version utilisée par l'application. */
public record HousingImportSummary(UUID id, String source, String vintage, String perimeter, Instant loadedAt,
                                   int groups, long housingCount, int rejects, boolean active) {
}
