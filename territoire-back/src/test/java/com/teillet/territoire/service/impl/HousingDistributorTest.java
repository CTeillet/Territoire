package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.dto.HousingReadingDto;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingEvidence;
import com.teillet.territoire.record.HousingEvidence.Address;
import com.teillet.territoire.record.HousingEvidence.Construction;
import com.teillet.territoire.record.HousingEvidence.IgnObject;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.record.HousingSource;
import com.teillet.territoire.record.HousingTerritory;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

class HousingDistributorTest {
	private static final HousingTerritory WEST = new HousingTerritory(UUID.randomUUID(), "Ouest", "Ville", false, "");
	private static final HousingTerritory EAST = new HousingTerritory(UUID.randomUUID(), "Est", "Ville", false, "");
	private static final HousingTerritory SHOPS = new HousingTerritory(UUID.randomUUID(), "MC01", "Commerces", true, "");
	private static final Map<UUID, HousingTerritory> TERRITORIES = Stream.of(WEST, EAST, SHOPS)
			.collect(Collectors.toMap(HousingTerritory::id, Function.identity()));

	private final List<Construction> constructions = new ArrayList<>();
	private final List<Address> addresses = new ArrayList<>();

	@Test
	void constructionsOnEachSideMakeAProposal() {
		construction("c1", 30, "A 1.0", Map.of(WEST.id(), 1.0));
		// 96 % : au seuil, comme pour un bâtiment
		construction("c2", 10, "B 0.8", Map.of(EAST.id(), 0.96, WEST.id(), 0.04));
		construction("annexe", 0, "A 1.0", Map.of(WEST.id(), 0.5, EAST.id(), 0.5));

		HousingHypothesisDto proposal = only(40);

		assertEquals(List.of(), proposal.conflicts());
		assertEquals(HousingOrigin.IGN, proposal.origin());
		assertEquals(List.of(new HousingPart(WEST.id(), "Ouest", 30), new HousingPart(EAST.id(), "Est", 10)), proposal.parts());
		assertEquals(HousingReliability.HIGH, proposal.reliability());
		assertEquals(0, proposal.remainder());
	}

	@Test
	void anythingMissingOrAmbiguousOnlyMakesAHypothesis() {
		construction("c1", 30, "C 0.4", Map.of(WEST.id(), 1.0));
		assertEquals(List.of("Total différent : 30 d'après IGN au lieu de 40"), only(40).conflicts());
		assertEquals(10, only(40).remainder());
		assertEquals(HousingReliability.MEDIUM, only(30).reliability(), "rapprochement IGN peu sûr");

		construction("c2", null, null, Map.of(EAST.id(), 1.0));
		assertEquals(List.of("Une construction sans nombre de logements"), only(30).conflicts());
		constructions.add(new Construction("sans-lien", false, Map.of(), List.of()));
		assertEquals(List.of("2 constructions sans nombre de logements"), only(30).conflicts());
		assertEquals(HousingReliability.LOW, only(30).reliability());

		constructions.clear();
		construction("c1", 30, "A", Map.of(WEST.id(), 1.0));
		construction("coupee", 10, "A", Map.of(WEST.id(), 0.6, EAST.id(), 0.4));
		HousingHypothesisDto cut = only(40);
		assertEquals(List.of("ign-coupee (10) : construction coupée par une limite de territoire"), cut.conflicts());
		assertEquals(10, cut.remainder(), "jamais partagés selon la surface");

		constructions.clear();
		constructions.add(new Construction("c1", false, Map.of(WEST.id(), 1.0), List.of(new IgnObject("o1", true, 30, "A"))));
		assertTrue(only(30).conflicts().getFirst().contains("aussi à un autre bâtiment"));
	}

	@Test
	void constructionsThatCannotReceiveHousing() {
		construction("ouest", 5, "A", Map.of(WEST.id(), 1.0));
		construction("dehors", 3, "A", Map.of());
		HousingHypothesisDto outside = only(8);
		assertTrue(outside.conflicts().isEmpty());
		assertEquals(3, outside.outside());

		construction("commerce", 2, "A", Map.of(SHOPS.id(), 1.0));
		constructions.add(new Construction("fictive", true, Map.of(WEST.id(), 1.0), List.of(new IgnObject("o9", false, 1, "A"))));
		assertEquals(List.of("ign-commerce (2) : dans une zone d'activités", "o9 (1) : emprise fictive"), only(11).conflicts());
	}

	/** Un même objet sur deux constructions, ou deux objets sur une construction : chaque nombre n'est pris qu'une fois. */
	@Test
	void ignObjectsAreCountedOnce() {
		IgnObject object = new IgnObject("o1", false, 12, "A");
		constructions.add(new Construction("c1", false, Map.of(WEST.id(), 1.0), List.of(object, new IgnObject("o2", false, 12, "A"))));
		constructions.add(new Construction("c2", false, Map.of(WEST.id(), 1.0), List.of(object)));
		assertEquals(24, only(24).parts().getFirst().housingCount());

		constructions.add(new Construction("c3", false, Map.of(EAST.id(), 1.0), List.of(object)));
		assertEquals(List.of("o1 (12) : dans plusieurs territoires"), only(24).conflicts());
	}

	@Test
	void entrancesOnEachSideMakeAProposal() {
		constructions.add(new Construction("c1", false, Map.of(WEST.id(), 0.5, EAST.id(), 0.5), List.of()));
		// La construction est coupée : le point de l'entrée tranche
		address("23", false, Set.of("c1"), Set.of(WEST.id()), 4, null);
		address("25", false, Set.of("c1"), Set.of(EAST.id()), 1, null);

		HousingHypothesisDto proposal = only(5);

		assertEquals(HousingOrigin.ARCEP, proposal.origin());
		assertEquals("T3", proposal.vintage());
		assertTrue(proposal.conflicts().isEmpty(), proposal.conflicts()::toString);
		assertEquals(Map.of(WEST.id(), 4, EAST.id(), 1), parts(proposal));
	}

	@Test
	void doubtfulEntrancesOnlyMakeAHypothesis() {
		constructions.add(new Construction("c1", false, Map.of(WEST.id(), 1.0), List.of()));
		address("1", false, Set.of("c1"), Set.of(EAST.id()), 4, null);
		assertEquals(List.of("1 (4) : entrée et construction dans deux territoires différents"), only(4).conflicts());
		assertEquals(Map.of(WEST.id(), 4), parts(only(4)));

		addresses.clear();
		address("1", false, Set.of("c1"), Set.of(), 4, null);
		address("3", true, Set.of("c1"), Set.of(), 2, null);
		address("5", false, Set.of(), Set.of(), 1, null);
		address("7", false, Set.of("c1"), Set.of(), null, null);
		assertEquals(List.of("Une adresse absente de la source", "3 (2) : dessert aussi un autre bâtiment",
				"5 (1) : ne se rattache à aucune construction"), only(7).conflicts());
	}

	@Test
	void anotherSourceContradictsAboveFivePercent() {
		construction("c1", 100, "A", Map.of(WEST.id(), 1.0));
		construction("c2", 10, "A", Map.of(EAST.id(), 1.0));
		address("1", false, Set.of("c1"), Set.of(), 105, null);
		address("3", false, Set.of("c2"), Set.of(), 11, null);
		assertEquals(List.of(), ign(110).conflicts(), "5 % à l'ouest, un logement à l'est");

		addresses.clear();
		address("1", false, Set.of("c1"), Set.of(), 106, null);
		address("3", false, Set.of("c2"), Set.of(), 12, null);
		assertEquals(List.of("Arcep situe 106 logements dans Ouest au lieu de 100", "Arcep situe 12 logements dans Est au lieu de 10"), ign(110).conflicts());

		// Incomplète, une source ne contredit pas ; partagée, l'adresse ne prouve rien
		addresses.clear();
		address("1", false, Set.of("c1"), Set.of(), 20, 30);
		address("3", true, Set.of("c2"), Set.of(), 500, null);
		assertEquals(List.of(), ign(110).conflicts());
	}

	@Test
	void housingWhereTheProposalHasNoneIsAContradiction() {
		construction("c1", 5, "A", Map.of(WEST.id(), 1.0));
		constructions.add(new Construction("vide", false, Map.of(), List.of(new IgnObject("o0", false, 0, "A"))));
		address("1", false, Set.of(), Set.of(EAST.id()), null, 1);
		address("2", false, Set.of("vide"), Set.of(), null, 2);
		assertEquals(List.of("Enedis situe 1 logement dans Est", "Enedis situe 2 logements hors territoire"), ign(5).conflicts());
	}

	@Test
	void enedisNeverMakesAProposalAlone() {
		constructions.add(new Construction("c1", false, Map.of(WEST.id(), 1.0), List.of()));
		address("1", false, Set.of("c1"), Set.of(), null, 12);
		HousingHypothesisDto hypothesis = only(12);
		assertEquals(HousingOrigin.ENEDIS, hypothesis.origin());
		assertEquals(1, hypothesis.conflicts().size());
	}

	@Test
	void outlineIsCheckedAgainstTheSources() {
		HousingGroupPlacement group = group(40, 0.97, 0.03);
		assertEquals(List.of(), distributor().hypotheses(group, HousingEvidence.NONE).getFirst().conflicts());

		construction("c1", 28, "A", Map.of(WEST.id(), 1.0));
		construction("c2", 12, "A", Map.of(EAST.id(), 1.0));
		List<HousingHypothesisDto> hypotheses = distributor().hypotheses(group, evidence());
		assertEquals(List.of("IGN situe 12 logements dans Est"), hypotheses.stream()
				.filter(item -> item.origin() == HousingOrigin.OUTLINE).findFirst().orElseThrow().conflicts());
		assertEquals(HousingOrigin.IGN, hypotheses.getFirst().origin(), "les propositions d'abord");

		assertTrue(distributor().hypotheses(group(40, 0.94, 0.03), HousingEvidence.NONE).isEmpty());
		assertTrue(distributor().hypotheses(group(null, 0.97, 0.03), evidence()).isEmpty(), "total inconnu");
	}

	@Test
	void readingsShowWhatEachSourceSays() {
		construction("c1", 30, "A", Map.of(WEST.id(), 1.0));
		construction("c2", 5, "A", Map.of(WEST.id(), 0.5));
		address("1", false, Set.of("c1"), Set.of(), null, null);
		Map<HousingSourceType, HousingReadingDto> readings = distributor().readings(evidence());

		HousingReadingDto ign = readings.get(HousingSourceType.IGN);
		assertEquals(35, ign.total());
		assertEquals(5, ign.unassigned());
		assertEquals(2, ign.items().size());
		assertNull(ign.items().getLast().territoryId());
		assertNull(readings.get(HousingSourceType.ARCEP).total(), "absent n'est pas zéro");
		assertTrue(new HousingDistributor(TERRITORIES, List.of(), 95).readings(evidence()).isEmpty());
	}

	private void construction(String id, Integer count, String quality, Map<UUID, Double> coverages) {
		constructions.add(new Construction(id, false, coverages, List.of(new IgnObject("ign-" + id, false, count, quality))));
	}

	private void address(String label, boolean shared, Set<String> constructionIds, Set<UUID> territoryIds, Integer arcep, Integer enedis) {
		Map<HousingSourceType, Integer> counts = new java.util.EnumMap<>(HousingSourceType.class);
		if (arcep != null) {
			counts.put(HousingSourceType.ARCEP, arcep);
		}
		if (enedis != null) {
			counts.put(HousingSourceType.ENEDIS, enedis);
		}
		addresses.add(new Address("cle-" + label, label, shared, constructionIds, territoryIds, counts));
	}

	private HousingEvidence evidence() {
		return new HousingEvidence(constructions, addresses);
	}

	/** Bâtiment à cheval, sans proposition du tracé. */
	private List<HousingHypothesisDto> hypotheses(int total) {
		return distributor().hypotheses(group(total, 0.6, 0.4), evidence());
	}

	private HousingHypothesisDto only(int total) {
		List<HousingHypothesisDto> hypotheses = hypotheses(total);
		assertEquals(1, hypotheses.size());
		return hypotheses.getFirst();
	}

	private HousingHypothesisDto ign(int total) {
		return hypotheses(total).stream().filter(item -> item.origin() == HousingOrigin.IGN).findFirst().orElseThrow();
	}

	private static Map<UUID, Integer> parts(HousingHypothesisDto hypothesis) {
		return hypothesis.parts().stream().collect(Collectors.toMap(HousingPart::territoryId, HousingPart::housingCount));
	}

	private static HousingDistributor distributor() {
		return new HousingDistributor(TERRITORIES, Arrays.stream(HousingSourceType.values())
				.map(type -> new HousingSource(UUID.randomUUID(), type.name(), "T3", "", "", Instant.EPOCH)).toList(), 95);
	}

	private static HousingGroupPlacement group(Integer total, double west, double east) {
		HousingBuildings buildings = new HousingBuildings("g", total, true, null, false, 100);
		return new HousingGroupPlacement(buildings, HousingPlacement.SHARED,
				List.of(new HousingContact(buildings, WEST.id(), west * 100, 0), new HousingContact(buildings, EAST.id(), east * 100, 0)));
	}
}
