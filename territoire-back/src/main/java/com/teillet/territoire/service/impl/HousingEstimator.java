package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.enums.HousingStatus;
import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingTerritory;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Règles de l'estimation, sans base de données. Un bâtiment est compté en entier dans un seul territoire ou dans aucun :
 * jamais de partage au prorata des surfaces, qui ne disent rien du nombre de logements.
 */
final class HousingEstimator {
	/**
	 * Un bâtiment sans nombre de logements ni usage est presque toujours une annexe. Mesuré à Juvisy avec la BD TOPO : au
	 * moins 50 m², 28 sur 91 ont un logement ; en dessous, 14 sur 552. Les petits restent comptés parmi les inconnus, mais
	 * n'empêchent pas une estimation d'être complète.
	 */
	static final double UNKNOWN_MIN_AREA = 50;
	/** Part des logements à vérifier au-delà de laquelle une estimation partielle est peu fiable. */
	private static final double LOW_RELIABILITY_SHARE = 0.1;
	/** Marge d'arrondi : un bâtiment entièrement dans le territoire atteint bien 100 %. */
	private static final double ROUNDING = 1e-6;

	private HousingEstimator() {
	}

	static Map<String, HousingGroupPlacement> place(Collection<HousingContact> contacts, Map<UUID, HousingTerritory> territories,
													int coveragePercent) {
		Map<String, List<HousingContact>> byGroup = new LinkedHashMap<>();
		for (HousingContact contact : contacts) {
			byGroup.computeIfAbsent(contact.buildings().id(), id -> new ArrayList<>()).add(contact);
		}
		Map<String, HousingGroupPlacement> placements = new HashMap<>();
		byGroup.forEach((id, all) -> {
			HousingGroupPlacement placement = placeGroup(all, territories, coveragePercent / 100.0);
			if (placement != null) {
				placements.put(id, placement);
			}
		});
		return placements;
	}

	/** @return null si le bâtiment est seulement proche d'une zone d'activités : il est loin de tout territoire */
	private static HousingGroupPlacement placeGroup(List<HousingContact> contacts, Map<UUID, HousingTerritory> territories,
													double threshold) {
		List<HousingContact> inside = contacts.stream().filter(HousingContact::overlaps)
				.sorted(Comparator.comparingDouble(HousingContact::sharedArea).reversed()).toList();
		List<HousingContact> claims = inside.stream().filter(contact -> !territories.get(contact.territoryId()).business()).toList();
		HousingBuildings buildings = contacts.getFirst().buildings();
		if (claims.size() > 1) {
			return new HousingGroupPlacement(buildings, HousingPlacement.SHARED, inside);
		}
		if (claims.size() == 1) {
			boolean covered = claims.getFirst().coverage() >= threshold - ROUNDING;
			return new HousingGroupPlacement(buildings, covered ? HousingPlacement.ASSIGNED : HousingPlacement.OVERFLOW, inside);
		}
		if (!inside.isEmpty()) {
			return new HousingGroupPlacement(buildings, HousingPlacement.BUSINESS, inside);
		}
		List<HousingContact> nearby = contacts.stream().filter(contact -> !territories.get(contact.territoryId()).business())
				.sorted(Comparator.comparingDouble(HousingContact::distance)).toList();
		return nearby.isEmpty() ? null : new HousingGroupPlacement(buildings, HousingPlacement.NEARBY, nearby);
	}

	static List<TerritoryHousingDto> totals(Collection<HousingTerritory> territories, Collection<HousingGroupPlacement> groups) {
		Map<UUID, Tally> tallies = new HashMap<>();
		for (HousingGroupPlacement group : groups) {
			if (group.placement() == HousingPlacement.NEARBY) {
				continue;
			}
			for (UUID territoryId : concerned(group)) {
				tallies.computeIfAbsent(territoryId, id -> new Tally()).add(group, territoryId);
			}
		}
		return territories.stream()
				.map(territory -> territory.business() ? excluded(territory.id())
						: tallies.getOrDefault(territory.id(), new Tally()).toDto(territory.id()))
				.toList();
	}

	/** Territoires que le bâtiment touche ou qui en ont une part, un bâtiment seulement proche n'en concernant aucun. */
	static Set<UUID> concerned(HousingGroupPlacement group) {
		Set<UUID> ids = new LinkedHashSet<>();
		group.contacts().stream().filter(HousingContact::overlaps).forEach(contact -> ids.add(contact.territoryId()));
		if (group.correction() != null) {
			group.correction().parts().forEach(part -> ids.add(part.territoryId()));
		}
		return ids;
	}

	/** Nombre inconnu, mais le bâtiment pourrait être habité. */
	static boolean isUnknownToCheck(HousingBuildings buildings) {
		return buildings.housingCount() == null && buildings.usage() == null && buildings.area() >= UNKNOWN_MIN_AREA;
	}

	private static TerritoryHousingDto excluded(UUID territoryId) {
		return new TerritoryHousingDto(territoryId, HousingStatus.EXCLUDED, null, null, 0, 0, 0, 0, 0, 0, 0, 0);
	}

	private static final class Tally {
		private int housing;
		private int positive;
		private int zero;
		private int unknown;
		private int unknownToCheck;
		private int shared;
		private int sharedHousing;
		private int overflow;
		private int overflowHousing;
		private int corrected;
		/** Bâtiments répartis à la main, même si ce territoire n'en a rien. */
		private int distributed;
		private boolean fictive;

		void add(HousingGroupPlacement group, UUID territoryId) {
			HousingBuildings buildings = group.buildings();
			if (group.placement() == HousingPlacement.EXCLUDED) {
				return;
			}
			if (group.placement() == HousingPlacement.DISTRIBUTED) {
				distributed++;
				housing += group.part(territoryId);
				corrected += group.part(territoryId);
				if (group.hasRemainder()) {
					shared++;
					sharedHousing += group.correction().remainder();
				}
			} else if (buildings.housingCount() == null) {
				unknown++;
				if (isUnknownToCheck(buildings)) {
					unknownToCheck++;
				}
			} else if (buildings.housingCount() == 0) {
				zero++;
			} else if (group.placement() == HousingPlacement.SHARED) {
				shared++;
				sharedHousing += buildings.housingCount();
			} else if (group.placement() == HousingPlacement.OVERFLOW) {
				overflow++;
				overflowHousing += buildings.housingCount();
			} else {
				positive++;
				housing += buildings.housingCount();
				corrected += group.correction() != null ? buildings.housingCount() : 0;
				fictive |= buildings.fictiveGeometry();
			}
		}

		TerritoryHousingDto toDto(UUID territoryId) {
			HousingStatus status = status();
			boolean known = status != HousingStatus.UNKNOWN;
			return new TerritoryHousingDto(territoryId, status, reliability(status), known ? housing : null, shared, sharedHousing,
					overflow, overflowHousing, unknown, unknownToCheck, zero, corrected);
		}

		private HousingStatus status() {
			if (shared > 0) {
				return HousingStatus.TO_DISTRIBUTE;
			}
			if (positive + zero + overflow + distributed == 0) {
				return HousingStatus.UNKNOWN;
			}
			return overflow + unknownToCheck > 0 ? HousingStatus.PARTIAL : HousingStatus.COMPLETE;
		}

		private HousingReliability reliability(HousingStatus status) {
			return switch (status) {
				case COMPLETE -> fictive ? HousingReliability.MEDIUM : HousingReliability.HIGH;
				case PARTIAL -> overflowHousing > LOW_RELIABILITY_SHARE * (housing + overflowHousing)
						? HousingReliability.LOW : HousingReliability.MEDIUM;
				case TO_DISTRIBUTE -> HousingReliability.LOW;
				case UNKNOWN, EXCLUDED -> null;
			};
		}
	}
}
