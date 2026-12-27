package com.teillet.territoire.record;

/**
 * Groupe de bâtiments de la BDNB.
 *
 * @param housingCount null si inconnu, à distinguer de zéro
 * @param usage        usage principal, null si la source n'en donne pas
 * @param area         emprise au sol, en m²
 */
public record HousingBuildings(String id, Integer housingCount, boolean landRecord, String usage, boolean fictiveGeometry, double area) {
	public HousingBuildings withHousing(Integer count) {
		return new HousingBuildings(id, count, landRecord, usage, fictiveGeometry, area);
	}

	public boolean hasHousing() {
		return housingCount != null && housingCount > 0;
	}
}
