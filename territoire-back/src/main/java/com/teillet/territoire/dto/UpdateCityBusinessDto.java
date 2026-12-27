package com.teillet.territoire.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UpdateCityBusinessDto {
	@NotNull(message = "Il faut indiquer si la ville est une zone d'activités")
	private Boolean business;
}
