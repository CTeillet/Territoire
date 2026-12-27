package com.teillet.territoire.dto;

import java.util.List;

/** Détail d'un bâtiment, construction par construction et adresse par adresse. */
public record HousingBreakdownDto(List<ConstructionDto> constructions, List<AddressDto> addresses) {

	/**
	 * @param addresses    adresses qu'elle dessert
	 * @param housingCount logements d'après l'IGN, null s'il ne le donne pas
	 * @param place        territoire ou « Hors territoire », null si elle ne peut pas être située
	 * @param height       en mètres, null si inconnue ; mise par défaut par la BDNB si fictiveHeight
	 * @param notes        ce qui empêche d'être certain
	 */
	public record ConstructionDto(String id, List<String> addresses, Integer housingCount, String place, Double height, boolean fictiveHeight,
								  List<String> notes) {
	}

	/** @param history compteurs d'Enedis, de la dernière année à la première */
	public record AddressDto(String label, Integer arcep, Integer enedis, String place, List<String> notes, List<YearDto> history) {
	}

	public record YearDto(String year, int housingCount) {
	}
}
