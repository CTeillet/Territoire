package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingBalanceDto;
import com.teillet.territoire.dto.HousingBalanceDto.CommuneBalanceDto;
import com.teillet.territoire.dto.HousingBalanceDto.TallyDto;
import com.teillet.territoire.dto.HousingBalanceDto.TerritoryBalanceDto;
import com.teillet.territoire.dto.HousingBalanceExportDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingSourceDto;
import com.teillet.territoire.enums.HousingBalanceItem;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.TerritoryType;
import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingSource;
import com.teillet.territoire.record.HousingTerritory;
import com.teillet.territoire.repository.HousingBalanceRepository;
import com.teillet.territoire.repository.HousingBalanceRepository.CommuneBuildings;
import com.teillet.territoire.service.IHousingBalanceService;
import com.teillet.territoire.service.IHousingEstimateService;
import com.teillet.territoire.service.ISettingService;
import com.teillet.territoire.service.impl.HousingBalanceExcel.Pending;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Le bilan part des bâtiments, chacun compté une fois : la somme des territoires répéterait les bâtiments partagés et
 * oublierait ceux qui sont hors territoire. Le résultat est gardé tant que l'estimation est la même.
 */
@Service
@RequiredArgsConstructor
public class HousingBalanceService implements IHousingBalanceService {
	static final int PAGE_SIZE = 50;
	private static final List<HousingBalanceItem> PENDING = List.of(HousingBalanceItem.TO_DISTRIBUTE, HousingBalanceItem.OVERFLOW, HousingBalanceItem.UNKNOWN);
	private static final HousingGroupPlacement NOWHERE = new HousingGroupPlacement(null, HousingPlacement.FAR, List.of());

	private final IHousingEstimateService estimateService;
	private final HousingBalanceRepository repository;
	private final ISettingService settingService;

	private volatile Snapshot snapshot;

	private record Snapshot(HousingEstimates estimates, List<Entry> entries, List<CommuneBalanceDto> communes) {
	}

	/** Bâtiment et logements qu'il a dans chaque poste ; UNKNOWN y est à zéro. */
	private record Entry(String commune, HousingBuildings buildings, Map<HousingBalanceItem, Integer> housing) {
	}

	@Override
	public HousingBalanceDto getBalance() {
		Snapshot used = current();
		HousingEstimates estimates = used.estimates();
		HousingSource source = estimates.source();
		Map<UUID, TerritoryType> types = repository.findTypes();
		List<TerritoryBalanceDto> territories = estimates.totals().stream()
				.filter(total -> !estimates.territories().get(total.territoryId()).business()).map(total -> {
					HousingTerritory territory = estimates.territories().get(total.territoryId());
					return new TerritoryBalanceDto(territory.id(), territory.name(), territory.city(), types.get(territory.id()), total);
				}).toList();
		return new HousingBalanceDto(new HousingSourceDto(source.source(), source.vintage(), source.licence(), source.loadedAt()),
				estimates.computedAt(), settingService.getHousingSettings(), used.communes(), territories);
	}

	@Override
	public HousingFarPageDto getBuildings(HousingBalanceItem item, String commune, String search, int page) {
		Snapshot used = current();
		String query = search.trim();
		Set<String> found = query.isEmpty() ? null : repository.findByAddress(used.estimates().source().importId(), query);
		List<Entry> entries = used.entries().stream().filter(entry -> entry.housing().containsKey(item))
				.filter(entry -> commune.isEmpty() || entry.commune().equals(commune))
				.filter(entry -> found == null || found.contains(entry.buildings().id()))
				.sorted(Comparator.comparingInt((Entry entry) -> entry.housing().get(item)).reversed()
						.thenComparing(entry -> entry.buildings().area(), Comparator.reverseOrder())
						.thenComparing(entry -> entry.buildings().id())).toList();
		int index = Math.max(0, page);
		List<String> ids = entries.stream().skip((long) index * PAGE_SIZE).limit(PAGE_SIZE).map(entry -> entry.buildings().id()).toList();
		Map<String, HousingGroupDto> groups = estimateService.getGroups(ids).stream()
				.collect(Collectors.toMap(HousingGroupDto::id, Function.identity()));
		return new HousingFarPageDto(entries.size(), entries.stream().mapToLong(entry -> entry.housing().get(item)).sum(), index, PAGE_SIZE,
				ids.stream().filter(groups::containsKey).map(groups::get).toList());
	}

	@Override
	public byte[] export(HousingBalanceExportDto request) {
		HousingBalanceDto balance = getBalance();
		if (!balance.computedAt().equals(request.computedAt())) {
			throw new IllegalStateException("Les logements ont changé depuis l'affichage du bilan, rechargez la page et réessayez");
		}
		return HousingBalanceExcel.write(balance, request, pending(request.commune()));
	}

	/** Bâtiments qui attendent une décision dans les territoires : à répartir, débords, puis nombres inconnus. */
	private List<Pending> pending(String commune) {
		Snapshot used = current();
		Map<String, Entry> entries = used.entries().stream().filter(entry -> commune.isEmpty() || entry.commune().equals(commune))
				.filter(entry -> PENDING.stream().anyMatch(entry.housing()::containsKey))
				.filter(entry -> !HousingEstimator.concerned(used.estimates().groups().getOrDefault(entry.buildings().id(), NOWHERE)).isEmpty())
				.collect(Collectors.toMap(entry -> entry.buildings().id(), Function.identity()));
		return estimateService.getGroups(entries.keySet()).stream().map(group -> {
			Entry entry = entries.get(group.id());
			HousingBalanceItem item = PENDING.stream().filter(entry.housing()::containsKey).findFirst().orElseThrow();
			return new Pending(item, entry.commune(), entry.housing().get(item), group);
		}).sorted(Comparator.comparing(Pending::item).thenComparing(Pending::housing, Comparator.reverseOrder())
				.thenComparing(item -> item.group().area(), Comparator.reverseOrder()).thenComparing(item -> item.group().id())).toList();
	}

	private Snapshot current() {
		HousingEstimates estimates = estimateService.getEstimates();
		Snapshot known = snapshot;
		if (known == null || known.estimates() != estimates) {
			known = compute(estimates);
			snapshot = known;
		}
		return known;
	}

	private Snapshot compute(HousingEstimates estimates) {
		List<CommuneBuildings> all = repository.findBuildings(estimates.source().importId());
		Map<String, String> names = communeNames(all, estimates);
		Map<String, CommuneTally> tallies = new TreeMap<>();
		List<Entry> entries = all.stream().map(item -> {
			HousingGroupPlacement group = estimates.groups().getOrDefault(item.buildings().id(),
					new HousingGroupPlacement(item.buildings(), HousingPlacement.FAR, List.of()));
			Entry entry = new Entry(names.get(item.inseeCode()), group.buildings(), housing(group));
			tallies.computeIfAbsent(item.inseeCode(), code -> new CommuneTally()).add(item.buildings(), entry, group);
			return entry;
		}).toList();
		List<CommuneBalanceDto> communes = tallies.entrySet().stream()
				.map(entry -> entry.getValue().toDto(names.get(entry.getKey()), entry.getKey()))
				.sorted(Comparator.comparing(CommuneBalanceDto::name)).toList();
		return new Snapshot(estimates, entries, communes);
	}

	/** Logements du bâtiment dans chaque poste. Les postes de base se partagent le total retenu, ni plus ni moins. */
	static Map<HousingBalanceItem, Integer> housing(HousingGroupPlacement group) {
		Map<HousingBalanceItem, Integer> housing = new EnumMap<>(HousingBalanceItem.class);
		HousingBuildings buildings = group.buildings();
		if (group.correction() != null) {
			housing.put(HousingBalanceItem.CORRECTED, buildings.hasHousing() ? buildings.housingCount() : 0);
		}
		if (group.placement() != HousingPlacement.EXCLUDED && HousingEstimator.isUnknownToCheck(buildings)) {
			housing.put(HousingBalanceItem.UNKNOWN, 0);
		}
		if (!buildings.hasHousing()) {
			return housing;
		}
		int total = buildings.housingCount();
		housing.put(HousingBalanceItem.ALL, total);
		switch (group.placement()) {
			case ASSIGNED -> housing.put(HousingBalanceItem.ASSIGNED, total);
			case SHARED -> housing.put(HousingBalanceItem.TO_DISTRIBUTE, total);
			case OVERFLOW -> housing.put(HousingBalanceItem.OVERFLOW, total);
			case BUSINESS -> housing.put(HousingBalanceItem.BUSINESS, total);
			case NEARBY, FAR -> housing.put(HousingBalanceItem.OUTSIDE, total);
			case EXCLUDED -> housing.put(HousingBalanceItem.EXCLUDED, total);
			case DISTRIBUTED -> {
				putPositive(housing, HousingBalanceItem.ASSIGNED, HousingCorrector.sum(group.correction().parts()));
				putPositive(housing, HousingBalanceItem.TO_DISTRIBUTE, group.correction().remainder());
				putPositive(housing, HousingBalanceItem.OUTSIDE, group.correction().correction().outside());
			}
		}
		return housing;
	}

	private static void putPositive(Map<HousingBalanceItem, Integer> housing, HousingBalanceItem item, int count) {
		if (count > 0) {
			housing.put(item, count);
		}
	}

	/**
	 * Les données ne donnent que le code INSEE : une commune prend le nom de la ville dont les territoires y touchent le
	 * plus de bâtiments. Une ville ne nomme qu'une commune, sinon une voisine à peine touchée prendrait son nom.
	 */
	private static Map<String, String> communeNames(List<CommuneBuildings> all, HousingEstimates estimates) {
		Map<String, Map<String, Integer>> touches = new TreeMap<>();
		Map<String, String> names = new HashMap<>();
		for (CommuneBuildings item : all) {
			names.computeIfAbsent(item.inseeCode(), code -> "Commune " + code);
			HousingGroupPlacement group = estimates.groups().get(item.buildings().id());
			if (group != null) {
				HousingEstimator.concerned(group).stream().map(estimates.territories()::get)
						.filter(HousingCorrector::accepts)
						.forEach(territory -> touches.computeIfAbsent(item.inseeCode(), code -> new TreeMap<>())
								.merge(territory.city(), 1, Integer::sum));
			}
		}
		record Match(String inseeCode, String city, int count) {
		}
		Set<String> used = new HashSet<>();
		Set<String> named = new HashSet<>();
		touches.entrySet().stream()
				.flatMap(entry -> entry.getValue().entrySet().stream().map(city -> new Match(entry.getKey(), city.getKey(), city.getValue())))
				.sorted(Comparator.comparingInt(Match::count).reversed()).forEach(match -> {
					if (!named.contains(match.inseeCode()) && !used.contains(match.city())) {
						named.add(match.inseeCode());
						used.add(match.city());
						names.put(match.inseeCode(), match.city());
					}
				});
		return names;
	}

	private static final class CommuneTally {
		private final Map<HousingBalanceItem, TallyDto> items = new EnumMap<>(HousingBalanceItem.class);
		private int sourceHousing;
		private int unknownInside;

		CommuneTally() {
			for (HousingBalanceItem item : HousingBalanceItem.values()) {
				items.put(item, new TallyDto(0, 0));
			}
		}

		void add(HousingBuildings source, Entry entry, HousingGroupPlacement group) {
			sourceHousing += source.hasHousing() ? source.housingCount() : 0;
			entry.housing().forEach((item, housing) ->
					items.computeIfPresent(item, (key, tally) -> new TallyDto(tally.buildings() + 1, tally.housing() + housing)));
			if (entry.housing().containsKey(HousingBalanceItem.UNKNOWN) && !HousingEstimator.concerned(group).isEmpty()) {
				unknownInside++;
			}
		}

		CommuneBalanceDto toDto(String name, String inseeCode) {
			return new CommuneBalanceDto(name, inseeCode, sourceHousing, unknownInside, items);
		}
	}
}
