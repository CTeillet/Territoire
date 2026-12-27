package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingBalanceDto;
import com.teillet.territoire.dto.HousingBalanceDto.CommuneBalanceDto;
import com.teillet.territoire.dto.HousingBalanceDto.TallyDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.enums.HousingBalanceItem;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.TerritoryType;
import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.record.HousingSource;
import com.teillet.territoire.record.HousingTerritory;
import com.teillet.territoire.repository.HousingBalanceRepository;
import com.teillet.territoire.repository.HousingBalanceRepository.CommuneBuildings;
import com.teillet.territoire.service.IHousingEstimateService;
import com.teillet.territoire.service.ISettingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

import static com.teillet.territoire.enums.HousingBalanceItem.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class HousingBalanceServiceTest {
	private static final HousingTerritory A = new HousingTerritory(UUID.randomUUID(), "A", "Juvisy", false, "");
	private static final HousingTerritory B = new HousingTerritory(UUID.randomUUID(), "B", "Juvisy", false, "");
	private static final HousingTerritory C = new HousingTerritory(UUID.randomUUID(), "C", "Athis", false, "");
	private static final HousingTerritory SHOPS = new HousingTerritory(UUID.randomUUID(), "MC01", "Commerces", true, "");
	private static final Map<UUID, HousingTerritory> TERRITORIES = Map.of(A.id(), A, B.id(), B, C.id(), C, SHOPS.id(), SHOPS);
	private static final List<HousingBalanceItem> SHARES = List.of(ASSIGNED, TO_DISTRIBUTE, OVERFLOW, BUSINESS, OUTSIDE, EXCLUDED);

	private final IHousingEstimateService estimateService = mock(IHousingEstimateService.class);
	private final HousingBalanceRepository repository = mock(HousingBalanceRepository.class);
	private final HousingBalanceService service = new HousingBalanceService(estimateService, repository, mock(ISettingService.class));

	private final List<CommuneBuildings> buildings = new ArrayList<>();
	private final List<HousingContact> contacts = new ArrayList<>();
	private final Map<String, HousingCorrection> corrections = new HashMap<>();

	@BeforeEach
	void setUp() {
		when(repository.findBuildings(any())).thenReturn(buildings);
		when(estimateService.getGroups(any())).thenAnswer(call -> call.<Collection<String>>getArgument(0).stream().sorted().map(id ->
				new HousingGroupDto(id, List.of(), null, false, null, false, 0, HousingPlacement.FAR, List.of(), null, Set.of())).toList());
	}

	/** Bâtiment de 100 m², avec sa part dans chaque territoire. */
	private void building(String insee, String id, Integer housing, Map<HousingTerritory, Integer> percents) {
		HousingBuildings item = new HousingBuildings(id, housing, housing != null, null, false, 100);
		buildings.add(new CommuneBuildings(insee, item));
		percents.forEach((territory, percent) -> contacts.add(new HousingContact(item, territory.id(), percent, percent == 0 ? 10 : 0)));
	}

	private void correct(String id, HousingCorrectionKind kind, Integer total, int outside, HousingPart... parts) {
		corrections.put(id, new HousingCorrection(UUID.randomUUID(), id, kind, total, null, outside, List.of(parts), Map.of(), "Vu", HousingOrigin.MANUAL,
				"a@b.fr", Instant.EPOCH, null, null, null, null));
	}

	private HousingBalanceDto balance() {
		Map<String, HousingGroupPlacement> groups = HousingEstimator.place(contacts, TERRITORIES, 95);
		corrections.forEach((id, correction) -> groups.computeIfPresent(id, (key, group) -> HousingCorrector.apply(group, correction, TERRITORIES, Set.of())));
		HousingSource source = new HousingSource(UUID.randomUUID(), "BDNB", "2026", "Licence", "91326", Instant.EPOCH);
		when(estimateService.getEstimates()).thenReturn(new HousingEstimates(source, Instant.now(), 95, 25, TERRITORIES,
				HousingEstimator.totals(TERRITORIES.values(), groups.values()), contacts, groups, List.of(), List.of(source), Map.of()));
		return service.getBalance();
	}

	private static int housing(CommuneBalanceDto commune, HousingBalanceItem item) {
		return commune.items().get(item).housing();
	}

	private static void assertShared(CommuneBalanceDto commune) {
		assertEquals(housing(commune, ALL), SHARES.stream().mapToInt(item -> housing(commune, item)).sum(), "chaque logement compté une fois");
	}

	@Test
	void everyDwellingIsCountedOnce() {
		building("91326", "assigned", 10, Map.of(A, 100));
		building("91326", "shared", 40, Map.of(A, 60, B, 40));
		// Déborde et touche une zone d'activités : dans deux listes du contrôle, dans un seul poste ici
		building("91326", "overflow", 7, Map.of(A, 50, SHOPS, 50));
		building("91326", "shop", 4, Map.of(SHOPS, 100));
		building("91326", "nearby", 3, Map.of(A, 0));
		building("91326", "far", 20, Map.of());
		building("91326", "zero", 0, Map.of(A, 100));

		HousingBalanceDto balance = balance();
		CommuneBalanceDto juvisy = balance.communes().getFirst();
		assertEquals("Juvisy", juvisy.name());
		assertEquals(84, housing(juvisy, ALL));
		assertEquals(84, juvisy.sourceHousing());
		assertShared(juvisy);
		assertEquals(new TallyDto(1, 40), juvisy.items().get(TO_DISTRIBUTE));
		assertEquals(new TallyDto(1, 7), juvisy.items().get(OVERFLOW));
		assertEquals(new TallyDto(1, 4), juvisy.items().get(BUSINESS));
		assertEquals(new TallyDto(2, 23), juvisy.items().get(OUTSIDE));
		assertEquals(80, balance.territories().stream().mapToInt(territory -> territory.housing().sharedHousing()).sum(), "répété par territoire");
		assertEquals(3, balance.territories().size(), "sans la zone d'activités");
	}

	@Test
	void correctionsMoveHousingWithoutAddingAny() {
		building("91326", "split", 40, Map.of(A, 60, B, 40));
		building("91326", "excluded", 5, Map.of(A, 100));
		building("91326", "total", null, Map.of(A, 100));
		building("91326", "gone", 9, Map.of(A, 100));
		correct("split", HousingCorrectionKind.DISTRIBUTION, 42, 6, new HousingPart(A.id(), "A", 20), new HousingPart(UUID.randomUUID(), "Archivé", 16));
		correct("excluded", HousingCorrectionKind.EXCLUSION, null, 0);
		correct("total", HousingCorrectionKind.TOTAL, 12, 0);
		correct("gone", HousingCorrectionKind.TOTAL, 0, 0);

		HousingBalanceDto balance = balance();
		CommuneBalanceDto juvisy = balance.communes().getFirst();
		assertShared(juvisy);
		assertEquals(59, housing(juvisy, ALL));
		assertEquals(54, juvisy.sourceHousing());
		assertEquals(32, housing(juvisy, ASSIGNED));
		assertEquals(16, housing(juvisy, TO_DISTRIBUTE));
		assertEquals(6, housing(juvisy, OUTSIDE));
		assertEquals(5, housing(juvisy, EXCLUDED));
		assertEquals(new TallyDto(4, 59), juvisy.items().get(CORRECTED));
		assertEquals(0, juvisy.items().get(UNKNOWN).buildings());
		assertEquals(32, balance.territories().stream().map(territory -> territory.housing().housingCount())
				.mapToInt(count -> count == null ? 0 : count).sum(), "les territoires donnent le même total attribué");
	}

	@Test
	void unknownBuildingsAreNeverZero() {
		building("91326", "in", null, Map.of(A, 100));
		building("91326", "far", null, Map.of());
		CommuneBalanceDto juvisy = balance().communes().getFirst();
		assertEquals(new TallyDto(2, 0), juvisy.items().get(UNKNOWN));
		assertEquals(1, juvisy.unknownInside());
		assertEquals(0, juvisy.items().get(ALL).buildings());
	}

	@Test
	void communesAreNamedAfterTheirTerritories() {
		building("91326", "a", 1, Map.of(A, 100));
		building("91326", "b", 1, Map.of(B, 100));
		building("91326", "border", 1, Map.of(C, 100));
		building("91027", "c", 1, Map.of(C, 100));
		// Une commune voisine à peine touchée ne prend pas le nom de Juvisy
		building("91687", "neighbour", 1, Map.of(A, 100));

		assertEquals(List.of("Athis", "Commune 91687", "Juvisy"), balance().communes().stream().map(CommuneBalanceDto::name).toList());
		assertEquals(List.of("91027", "91687", "91326"), service.getBalance().communes().stream().map(CommuneBalanceDto::inseeCode).toList());
	}

	@Test
	void buildingsOfAnItemAreFilteredSortedAndPaged() {
		Stream.iterate(1, i -> i <= 60, i -> i + 1).forEach(i -> building("91326", "g%02d".formatted(i), i, Map.of(A, 100)));
		building("91027", "athis", 500, Map.of(C, 100));
		balance();
		when(repository.findByAddress(any(), eq("rue"))).thenReturn(Set.of("g07", "athis"));

		HousingFarPageDto first = service.getBuildings(ASSIGNED, "Juvisy", "", 0);
		assertEquals(60, first.total());
		assertEquals(1830, first.totalHousing());
		assertEquals(50, first.groups().size());
		assertEquals("g60", first.groups().getFirst().id());
		assertEquals("g01", service.getBuildings(ASSIGNED, "Juvisy", "", 1).groups().getLast().id());
		assertEquals(61, service.getBuildings(ALL, "", "", -1).total());
		assertEquals(1, service.getBuildings(ASSIGNED, "Juvisy", " rue ", 0).total());
		assertEquals(0, service.getBuildings(OVERFLOW, "", "", 0).total());
		verify(repository, times(1)).findBuildings(any());
	}

	@Test
	void typesComeWithTerritories() {
		when(repository.findTypes()).thenReturn(Map.of(A.id(), TerritoryType.HOUSE));
		Map<String, TerritoryType> types = new HashMap<>();
		balance().territories().forEach(territory -> types.put(territory.name(), territory.type()));
		assertEquals(TerritoryType.HOUSE, types.get("A"));
		assertNull(types.get("B"));
	}
}
