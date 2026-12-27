package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingMapDto;
import com.teillet.territoire.dto.HousingMapDto.MapPendingDto;
import com.teillet.territoire.dto.HousingMapDto.MapTerritoryDto;
import com.teillet.territoire.dto.HousingMapPlaceDto;
import com.teillet.territoire.enums.HousingMapCategory;
import com.teillet.territoire.exception.NotFoundException;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingMapBuilding;
import com.teillet.territoire.record.HousingTerritory;
import com.teillet.territoire.record.HousingTile;
import com.teillet.territoire.repository.HousingMapRepository;
import com.teillet.territoire.service.IHousingEstimateService;
import com.teillet.territoire.service.IHousingMapService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * La carte suit le calcul de l'estimation : chaque calcul donne une version, et les tuiles d'une version ne changent
 * plus. Une tuile de la version gardée ici est servie sans revérifier que l'estimation est à jour : la carte la
 * redemande en s'ouvrant, pas à chaque déplacement.
 */
@Service
@RequiredArgsConstructor
public class HousingMapService implements IHousingMapService {
	/** En dessous, une tuile contiendrait des milliers de bâtiments illisibles. */
	static final int MIN_ZOOM = 14;
	/** Au-delà, le navigateur agrandit les tuiles de ce zoom : leur précision (15 cm) suffit. */
	static final int MAX_ZOOM = 16;
	/** En m² : un abri plus petit fait moins d'un pixel au zoom le plus faible, et ces milliers d'abris alourdissent la tuile. */
	private static final double SMALL_AREA = 50;
	private static final int MIN_SEARCH_LENGTH = 3;
	private static final int MAX_RESULTS = 20;

	private final IHousingEstimateService estimateService;
	private final HousingMapRepository repository;

	private volatile Snapshot snapshot;

	/** Ce que la carte montre d'un calcul. */
	private record Snapshot(HousingEstimates estimates, long number, String version, Map<String, HousingMapBuilding> buildings, HousingMapDto map) {
	}

	@Override
	public HousingMapDto getMap() {
		return current().map();
	}

	@Override
	public HousingTile getTile(int zoom, int x, int y, String version) {
		if (zoom < MIN_ZOOM || zoom > MAX_ZOOM || x < 0 || y < 0 || x >= 1 << zoom || y >= 1 << zoom) {
			throw new IllegalArgumentException("Tuile inconnue");
		}
		Snapshot known = snapshot;
		Snapshot used = known != null && known.version().equals(version) ? known : current();
		UUID importId = used.estimates().source().importId();
		return new HousingTile(repository.findTile(importId, zoom, x, y, zoom == MAX_ZOOM, zoom == MIN_ZOOM ? SMALL_AREA : 0, used.buildings()), used.version().equals(version));
	}

	@Override
	public HousingMapPlaceDto getPlace(String buildingId) {
		Snapshot used = current();
		return repository.findPlaces(used.estimates().source().importId(), List.of(buildingId), used.buildings()).stream().findFirst()
				.orElseThrow(() -> new NotFoundException("Ce bâtiment n'est pas dans les données de logements"));
	}

	@Override
	public List<HousingMapPlaceDto> search(String text) {
		String query = text == null ? "" : text.trim();
		Snapshot used = current();
		return query.length() < MIN_SEARCH_LENGTH ? List.of()
				: repository.search(used.estimates().source().importId(), query, MAX_RESULTS, used.buildings());
	}

	private Snapshot current() {
		HousingEstimates estimates = estimateService.getEstimates();
		Snapshot known = snapshot;
		// Le même calcul : l'estimation garde le sien tant que rien n'a changé
		if (known != null && known.estimates() == estimates) {
			return known;
		}
		return refresh(estimates);
	}

	private synchronized Snapshot refresh(HousingEstimates estimates) {
		if (snapshot == null || snapshot.estimates() != estimates) {
			// Deux calculs dans la même milliseconde n'ont pas la même version : une tuile gardée ne masque jamais une correction
			long number = estimates.computedAt().toEpochMilli();
			snapshot = compute(estimates, snapshot == null ? number : Math.max(number, snapshot.number() + 1));
		}
		return snapshot;
	}

	private Snapshot compute(HousingEstimates estimates, long number) {
		Map<String, HousingMapBuilding> buildings = new HashMap<>();
		Map<HousingMapCategory, Long> counts = new EnumMap<>(HousingMapCategory.class);
		Map<UUID, Integer> pending = new HashMap<>();
		Map<String, Set<UUID>> concerned = new HashMap<>();
		estimates.groups().forEach((id, group) -> {
			HousingMapBuilding building = HousingMapBuilding.of(group, estimates.insights().getOrDefault(id, Set.of()));
			buildings.put(id, building);
			counts.merge(building.category(), 1L, Long::sum);
			if (building.category().isPending()) {
				concerned.put(id, HousingEstimator.concerned(group));
				concerned.get(id).forEach(territoryId -> pending.merge(territoryId, 1, Integer::sum));
			}
		});
		List<MapTerritoryDto> territories = repository.findOutlines().stream()
				.filter(outline -> estimates.territories().containsKey(outline.territoryId())).map(outline -> {
					HousingTerritory territory = estimates.territories().get(outline.territoryId());
					return new MapTerritoryDto(territory.id(), territory.name(), territory.city(), territory.business(),
							territory.business() ? 0 : pending.getOrDefault(territory.id(), 0),
							List.of(outline.labelLongitude(), outline.labelLatitude()), outline.geometry(), outline.blocks());
				}).toList();
		List<MapPendingDto> toHandle = repository.findPlaces(estimates.source().importId(), concerned.keySet(), buildings).stream()
				.map(place -> new MapPendingDto(place.buildingId(), place.category(), place.reliability(), concerned.get(place.buildingId()), place.bounds()))
				.toList();
		String version = Long.toString(number, Character.MAX_RADIX);
		return new Snapshot(estimates, number, version, buildings, new HousingMapDto(version, MIN_ZOOM, MAX_ZOOM, counts, toHandle, territories));
	}
}
