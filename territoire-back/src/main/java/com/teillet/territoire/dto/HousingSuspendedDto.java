package com.teillet.territoire.dto;

import java.util.List;

/**
 * Correction conservée mais sans effet : son bâtiment n'est plus dans la source.
 *
 * @param label      adresses du bâtiment au moment de la décision
 * @param candidates bâtiments actuels au même endroit ou à la même adresse, le plus ressemblant d'abord
 */
public record HousingSuspendedDto(String groupId, String label, HousingCorrectionDto correction, List<HousingGroupDto> candidates) {
}
