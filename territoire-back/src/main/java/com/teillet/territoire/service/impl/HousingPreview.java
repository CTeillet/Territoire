package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingPreviewDto;
import com.teillet.territoire.dto.HousingPreviewDto.NeighbourChangeDto;
import com.teillet.territoire.dto.HousingPreviewDto.PreviewBuildingDto;
import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingPreviewState;
import com.teillet.territoire.enums.HousingReview;
import com.teillet.territoire.enums.HousingStatus;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingTerritory;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Dernier calcul rejoué avec une autre forme pour un territoire, sans base de données. Seuls les bâtiments en contact avec
 * lui, avant ou après, sont replacés, par les mêmes règles : enregistrer le pâté donne donc le même résultat.
 *
 * @param groups bâtiments replacés, comme dans HousingEstimates
 */
record HousingPreview(HousingEstimates estimates, UUID territoryId, Map<String, HousingGroupPlacement> groups) {
	/** Motifs de révision qui ne dépendent pas du tracé dessiné. */
	private static final Set<HousingReview> DETECTED = Set.of(HousingReview.SHAPE_CHANGED, HousingReview.SOURCE_CHANGED);

	/** @param contacts tous les contacts du territoire avec sa nouvelle forme */
	static HousingPreview of(HousingEstimates estimates, UUID territoryId, List<HousingContact> contacts) {
		Set<String> touched = Stream.concat(contacts.stream(), estimates.contacts().stream().filter(contact -> contact.territoryId().equals(territoryId)))
				.map(contact -> contact.buildings().id()).collect(Collectors.toSet());
		List<HousingContact> replayed = new ArrayList<>(contacts);
		estimates.contacts().stream().filter(contact -> !contact.territoryId().equals(territoryId))
				.filter(contact -> touched.contains(contact.buildings().id())).forEach(replayed::add);
		Map<String, HousingGroupPlacement> placed = HousingEstimator.place(replayed, estimates.territories(), estimates.coveragePercent());

		Map<String, HousingGroupPlacement> groups = new HashMap<>(estimates.groups());
		for (String id : touched) {
			HousingGroupPlacement before = estimates.groups().get(id);
			HousingGroupPlacement after = placed.get(id);
			if (before != null && before.correction() != null) {
				after = correct(before, after, estimates.territories());
			}
			if (after == null) {
				groups.remove(id);
			} else {
				groups.put(id, after);
			}
		}
		return new HousingPreview(estimates, territoryId, groups);
	}

	private static HousingGroupPlacement correct(HousingGroupPlacement before, HousingGroupPlacement placed, Map<UUID, HousingTerritory> territories) {
		HousingGroupPlacement automatic = placed != null ? placed
				: new HousingGroupPlacement(before.buildings().withHousing(before.sourceTotal()), HousingPlacement.FAR, List.of());
		return HousingCorrector.apply(automatic, before.correction().correction(), territories,
				before.correction().reviews().stream().filter(DETECTED::contains).collect(Collectors.toSet()));
	}

	/** Bâtiments dont la situation change dans le territoire. */
	Collection<String> changedIds() {
		Set<String> ids = new HashSet<>(groups.keySet());
		ids.addAll(estimates.groups().keySet());
		return ids.stream().filter(id -> state(estimates.groups().get(id)) != state(groups.get(id))).sorted().toList();
	}

	/** @return null si le bâtiment n'est pas dans le territoire */
	private HousingPreviewState state(HousingGroupPlacement group) {
		if (group == null || group.placement() == HousingPlacement.NEARBY || !HousingEstimator.concerned(group).contains(territoryId)) {
			return null;
		}
		if (group.placement() == HousingPlacement.EXCLUDED) {
			return HousingPreviewState.SET_ASIDE;
		}
		if (group.placement() == HousingPlacement.DISTRIBUTED) {
			if (group.part(territoryId) > 0) {
				return HousingPreviewState.COUNTED;
			}
			return group.hasRemainder() ? HousingPreviewState.TO_DISTRIBUTE : HousingPreviewState.SET_ASIDE;
		}
		if (group.buildings().housingCount() == null) {
			return HousingPreviewState.UNKNOWN;
		}
		if (group.buildings().housingCount() == 0) {
			return HousingPreviewState.ZERO;
		}
		return switch (group.placement()) {
			case SHARED -> HousingPreviewState.TO_DISTRIBUTE;
			case OVERFLOW -> HousingPreviewState.OVERFLOW;
			default -> HousingPreviewState.COUNTED;
		};
	}

	/** @param geometries emprise de chaque bâtiment changé, en GeoJSON */
	HousingPreviewDto toDto(Map<String, String> geometries) {
		Map<UUID, TerritoryHousingDto> before = estimates.totals().stream().collect(Collectors.toMap(TerritoryHousingDto::territoryId, Function.identity()));
		List<TerritoryHousingDto> totals = HousingEstimator.totals(estimates.territories().values(), groups.values());
		TerritoryHousingDto after = totals.stream().filter(total -> total.territoryId().equals(territoryId)).findFirst().orElseThrow();
		List<NeighbourChangeDto> neighbours = totals.stream().filter(total -> !total.territoryId().equals(territoryId))
				.filter(total -> !Objects.equals(total.housingCount(), before.get(total.territoryId()).housingCount()))
				.map(total -> new NeighbourChangeDto(total.territoryId(), name(total.territoryId()), before.get(total.territoryId()).housingCount(),
						total.housingCount()))
				.sorted((a, b) -> a.name().compareTo(b.name())).toList();
		String city = estimates.territories().get(territoryId).city();
		List<Integer> complete = estimates.totals().stream().filter(total -> total.status() == HousingStatus.COMPLETE)
				.filter(total -> !total.territoryId().equals(territoryId) && estimates.territories().get(total.territoryId()).city().equals(city))
				.map(TerritoryHousingDto::housingCount).sorted().toList();
		return new HousingPreviewDto(before.get(territoryId), after, city, median(complete), complete.size(), neighbours,
				changedIds().stream().map(id -> toBuilding(id, geometries.get(id))).toList());
	}

	private PreviewBuildingDto toBuilding(String id, String geometry) {
		HousingGroupPlacement before = estimates.groups().get(id);
		HousingGroupPlacement after = groups.get(id);
		HousingPreviewState state = state(after);
		List<String> sharedWith = state != HousingPreviewState.TO_DISTRIBUTE ? List.of()
				: HousingEstimator.concerned(after).stream().filter(other -> !other.equals(territoryId))
						.filter(other -> HousingCorrector.accepts(estimates.territories().get(other))).map(this::name).toList();
		return new PreviewBuildingDto(id, (after != null ? after : before).buildings().housingCount(), state(before), state, sharedWith, geometry);
	}

	private String name(UUID id) {
		return estimates.territories().get(id).name();
	}

	/** Arrondie à l'entier quand elle tombe entre deux valeurs. */
	static Integer median(List<Integer> sorted) {
		if (sorted.isEmpty()) {
			return null;
		}
		int middle = sorted.size() / 2;
		return sorted.size() % 2 == 1 ? sorted.get(middle) : Math.round((sorted.get(middle - 1) + sorted.get(middle)) / 2f);
	}
}
