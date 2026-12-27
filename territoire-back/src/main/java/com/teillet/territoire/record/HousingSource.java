package com.teillet.territoire.record;

import java.time.Instant;
import java.util.UUID;

/** Import actif : la provenance d'une estimation. */
public record HousingSource(UUID importId, String source, String vintage, String licence, String perimeter, Instant loadedAt) {
}
