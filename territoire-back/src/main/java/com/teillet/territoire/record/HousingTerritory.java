package com.teillet.territoire.record;

import java.util.UUID;

/** @param blocks identifiants des pâtés : ils ne sont jamais modifiés, seulement créés ou supprimés, et disent donc si la forme a changé */
public record HousingTerritory(UUID id, String name, String city, boolean business, String blocks) {
}
