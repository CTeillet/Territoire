package com.teillet.territoire.dto;

import java.util.List;

/**
 * Ce qu'un import changerait, à lire avant de l'activer.
 *
 * @param current         import actif de la même source, null s'il n'y en a pas ou si c'est celui-ci
 * @param rejects         lignes mises de côté, par motif, les plus fréquents d'abord
 * @param lostCorrections corrections manuelles dont le bâtiment n'existe plus dans cet import (BDNB)
 * @param alerts          à vérifier avant d'activer
 */
public record HousingImportReviewDto(HousingImportDto item, HousingImportDto current, List<CommuneDto> communes, List<RejectDto> rejects,
									 List<String> lostCorrections, List<String> alerts) {
	/**
	 * Une commune dans cet import et dans l'import actif.
	 *
	 * @param code   null si la source ne le donne pas
	 * @param before null si elle n'y est pas
	 * @param after  null si elle n'y est plus
	 */
	public record CommuneDto(String code, String name, CountsDto before, CountsDto after) {
	}

	/**
	 * @param records bâtiments, ou lignes de l'année la plus récente
	 * @param housing somme des nombres connus
	 * @param unknown enregistrements au nombre inconnu
	 */
	public record CountsDto(int records, long housing, int unknown) {
	}

	public record RejectDto(String reason, int count) {
	}
}
