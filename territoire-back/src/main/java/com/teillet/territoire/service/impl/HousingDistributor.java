package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingBreakdownDto;
import com.teillet.territoire.dto.HousingBreakdownDto.AddressDto;
import com.teillet.territoire.dto.HousingBreakdownDto.ConstructionDto;
import com.teillet.territoire.dto.HousingBreakdownDto.YearDto;
import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.dto.HousingHypothesisDto.ConditionDto;
import com.teillet.territoire.dto.HousingReadingDto;
import com.teillet.territoire.enums.HousingCondition;
import com.teillet.territoire.enums.HousingInsight;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingEvidence;
import com.teillet.territoire.record.HousingEvidence.Address;
import com.teillet.territoire.record.HousingEvidence.Construction;
import com.teillet.territoire.record.HousingEvidence.IgnObject;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.record.HousingSource;
import com.teillet.territoire.record.HousingTerritory;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Propositions de répartition, sans base de données : toujours à valider à la main, jamais appliquées seules. Une source ne
 * donne une proposition que si son total est exact, si tout ce qu'elle compte se situe dans un seul territoire et si
 * aucune autre ne la contredit ; sinon c'est une hypothèse, avec ses motifs. Rien n'est partagé selon les surfaces.
 */
final class HousingDistributor {
	/** Écart admis entre deux sources pour un même territoire : l'Arcep compte aussi les locaux professionnels. */
	private static final double TOLERANCE = 0.05;
	private static final Map<HousingSourceType, HousingOrigin> ORIGINS = Map.of(HousingSourceType.IGN, HousingOrigin.IGN,
			HousingSourceType.ARCEP, HousingOrigin.ARCEP, HousingSourceType.ENEDIS, HousingOrigin.ENEDIS);

	private static final String SHARED_OBJECT = "correspond aussi à un autre bâtiment";
	private static final String SHARED_ADDRESS = "dessert aussi un autre bâtiment";

	private final Map<UUID, HousingTerritory> territories;
	private final Map<HousingSourceType, HousingSource> sources;
	private final double threshold;

	/** @param sources sources actives ; une source absente ne dit rien, et ne contredit donc rien */
	HousingDistributor(Map<UUID, HousingTerritory> territories, List<HousingSource> sources, int coveragePercent) {
		this.territories = territories;
		this.sources = new EnumMap<>(HousingSourceType.class);
		sources.forEach(source -> this.sources.put(HousingSourceType.valueOf(source.source()), source));
		this.threshold = coveragePercent / 100.0;
	}

	/**
	 * Où se trouvent des logements.
	 *
	 * @param territoryId null hors de tout territoire, ou avec un problème
	 * @param problem     pourquoi ils ne peuvent pas être situés, null s'ils le sont
	 * @param doubt       situés, mais pas avec assez de certitude pour une proposition ni pour contredire une autre source
	 */
	private record Place(UUID territoryId, String problem, String doubt) {
		static final Place OUTSIDE = new Place(null, null, null);

		static Place unknown(String problem) {
			return new Place(null, problem, null);
		}

		boolean known() {
			return problem == null;
		}

		List<String> notes() {
			return Stream.of(problem, doubt).filter(Objects::nonNull).toList();
		}
	}

	/** @param doubt autre raison de ne pas proposer, sans remettre en cause l'endroit */
	private record Item(String label, Integer count, Place place, boolean shared, String doubt) {
		boolean counts() {
			return count != null && count > 0;
		}
	}

	/** @param problems ce qui empêche d'en faire une proposition, total et autres sources mis à part */
	private record Reading(HousingSourceType source, List<Item> items, Map<HousingCondition, List<String>> problems, HousingReliability reliability) {
		int total() {
			return items.stream().filter(Item::counts).mapToInt(Item::count).sum();
		}

		boolean silent() {
			return items.stream().allMatch(item -> item.count() == null);
		}

		/** Logements par territoire, sous la clé null hors de tout territoire ; {@code certain} : ce qui peut contredire une autre source. */
		Map<UUID, Integer> located(boolean certain) {
			Map<UUID, Integer> located = new HashMap<>();
			// Une adresse ou un objet partagé avec un autre bâtiment ne prouve rien sur celui-ci
			items.stream().filter(Item::counts).filter(item -> item.place().known())
					.filter(item -> !certain || !item.shared() && item.place().doubt() == null)
					.forEach(item -> located.merge(item.place().territoryId(), item.count(), Integer::sum));
			return located;
		}
	}

	/** Répartition selon chaque source active, autre que la BDNB. */
	Map<HousingSourceType, HousingReadingDto> readings(HousingEvidence evidence) {
		Map<HousingSourceType, HousingReadingDto> result = new EnumMap<>(HousingSourceType.class);
		for (Reading reading : read(evidence)) {
			Map<UUID, Integer> located = reading.located(false);
			int total = reading.total();
			result.put(reading.source(), new HousingReadingDto(reading.silent() ? null : total, parts(located), outside(located), total - sum(located)));
		}
		return result;
	}

	/** @param history compteurs d'Enedis par adresse */
	HousingBreakdownDto breakdown(HousingEvidence evidence, Map<String, List<YearDto>> history) {
		Map<String, Place> places = places(evidence);
		Map<String, Long> uses = evidence.constructions().stream().flatMap(construction -> construction.ignObjects().stream())
				.collect(Collectors.groupingBy(IgnObject::cleabs, Collectors.counting()));
		List<ConstructionDto> constructions = evidence.constructions().stream().map(construction -> {
			List<Integer> counts = construction.ignObjects().stream().map(IgnObject::housingCount).filter(Objects::nonNull).toList();
			List<String> notes = new ArrayList<>(places.get(construction.id()).notes());
			if (construction.ignObjects().stream().anyMatch(IgnObject::shared)) {
				notes.add(SHARED_OBJECT);
			}
			if (construction.ignObjects().stream().anyMatch(object -> uses.get(object.cleabs()) > 1)) {
				notes.add("même bâtiment qu'une autre construction pour l'IGN, compté une seule fois");
			}
			return new ConstructionDto(construction.id(),
					evidence.addresses().stream().filter(address -> address.constructionIds().contains(construction.id())).map(HousingDistributor::label).toList(),
					counts.isEmpty() ? null : counts.stream().mapToInt(Integer::intValue).sum(), name(places.get(construction.id())),
					construction.height(), construction.fictiveHeight(), notes);
		}).sorted(Comparator.comparing(ConstructionDto::housingCount, Comparator.nullsLast(Comparator.reverseOrder()))).toList();
		List<AddressDto> addresses = evidence.addresses().stream().map(address -> {
			Item item = item(address, null, places);
			List<String> notes = new ArrayList<>(item.place().notes());
			if (item.shared()) {
				notes.add(SHARED_ADDRESS);
			}
			if (item.doubt() != null) {
				notes.add(item.doubt());
			}
			return new AddressDto(item.label(), address.counts().get(HousingSourceType.ARCEP), address.counts().get(HousingSourceType.ENEDIS),
					name(item.place()), notes, history.getOrDefault(address.key(), List.of()));
		}).toList();
		return new HousingBreakdownDto(constructions, addresses);
	}

	private String name(Place place) {
		if (!place.known()) {
			return null;
		}
		return place.territoryId() == null ? "Hors territoire" : territories.get(place.territoryId()).name();
	}

	Set<HousingInsight> insights(HousingEvidence evidence, List<HousingHypothesisDto> hypotheses) {
		Set<HousingInsight> insights = EnumSet.noneOf(HousingInsight.class);
		for (HousingHypothesisDto hypothesis : hypotheses) {
			insights.add(hypothesis.proposal() ? HousingInsight.PROPOSAL : HousingInsight.HYPOTHESIS);
			if (hypothesis.conditions().stream().anyMatch(item -> item.condition() == HousingCondition.AGREEMENT && !item.problems().isEmpty())) {
				insights.add(HousingInsight.CONTRADICTION);
			}
		}
		if (read(evidence).stream().allMatch(Reading::silent)) {
			insights.add(HousingInsight.NO_DATA);
		} else if (hypotheses.isEmpty()) {
			insights.add(HousingInsight.UNLOCATED);
		}
		return insights;
	}

	/** Propositions d'abord, puis hypothèses ; chacune du total du bâtiment. */
	List<HousingHypothesisDto> hypotheses(HousingGroupPlacement group, HousingEvidence evidence) {
		Integer total = group.sourceTotal();
		if (total == null || total == 0) {
			return List.of();
		}
		List<Reading> readings = read(evidence);
		List<HousingHypothesisDto> hypotheses = new ArrayList<>();
		outline(group).ifPresent(territoryId -> {
			// Pas Map.of : la clé null (hors territoire) y est cherchée
			Map<UUID, Integer> parts = new HashMap<>(Map.of(territoryId, total));
			Map<HousingCondition, List<String>> problems = new EnumMap<>(HousingCondition.class);
			problems.put(HousingCondition.LOCATED, List.of());
			problems.put(HousingCondition.AGREEMENT, contradictions(null, parts, readings));
			hypotheses.add(hypothesis(HousingOrigin.OUTLINE, null, total, parts, HousingReliability.HIGH, problems));
		});
		for (Reading reading : readings) {
			Map<UUID, Integer> parts = reading.located(false);
			if (parts.isEmpty()) {
				continue;
			}
			Map<HousingCondition, List<String>> problems = new EnumMap<>(reading.problems());
			problems.put(HousingCondition.TOTAL, reading.total() == total ? List.of()
					: List.of(reading.total() + " d'après " + reading.source().getLabel() + " au lieu de " + total));
			problems.put(HousingCondition.AGREEMENT, contradictions(reading.source(), parts, readings));
			hypotheses.add(hypothesis(ORIGINS.get(reading.source()), sources.get(reading.source()).vintage(), total, parts, reading.reliability(), problems));
		}
		hypotheses.sort(Comparator.comparing(hypothesis -> !hypothesis.proposal()));
		return hypotheses;
	}

	private HousingHypothesisDto hypothesis(HousingOrigin origin, String vintage, int total, Map<UUID, Integer> located,
											HousingReliability reliability, Map<HousingCondition, List<String>> problems) {
		boolean proposal = problems.values().stream().allMatch(List::isEmpty);
		return new HousingHypothesisDto(origin, vintage, total, parts(located), outside(located), Math.max(0, total - sum(located)),
				proposal ? reliability : HousingReliability.LOW, proposal,
				problems.entrySet().stream().map(entry -> new ConditionDto(entry.getKey(), entry.getValue())).toList());
	}

	/** Territoire d'un bâtiment au seuil, et qui ne déborde chez aucun voisin de plus que ce que le seuil tolère. */
	private Optional<UUID> outline(HousingGroupPlacement group) {
		List<HousingContact> claims = group.contacts().stream().filter(HousingContact::overlaps)
				.filter(contact -> HousingCorrector.accepts(territories.get(contact.territoryId()))).toList();
		if (claims.size() < 2 || claims.getFirst().coverage() < threshold
				|| claims.stream().skip(1).anyMatch(contact -> contact.coverage() > 1 - threshold)) {
			return Optional.empty();
		}
		return Optional.of(claims.getFirst().territoryId());
	}

	/** Une source partielle ne contredit pas par ce qui lui manque, seulement par ce qu'elle situe ailleurs ou en trop. */
	private List<String> contradictions(HousingSourceType proposing, Map<UUID, Integer> parts, List<Reading> readings) {
		List<String> conflicts = new ArrayList<>();
		for (Reading reading : readings) {
			if (reading.source() == proposing) {
				continue;
			}
			reading.located(true).forEach((territoryId, count) -> {
				int part = parts.getOrDefault(territoryId, 0);
				if (part == 0 || count > part + Math.max(1, part * TOLERANCE)) {
					String where = territoryId == null ? "hors territoire" : "dans " + territories.get(territoryId).name();
					conflicts.add(reading.source().getLabel() + " situe " + count + " logement" + (count > 1 ? "s " : " ") + where
							+ (part == 0 ? "" : " au lieu de " + part));
				}
			});
		}
		return conflicts.stream().sorted().toList();
	}

	private Map<String, Place> places(HousingEvidence evidence) {
		return evidence.constructions().stream().collect(Collectors.toMap(Construction::id, this::place));
	}

	private List<Reading> read(HousingEvidence evidence) {
		Map<String, Place> places = places(evidence);
		List<Reading> readings = new ArrayList<>();
		if (sources.containsKey(HousingSourceType.IGN)) {
			readings.add(readIgn(evidence.constructions(), places));
		}
		for (HousingSourceType source : List.of(HousingSourceType.ARCEP, HousingSourceType.ENEDIS)) {
			if (sources.containsKey(source)) {
				readings.add(readAddresses(source, evidence.addresses(), places));
			}
		}
		return readings;
	}

	private Reading readIgn(List<Construction> constructions, Map<String, Place> places) {
		Map<String, IgnObject> objects = new TreeMap<>();
		Map<String, Set<Place>> placesByObject = new HashMap<>();
		int unlinked = 0;
		for (Construction construction : constructions) {
			if (construction.ignObjects().isEmpty()) {
				unlinked++;
			}
			for (IgnObject object : construction.ignObjects()) {
				objects.put(object.cleabs(), object);
				placesByObject.computeIfAbsent(object.cleabs(), key -> new HashSet<>()).add(places.get(construction.id()));
			}
		}
		List<Item> items = new ArrayList<>();
		// Un objet réparti sur plusieurs constructions n'est compté qu'une fois
		objects.forEach((cleabs, object) -> items.add(new Item(cleabs, object.housingCount(), common(placesByObject.get(cleabs)), object.shared(), null)));
		long unknown = unlinked + items.stream().filter(item -> item.count() == null).count();
		Map<HousingCondition, List<String>> problems = problems(items, SHARED_OBJECT);
		problems.put(HousingCondition.COMPLETE, unknown == 0 ? List.of()
				: List.of(unknown > 1 ? unknown + " constructions sans nombre de logements" : "Une construction sans nombre de logements"));
		boolean certain = objects.values().stream().filter(object -> object.housingCount() != null && object.housingCount() > 0)
				.allMatch(object -> object.quality() != null && object.quality().matches("[AB].*"));
		return new Reading(HousingSourceType.IGN, items, problems, certain ? HousingReliability.HIGH : HousingReliability.MEDIUM);
	}

	private Reading readAddresses(HousingSourceType source, List<Address> addresses, Map<String, Place> places) {
		List<Item> items = addresses.stream().map(address -> item(address, source, places)).toList();
		Map<HousingCondition, List<String>> problems = problems(items, SHARED_ADDRESS);
		if (source == HousingSourceType.ENEDIS) {
			problems.put(HousingCondition.PROPOSABLE, List.of("Enedis ne compte que des compteurs, à partir de dix par adresse : un indice"));
		}
		long absent = items.stream().filter(item -> item.count() == null).count();
		problems.put(HousingCondition.COMPLETE, absent == 0 ? List.of()
				: List.of(absent > 1 ? absent + " adresses absentes de la source" : "Une adresse absente de la source"));
		return new Reading(source, items, problems, HousingReliability.MEDIUM);
	}

	/** @param source null pour situer l'adresse sans la compter */
	private Item item(Address address, HousingSourceType source, Map<String, Place> places) {
		Place place = place(address, places);
		boolean elsewhere = place.known() && address.territoryIds().size() == 1 && !address.territoryIds().contains(place.territoryId());
		return new Item(label(address), source == null ? null : address.counts().get(source), place, address.shared(),
				elsewhere ? "entrée et construction dans deux territoires différents" : null);
	}

	private static String label(Address address) {
		return Objects.requireNonNullElse(address.label(), address.key());
	}

	private static Map<HousingCondition, List<String>> problems(List<Item> items, String shared) {
		Map<HousingCondition, List<String>> problems = new EnumMap<>(HousingCondition.class);
		List<Item> counted = items.stream().filter(Item::counts).toList();
		problems.put(HousingCondition.LOCATED, counted.stream()
				.flatMap(item -> Stream.concat(item.place().notes().stream(), Stream.ofNullable(item.doubt())).map(note -> describe(item, note))).toList());
		problems.put(HousingCondition.OWN, counted.stream().filter(Item::shared).map(item -> describe(item, shared)).toList());
		return problems;
	}

	private static String describe(Item item, String note) {
		return item.label() + " (" + item.count() + ") : " + note;
	}

	private Place place(Construction construction) {
		if (construction.fictiveGeometry()) {
			return Place.unknown("emprise fictive");
		}
		List<Map.Entry<UUID, Double>> coverages = construction.coverages().entrySet().stream()
				.filter(coverage -> territories.containsKey(coverage.getKey()))
				.sorted(Map.Entry.<UUID, Double>comparingByValue().reversed()).toList();
		if (coverages.isEmpty()) {
			return Place.OUTSIDE;
		}
		if (coverages.getFirst().getValue() < threshold || coverages.stream().skip(1).anyMatch(other -> other.getValue() > 1 - threshold)) {
			// Seulement en partie hors de tout territoire : c'est sans doute celui-là, sans certitude
			UUID only = coverages.getFirst().getKey();
			return coverages.size() == 1 && !territories.get(only).business()
					? new Place(only, null, "construction à " + (int) Math.floor(coverages.getFirst().getValue() * 100) + " % dans le seul territoire qu'elle touche")
					: Place.unknown("construction coupée par une limite de territoire");
		}
		return place(coverages.getFirst().getKey());
	}

	/** Une adresse est dans le territoire de ses constructions ; si elles ne suffisent pas, dans celui de son point. */
	private Place place(Address address, Map<String, Place> places) {
		Set<Place> found = new HashSet<>();
		address.constructionIds().forEach(id -> found.add(places.get(id)));
		Place common = common(found);
		if ((!common.known() || common.doubt() != null) && address.territoryIds().size() == 1 && territories.containsKey(address.territoryIds().iterator().next())) {
			return place(address.territoryIds().iterator().next());
		}
		return common;
	}

	private Place place(UUID territoryId) {
		return territories.get(territoryId).business() ? Place.unknown("dans une zone d'activités") : new Place(territoryId, null, null);
	}

	/** Un seul endroit pour toutes ces constructions ; certain seulement s'il l'est pour chacune. */
	private static Place common(Set<Place> places) {
		if (places.isEmpty()) {
			return Place.unknown("ne se rattache à aucune construction");
		}
		if (places.size() == 1) {
			return places.iterator().next();
		}
		Set<UUID> found = places.stream().map(Place::territoryId).filter(Objects::nonNull).collect(Collectors.toSet());
		return found.size() == 1 && places.stream().allMatch(Place::known)
				? new Place(found.iterator().next(), null, "une partie de ses constructions est hors de ce territoire")
				: Place.unknown("dans plusieurs territoires");
	}

	private List<HousingPart> parts(Map<UUID, Integer> located) {
		return located.entrySet().stream().filter(part -> part.getKey() != null)
				.map(part -> new HousingPart(part.getKey(), territories.get(part.getKey()).name(), part.getValue()))
				.sorted(Comparator.comparingInt(HousingPart::housingCount).reversed().thenComparing(HousingPart::territoryName)).toList();
	}

	private static int outside(Map<UUID, Integer> located) {
		return located.getOrDefault(null, 0);
	}

	private static int sum(Map<UUID, Integer> located) {
		return located.values().stream().mapToInt(Integer::intValue).sum();
	}
}
