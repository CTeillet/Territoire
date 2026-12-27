package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.enums.HousingStatus;
import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingTerritory;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class HousingEstimatorTest {
	private static final HousingTerritory A = territory("A", false);
	private static final HousingTerritory B = territory("B", false);
	private static final HousingTerritory SHOPS = territory("MC01", true);
	private static final Map<UUID, HousingTerritory> TERRITORIES = Map.of(A.id(), A, B.id(), B, SHOPS.id(), SHOPS);

	private static HousingTerritory territory(String name, boolean business) {
		return new HousingTerritory(UUID.randomUUID(), name, "Ville", business, "");
	}

	/** Bâtiment de 100 m² : la surface commune est aussi le pourcentage. */
	private static HousingBuildings buildings(String id, Integer housing) {
		return new HousingBuildings(id, housing, housing != null, housing == null ? null : "Résidentiel collectif", false, 100);
	}

	private static HousingContact in(HousingTerritory territory, HousingBuildings buildings, double percent) {
		return new HousingContact(buildings, territory.id(), percent, 0);
	}

	private static HousingPlacement placement(int threshold, HousingContact... contacts) {
		HousingGroupPlacement group = HousingEstimator.place(List.of(contacts), TERRITORIES, threshold).get(contacts[0].buildings().id());
		return group == null ? null : group.placement();
	}

	private static TerritoryHousingDto total(HousingTerritory territory, HousingContact... contacts) {
		return HousingEstimator.totals(List.of(territory), HousingEstimator.place(List.of(contacts), TERRITORIES, 95).values()).getFirst();
	}

	@Test
	void thresholdDecidesInsideASingleTerritory() {
		HousingBuildings buildings = buildings("g", 10);
		assertEquals(HousingPlacement.ASSIGNED, placement(95, in(A, buildings, 95)));
		assertEquals(HousingPlacement.OVERFLOW, placement(95, in(A, buildings, 94.9)));
		assertEquals(HousingPlacement.ASSIGNED, placement(90, in(A, buildings, 94.9)));
		// Arrondi des intersections : un bâtiment entièrement dedans atteint bien 100 %
		assertEquals(HousingPlacement.ASSIGNED, placement(100, in(A, buildings, 99.99999)));
	}

	@Test
	void contactWithoutSharedAreaIsNotAnOverlap() {
		HousingBuildings buildings = buildings("g", 10);
		assertEquals(HousingPlacement.ASSIGNED, placement(95, in(A, buildings, 100), in(B, buildings, 0)));
		assertEquals(HousingPlacement.SHARED, placement(95, in(A, buildings, 98), in(B, buildings, 2)));
	}

	@Test
	void businessTerritoriesNeverClaimABuilding() {
		HousingBuildings buildings = buildings("g", 10);
		assertEquals(HousingPlacement.BUSINESS, placement(95, in(SHOPS, buildings, 100)));
		assertEquals(HousingPlacement.ASSIGNED, placement(95, in(A, buildings, 97), in(SHOPS, buildings, 3)));
		assertEquals(HousingPlacement.NEARBY, placement(95, new HousingContact(buildings, A.id(), 0, 12)));
		assertNull(placement(95, new HousingContact(buildings, SHOPS.id(), 0, 12)), "loin de tout territoire habité");
	}

	@Test
	void zeroUnknownAndExcludedAreDistinct() {
		TerritoryHousingDto zero = total(A, in(A, buildings("z", 0), 100));
		assertEquals(HousingStatus.COMPLETE, zero.status());
		assertEquals(0, zero.housingCount());
		assertEquals(1, zero.zeroBuildings());

		TerritoryHousingDto unknown = total(A, in(A, buildings("u", null), 100));
		assertEquals(HousingStatus.UNKNOWN, unknown.status());
		assertNull(unknown.housingCount());
		assertNull(unknown.reliability());
		assertEquals(HousingStatus.UNKNOWN, total(A).status());

		TerritoryHousingDto shops = total(SHOPS, in(SHOPS, buildings("g", 5), 100));
		assertEquals(HousingStatus.EXCLUDED, shops.status());
		assertNull(shops.housingCount());
	}

	@Test
	void sharedBuildingIsCountedNowhere() {
		HousingBuildings shared = buildings("s", 610);
		for (HousingTerritory territory : List.of(A, B)) {
			TerritoryHousingDto total = total(territory, in(A, shared, 60), in(B, shared, 40), in(A, buildings("a", 8), 100));
			assertEquals(HousingStatus.TO_DISTRIBUTE, total.status());
			assertEquals(HousingReliability.LOW, total.reliability());
			assertEquals(territory == A ? 8 : 0, total.housingCount());
			assertEquals(610, total.sharedHousing());
		}
	}

	@Test
	void overflowMakesAnEstimatePartial() {
		TerritoryHousingDto small = total(A, in(A, buildings("a", 100), 100), in(A, buildings("o", 2), 50));
		assertEquals(HousingStatus.PARTIAL, small.status());
		assertEquals(HousingReliability.MEDIUM, small.reliability());
		assertEquals(100, small.housingCount());
		assertEquals(2, small.overflowHousing());

		assertEquals(HousingReliability.LOW, total(A, in(A, buildings("a", 10), 100), in(A, buildings("o", 20), 50)).reliability());
	}

	@Test
	void smallUnknownBuildingsDoNotMakeAnEstimatePartial() {
		HousingContact known = in(A, buildings("a", 10), 100);
		HousingContact shed = in(A, new HousingBuildings("shed", null, false, null, false, 20), 20);
		HousingContact church = in(A, new HousingBuildings("church", null, false, "Tertiaire", false, 400), 400);
		TerritoryHousingDto complete = total(A, known, shed, church);
		assertEquals(HousingStatus.COMPLETE, complete.status());
		assertEquals(HousingReliability.HIGH, complete.reliability());
		assertEquals(2, complete.unknownBuildings());

		TerritoryHousingDto partial = total(A, known, in(A, buildings("u", null), 100));
		assertEquals(HousingStatus.PARTIAL, partial.status());
		assertEquals(1, partial.unknownToCheck());
	}

	@Test
	void approximatePositionLowersReliability() {
		HousingBuildings fictive = new HousingBuildings("f", 10, true, null, true, 100);
		assertEquals(HousingReliability.MEDIUM, total(A, in(A, fictive, 100)).reliability());
	}
}
