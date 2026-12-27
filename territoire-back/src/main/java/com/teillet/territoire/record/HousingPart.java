package com.teillet.territoire.record;

import java.util.UUID;

/** Logements d'un bâtiment attribués à un territoire. */
public record HousingPart(UUID territoryId, String territoryName, int housingCount) {
}
