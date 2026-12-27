package com.teillet.territoire.record;

import com.teillet.territoire.enums.HousingSourceType;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Ce que les sources disent d'un bâtiment, construction par construction et adresse par adresse. */
public record HousingEvidence(List<Construction> constructions, List<Address> addresses) {
	public static final HousingEvidence NONE = new HousingEvidence(List.of(), List.of());

	/**
	 * @param height        en mètres, null si inconnue
	 * @param fictiveHeight hauteur mise par défaut par la BDNB, faute de mesure
	 * @param coverages     part de la construction (0 à 1) dans chaque territoire touché
	 */
	public record Construction(String id, boolean fictiveGeometry, Double height, boolean fictiveHeight, Map<UUID, Double> coverages, List<IgnObject> ignObjects) {
	}

	/**
	 * @param shared       correspond aussi à un autre bâtiment
	 * @param housingCount null si l'IGN ne le donne pas
	 */
	public record IgnObject(String cleabs, boolean shared, Integer housingCount, String quality) {
	}

	/**
	 * @param shared          dessert aussi un autre bâtiment, habité ou de nombre inconnu
	 * @param constructionIds constructions du bâtiment qu'elle dessert
	 * @param territoryIds    territoires où tombe son point
	 * @param counts          nombre donné par l'Arcep et par Enedis ; absent si l'adresse n'y est pas
	 */
	public record Address(String key, String label, boolean shared, Set<String> constructionIds, Set<UUID> territoryIds,
						  Map<HousingSourceType, Integer> counts) {
	}
}
