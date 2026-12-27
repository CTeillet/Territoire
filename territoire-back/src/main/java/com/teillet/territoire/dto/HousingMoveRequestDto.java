package com.teillet.territoire.dto;

import jakarta.validation.constraints.NotBlank;

/** Bâtiment qui reprend une correction dont le sien a disparu de la source. */
public record HousingMoveRequestDto(@NotBlank(message = "Le bâtiment est obligatoire") String groupId) {
}
