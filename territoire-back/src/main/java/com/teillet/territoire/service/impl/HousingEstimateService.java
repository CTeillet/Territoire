package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingGroupDto.GroupTerritoryDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.dto.HousingSettingsDto;
import com.teillet.territoire.dto.HousingSourceDto;
import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingSource;
import com.teillet.territoire.record.HousingTerritory;
import com.teillet.territoire.repository.HousingEstimateRepository;
import com.teillet.territoire.repository.HousingEstimateRepository.FarTotals;
import com.teillet.territoire.service.IHousingEstimateService;
import com.teillet.territoire.service.ISettingService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * Le dernier calcul est gardé en mémoire tant que rien de ce dont il dépend n'a changé (données, pâtés, villes,
 * réglages) : ces éléments, relus à chaque demande, lui servent de clé. Rien à invalider ailleurs.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class HousingEstimateService implements IHousingEstimateService {
	static final int FAR_PAGE_SIZE = 50;
	private static final Comparator<HousingBuildings> LARGEST_FIRST = Comparator
			.comparing(HousingBuildings::housingCount, Comparator.nullsLast(Comparator.reverseOrder()))
			.thenComparing(HousingBuildings::id);

	private final HousingEstimateRepository repository;
	private final ISettingService settingService;

	private CacheKey cachedKey;
	private HousingEstimates cached;

	@Override
	public HousingOverviewDto getOverview() {
		return overview(territory -> true);
	}

	@Override
	public HousingOverviewDto getOverview(UUID territoryId) {
		return overview(total -> total.territoryId().equals(territoryId));
	}

	private HousingOverviewDto overview(Predicate<TerritoryHousingDto> filter) {
		boolean enabled = settingService.getHousingSettings().getEnabled();
		return estimates().map(estimates -> toOverview(estimates, filter))
				.orElseGet(() -> new HousingOverviewDto(enabled, null, null, null, null, List.of()));
	}

	@Override
	public List<HousingGroupDto> getBuildings(UUID territoryId) {
		return estimates().map(estimates -> toGroups(estimates, estimates.groups().values().stream()
				.filter(group -> group.placement() != HousingPlacement.NEARBY)
				.filter(group -> group.contacts().stream().anyMatch(contact -> contact.territoryId().equals(territoryId)))
				.toList())).orElse(List.of());
	}

	@Override
	public HousingControlDto getControl() {
		return estimates().map(estimates -> {
			List<HousingGroupDto> groups = toGroups(estimates, estimates.groups().values().stream()
					.filter(group -> group.buildings().hasHousing())
					.filter(group -> group.placement() != HousingPlacement.ASSIGNED || touchesBusiness(group, estimates))
					.toList());
			return new HousingControlDto(toOverview(estimates, total -> true),
					withPlacement(groups, HousingPlacement.SHARED), withPlacement(groups, HousingPlacement.OVERFLOW),
					withPlacement(groups, HousingPlacement.NEARBY),
					// Aussi ceux qui ne sont qu'en partie dans la zone d'activités
					groups.stream().filter(group -> group.territories().stream().anyMatch(GroupTerritoryDto::business)).toList());
		}).orElseGet(() -> new HousingControlDto(getOverview(), List.of(), List.of(), List.of(), List.of()));
	}

	@Override
	public HousingFarPageDto getFar(String search, int page) {
		String query = search == null ? "" : search.trim();
		int index = Math.max(0, page);
		return estimates().map(estimates -> {
			UUID importId = estimates.source().importId();
			Collection<String> known = estimates.groups().keySet();
			FarTotals totals = repository.countFar(importId, known, query);
			List<HousingGroupPlacement> groups = repository.findFar(importId, known, query, FAR_PAGE_SIZE, (long) index * FAR_PAGE_SIZE)
					.stream().map(buildings -> new HousingGroupPlacement(buildings, HousingPlacement.FAR, List.of())).toList();
			return new HousingFarPageDto(totals.buildings(), totals.housing(), index, FAR_PAGE_SIZE, toGroups(estimates, groups));
		}).orElseGet(() -> new HousingFarPageDto(0, 0, index, FAR_PAGE_SIZE, List.of()));
	}

	/** Vide si l'estimation est désactivée ou sans données actives. Un seul calcul à la fois. */
	private synchronized Optional<HousingEstimates> estimates() {
		HousingSettingsDto settings = settingService.getHousingSettings();
		if (!settings.getEnabled()) {
			return Optional.empty();
		}
		Optional<HousingSource> source = repository.findActiveSource();
		if (source.isEmpty()) {
			return Optional.empty();
		}
		CacheKey key = new CacheKey(source.get(), repository.findTerritories(), settings.getCoveragePercent(), settings.getNearbyMeters());
		if (!key.equals(cachedKey)) {
			cached = compute(key);
			cachedKey = key;
		}
		return Optional.of(cached);
	}

	private HousingEstimates compute(CacheKey key) {
		long start = System.nanoTime();
		Map<UUID, HousingTerritory> territories = key.territories().stream()
				.collect(Collectors.toMap(HousingTerritory::id, Function.identity()));
		// Un territoire créé entre les deux lectures attendra le calcul suivant
		List<HousingContact> contacts = repository.findContacts(key.source().importId(), key.nearbyMeters()).stream()
				.filter(contact -> territories.containsKey(contact.territoryId())).toList();
		Map<String, HousingGroupPlacement> groups = HousingEstimator.place(contacts, territories, key.coveragePercent());
		List<TerritoryHousingDto> totals = HousingEstimator.totals(key.territories(), groups.values());
		log.info("Logements estimés pour {} territoires en {} ms", totals.size(), (System.nanoTime() - start) / 1_000_000);
		return new HousingEstimates(key.source(), Instant.now(), key.coveragePercent(), key.nearbyMeters(), territories, totals, groups);
	}

	private static HousingOverviewDto toOverview(HousingEstimates estimates, Predicate<TerritoryHousingDto> filter) {
		HousingSource source = estimates.source();
		return new HousingOverviewDto(true, new HousingSourceDto(source.source(), source.vintage(), source.licence(), source.loadedAt()),
				estimates.computedAt(), estimates.coveragePercent(), estimates.nearbyMeters(),
				estimates.totals().stream().filter(filter).toList());
	}

	private static boolean touchesBusiness(HousingGroupPlacement group, HousingEstimates estimates) {
		return group.contacts().stream().anyMatch(contact -> estimates.territories().get(contact.territoryId()).business());
	}

	private static List<HousingGroupDto> withPlacement(List<HousingGroupDto> groups, HousingPlacement placement) {
		return groups.stream().filter(group -> group.placement() == placement).toList();
	}

	private List<HousingGroupDto> toGroups(HousingEstimates estimates, List<HousingGroupPlacement> groups) {
		Map<String, List<String>> addresses = repository.findAddresses(estimates.source().importId(),
				groups.stream().map(group -> group.buildings().id()).toList());
		return groups.stream().sorted(Comparator.comparing(HousingGroupPlacement::buildings, LARGEST_FIRST)).map(group -> {
			HousingBuildings buildings = group.buildings();
			return new HousingGroupDto(buildings.id(), addresses.getOrDefault(buildings.id(), List.of()), buildings.housingCount(),
					buildings.landRecord(), buildings.usage(), buildings.fictiveGeometry(), Math.round(buildings.area()), group.placement(),
					group.contacts().stream().map(contact -> toTerritory(contact, estimates.territories().get(contact.territoryId()))).toList());
		}).toList();
	}

	private static GroupTerritoryDto toTerritory(HousingContact contact, HousingTerritory territory) {
		return new GroupTerritoryDto(territory.id(), territory.name(), territory.city(), territory.business(),
				(int) Math.floor(contact.coverage() * 100 + 1e-4), Math.round(contact.distance()));
	}

	private record CacheKey(HousingSource source, List<HousingTerritory> territories, int coveragePercent, int nearbyMeters) {
	}
}
