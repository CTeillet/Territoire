package com.teillet.territoire.dto;

import java.util.List;
import java.util.UUID;

/**
 * Changement à évaluer sur un territoire : un pâté à ajouter ou un pâté à retirer, pas les deux.
 *
 * @param coordinates    pâté dessiné, au format de BlockDto
 * @param removedBlockId pâté existant
 */
public record HousingPreviewRequestDto(List<List<List<Double>>> coordinates, UUID removedBlockId) {
}
