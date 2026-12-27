package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.dto.HousingReadingDto;
import com.teillet.territoire.dto.HousingReadingDto.ItemDto;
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
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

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
	 * @param problem     null si l'endroit est certain
	 */
	private record Place(UUID territoryId, String problem) {
		static final Place OUTSIDE = new Place(null, null);

		static Place unknown(String problem) {
			return new Place(null, problem);
		}

		boolean known() {
			return problem == null;
		}
	}

	/** @param doubt empêche une proposition, sans empêcher de situer les logements */
	private record Item(String label, Integer count, Place place, boolean shared, String doubt) {
		boolean counts() {
			return count != null && count > 0;
		}

		String problem() {
			return place.known() ? doubt : place.problem();
		}
	}

	/** @param gaps ce qui empêche d'en faire une proposition, total mis à part */
	private record Reading(HousingSourceType source, List<Item> items, List<String> gaps, HousingReliability reliability) {
		int total() {
			return items.stream().filter(Item::counts).mapToInt(Item::count).sum();
		}

		boolean silent() {
			return items.stream().allMatch(item -> item.count() == null);
		}

		/** Logements par territoire, sous la clé null hors de tout territoire. */
		Map<UUID, Integer> located(boolean withShared) {
			Map<UUID, Integer> located = new HashMap<>();
			items.stream().filter(Item::counts).filter(item -> item.place().known()).filter(item -> withShared || !item.shared())
					.forEach(item -> located.merge(item.place().territoryId(), item.count(), Integer::sum));
			return located;
		}
	}

	/** Répartition selon chaque source active, autre que la BDNB. */
	Map<HousingSourceType, HousingReadingDto> readings(HousingEvidence evidence) {
		Map<HousingSourceType, HousingReadingDto> result = new EnumMap<>(HousingSourceType.class);
		for (Reading reading : read(evidence)) {
			Map<UUID, Integer> located = reading.located(true);
			int total = reading.total();
			result.put(reading.source(), new HousingReadingDto(reading.silent() ? null : total, parts(located), outside(located),
					total - sum(located), reading.items().stream()
							.map(item -> new ItemDto(item.label(), item.count(), item.place().territoryId(), item.problem())).toList()));
		}
		return result;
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
			hypotheses.add(hypothesis(HousingOrigin.OUTLINE, null, total, parts, HousingReliability.HIGH, contradictions(null, parts, readings)));
		});
		for (Reading reading : readings) {
			Map<UUID, Integer> parts = reading.located(true);
			if (parts.isEmpty()) {
				continue;
			}
			List<String> conflicts = new ArrayList<>();
			if (reading.total() != total) {
				conflicts.add("Total différent : " + reading.total() + " d'après " + reading.source().getLabel() + " au lieu de " + total);
			}
			conflicts.addAll(reading.gaps());
			conflicts.addAll(contradictions(reading.source(), parts, readings));
			hypotheses.add(hypothesis(ORIGINS.get(reading.source()), sources.get(reading.source()).vintage(), total, parts,
					conflicts.isEmpty() ? reading.reliability() : HousingReliability.LOW, conflicts));
		}
		hypotheses.sort(Comparator.comparing(hypothesis -> !hypothesis.conflicts().isEmpty()));
		return hypotheses;
	}

	private HousingHypothesisDto hypothesis(HousingOrigin origin, String vintage, int total, Map<UUID, Integer> located,
											HousingReliability reliability, List<String> conflicts) {
		return new HousingHypothesisDto(origin, vintage, total, parts(located), outside(located), Math.max(0, total - sum(located)),
				reliability, conflicts);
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
			// Une adresse ou un objet partagé avec un autre bâtiment ne prouve rien sur celui-ci
			reading.located(false).forEach((territoryId, count) -> {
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

	private List<Reading> read(HousingEvidence evidence) {
		Map<String, Place> places = new HashMap<>();
		evidence.constructions().forEach(construction -> places.put(construction.id(), place(construction)));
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
		objects.forEach((cleabs, object) -> items.add(new Item(cleabs, object.housingCount(), common(placesByObject.get(cleabs)), object.shared(),
				object.shared() ? "correspond aussi à un autre bâtiment" : null)));
		List<String> gaps = new ArrayList<>();
		long unknown = unlinked + items.stream().filter(item -> item.count() == null).count();
		if (unknown > 0) {
			gaps.add(unknown > 1 ? unknown + " constructions sans nombre de logements" : "Une construction sans nombre de logements");
		}
		gaps.addAll(gaps(items));
		boolean certain = objects.values().stream().filter(object -> object.housingCount() != null && object.housingCount() > 0)
				.allMatch(object -> object.quality() != null && object.quality().matches("[AB].*"));
		return new Reading(HousingSourceType.IGN, items, gaps, certain ? HousingReliability.HIGH : HousingReliability.MEDIUM);
	}

	private Reading readAddresses(HousingSourceType source, List<Address> addresses, Map<String, Place> places) {
		List<Item> items = addresses.stream().map(address -> {
			Place place = place(address, places);
			String doubt = null;
			if (address.shared()) {
				doubt = "dessert aussi un autre bâtiment";
			} else if (place.known() && address.territoryIds().size() == 1 && !address.territoryIds().contains(place.territoryId())) {
				doubt = "entrée et construction dans deux territoires différents";
			}
			return new Item(Objects.requireNonNullElse(address.label(), address.key()), address.counts().get(source), place, address.shared(), doubt);
		}).toList();
		List<String> gaps = new ArrayList<>();
		if (source == HousingSourceType.ENEDIS) {
			gaps.add("Enedis ne compte que des compteurs, à partir de dix par adresse : à titre d'indice");
		}
		long absent = items.stream().filter(item -> item.count() == null).count();
		if (absent > 0) {
			gaps.add(absent > 1 ? absent + " adresses absentes de la source" : "Une adresse absente de la source");
		}
		gaps.addAll(gaps(items));
		return new Reading(source, items, gaps, HousingReliability.MEDIUM);
	}

	private static List<String> gaps(List<Item> items) {
		return items.stream().filter(Item::counts).filter(item -> item.problem() != null)
				.map(item -> item.label() + " (" + item.count() + ") : " + item.problem()).toList();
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
			return Place.unknown("construction coupée par une limite de territoire");
		}
		return place(coverages.getFirst().getKey());
	}

	/** Une adresse est dans le territoire de ses constructions ; si elles ne suffisent pas, dans celui de son point. */
	private Place place(Address address, Map<String, Place> places) {
		Set<Place> found = new HashSet<>();
		address.constructionIds().forEach(id -> found.add(places.get(id)));
		Place common = common(found);
		if (!common.known() && address.territoryIds().size() == 1 && territories.containsKey(address.territoryIds().iterator().next())) {
			return place(address.territoryIds().iterator().next());
		}
		return common;
	}

	private Place place(UUID territoryId) {
		return territories.get(territoryId).business() ? Place.unknown("dans une zone d'activités") : new Place(territoryId, null);
	}

	private static Place common(Set<Place> places) {
		return switch (places.size()) {
			case 0 -> Place.unknown("ne se rattache à aucune construction");
			case 1 -> places.iterator().next();
			default -> Place.unknown("dans plusieurs territoires");
		};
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
