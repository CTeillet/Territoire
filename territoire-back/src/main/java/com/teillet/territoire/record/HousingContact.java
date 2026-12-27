package com.teillet.territoire.record;

import java.util.UUID;

/**
 * Groupe de bâtiments dans un territoire ou proche de lui.
 *
 * @param sharedArea surface commune, en m²
 * @param distance   en mètres, 0 s'ils se touchent
 */
public record HousingContact(HousingBuildings buildings, UUID territoryId, double sharedArea, double distance) {
	/** Bruit de calcul des intersections : en dessous, il n'y a qu'un contact, pas de surface commune. */
	private static final double MIN_SHARED_AREA = 0.01;

	public boolean overlaps() {
		return sharedArea > MIN_SHARED_AREA;
	}

	public double coverage() {
		return buildings.area() > 0 ? Math.min(1, sharedArea / buildings.area()) : 0;
	}
}
