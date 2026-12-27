package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.BlockDto;
import com.teillet.territoire.dto.HousingBreakdownDto;
import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingCorrectionDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDetailDto;
import com.teillet.territoire.dto.HousingGroupDetailDto.NeighbourDto;
import com.teillet.territoire.dto.HousingGroupDetailDto.SourceValueDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingGroupDto.GroupTerritoryDto;
import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.dto.HousingPreviewDto;
import com.teillet.territoire.dto.HousingPreviewRequestDto;
import com.teillet.territoire.dto.HousingReadingDto;
import com.teillet.territoire.dto.HousingSettingsDto;
import com.teillet.territoire.dto.HousingSourceStatusDto;
import com.teillet.territoire.dto.HousingSourceDto;
import com.teillet.territoire.dto.HousingSuspendedDto;
import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingInsight;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingReview;
import com.teillet.territoire.enums.HousingSourceState;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.exception.NotFoundException;
import com.teillet.territoire.record.HousingBuildings;
import com.teillet.territoire.record.HousingContact;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingEvidence;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.record.HousingSource;
import com.teillet.territoire.record.HousingTerritory;
import com.teillet.territoire.repository.HousingCorrectionRepository;
import com.teillet.territoire.repository.HousingEstimateRepository;
import com.teillet.territoire.repository.HousingEstimateRepository.FarTotals;
import com.teillet.territoire.repository.HousingEstimateRepository.LoadedImport;
import com.teillet.territoire.repository.HousingEvidenceRepository;
import com.teillet.territoire.service.IHousingEstimateService;
import com.teillet.territoire.service.ISettingService;
import com.teillet.territoire.utils.GeoJsonUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.locationtech.jts.geom.Polygon;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Le dernier calcul est gardé en mémoire tant que rien de ce dont il dépend n'a changé (données, pâtés, villes,
 * réglages, corrections) : ces éléments, relus à chaque demande, lui servent de clé. Rien à invalider ailleurs.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class HousingEstimateService implements IHousingEstimateService {
	static final int FAR_PAGE_SIZE = 50;
	/** Territoires montrés autour d'un bâtiment, pour pouvoir lui en attribuer un qui ne le touche pas. */
	private static final int NEIGHBOUR_METERS = 200;
	/** Au-delà, l'aperçu d'un pâté est refusé : des milliers de bâtiments à renvoyer à chaque point posé. */
	private static final double PREVIEW_MAX_SQUARE_KM = 4;
	private static final int PREVIEW_MAX_POINTS = 1000;
	private static final double KM_PER_DEGREE = 111.32;
	private static final Set<HousingPlacement> TO_DISTRIBUTE = EnumSet.of(HousingPlacement.SHARED, HousingPlacement.OVERFLOW);
	private static final Set<HousingOrigin> SOURCED = EnumSet.of(HousingOrigin.IGN, HousingOrigin.ARCEP);
	private static final Comparator<HousingBuildings> LARGEST_FIRST = Comparator
			.comparing(HousingBuildings::housingCount, Comparator.nullsLast(Comparator.reverseOrder()))
			.thenComparing(HousingBuildings::id);

	private final HousingEstimateRepository repository;
	private final HousingEvidenceRepository evidenceRepository;
	private final HousingCorrectionRepository correctionRepository;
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
				.filter(group -> HousingEstimator.concerned(group).contains(territoryId))
				.toList())).orElse(List.of());
	}

	@Override
	public List<HousingGroupDto> getGroups(Collection<String> ids) {
		HousingEstimates estimates = getEstimates();
		return toGroups(estimates, placements(estimates, ids));
	}

	@Override
	public HousingControlDto getControl() {
		return estimates().map(estimates -> {
			List<HousingGroupDto> groups = toGroups(estimates, estimates.groups().values().stream()
					.filter(group -> group.correction() != null || group.buildings().hasHousing()
							&& (group.placement() != HousingPlacement.ASSIGNED || touchesBusiness(group, estimates)))
					.toList());
			return new HousingControlDto(toOverview(estimates, total -> true),
					// Aussi celles qu'une correction n'a réparties qu'en partie
					groups.stream().filter(group -> group.placement() == HousingPlacement.SHARED && hasHousing(group)
							|| group.placement() == HousingPlacement.DISTRIBUTED && group.correction().remainder() > 0).toList(),
					withPlacement(groups, HousingPlacement.OVERFLOW),
					withPlacement(groups, HousingPlacement.NEARBY),
					// Aussi ceux qui ne sont qu'en partie dans la zone d'activités
					groups.stream().filter(group -> group.placement() != HousingPlacement.EXCLUDED && hasHousing(group))
							.filter(group -> group.territories().stream().anyMatch(GroupTerritoryDto::business)).toList(),
					groups.stream().filter(group -> group.correction() != null).toList(),
					groups.stream().filter(group -> group.correction() != null && !group.correction().reviews().isEmpty()).toList(),
					suspended(estimates));
		}).orElseGet(() -> new HousingControlDto(getOverview(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of()));
	}

	private static boolean hasHousing(HousingGroupDto group) {
		return group.housingCount() != null && group.housingCount() > 0;
	}

	private List<HousingSuspendedDto> suspended(HousingEstimates estimates) {
		UUID importId = estimates.source().importId();
		return estimates.suspended().stream().map(correction -> {
			List<String> ids = correctionRepository.findCandidates(importId, correction.id());
			Map<String, HousingGroupDto> candidates = toGroups(estimates, placements(estimates, ids)).stream()
					.collect(Collectors.toMap(HousingGroupDto::id, Function.identity()));
			return new HousingSuspendedDto(correction.groupId(), correction.label(), HousingCorrectionDto.of(correction),
					ids.stream().map(candidates::get).toList());
		}).toList();
	}

	@Override
	public HousingGroupDetailDto getGroup(String groupId) {
		HousingEstimates estimates = getEstimates();
		HousingSource source = estimates.source();
		HousingGroupPlacement group = getPlacement(groupId);
		List<NeighbourDto> neighbours = repository.findNeighbours(source.importId(), groupId, NEIGHBOUR_METERS).stream()
				.filter(neighbour -> estimates.territories().containsKey(neighbour.territoryId())).map(neighbour -> {
					HousingTerritory territory = estimates.territories().get(neighbour.territoryId());
					return new NeighbourDto(territory.id(), territory.name(), territory.city(), territory.business(),
							percent(neighbour.coverage()), Math.round(neighbour.distance()), neighbour.geometry());
				}).toList();
		HousingDistributor distributor = distributor(estimates);
		HousingEvidence evidence = evidence(estimates.sources(), List.of(groupId)).get(groupId);
		return new HousingGroupDetailDto(toGroups(estimates, List.of(group)).getFirst(), repository.findGeometry(source.importId(), groupId),
				repository.findShapes(source.importId(), groupId), neighbours, sourceValues(estimates, group, distributor.readings(evidence)), distributor.hypotheses(group, evidence),
				distributor.breakdown(evidence, history(estimates, groupId)),
				correctionRepository.findHistory(groupId).stream().map(HousingCorrectionDto::of).toList());
	}

	private static List<SourceValueDto> sourceValues(HousingEstimates estimates, HousingGroupPlacement group,
													 Map<HousingSourceType, HousingReadingDto> readings) {
		return Arrays.stream(HousingSourceType.values()).map(type -> {
			HousingReadingDto reading = readings.get(type);
			Integer total = type == HousingSourceType.BDNB ? group.sourceTotal() : reading == null ? null : reading.total();
			return estimates.sources().stream().filter(source -> source.source().equals(type.name())).findFirst()
					.map(source -> new SourceValueDto(type, type.getLabel(), source.vintage(), source.loadedAt(), total, reading))
					.orElseGet(() -> new SourceValueDto(type, type.getLabel(), null, null, null, null));
		}).toList();
	}

	private Map<String, List<HousingBreakdownDto.YearDto>> history(HousingEstimates estimates, String groupId) {
		return estimates.sources().stream().filter(source -> source.source().equals(HousingSourceType.ENEDIS.name())).findFirst()
				.map(source -> evidenceRepository.findHistory(estimates.source().importId(), source.importId(), groupId)).orElse(Map.of());
	}

	@Override
	public List<HousingSourceStatusDto> getSources() {
		List<LoadedImport> imports = repository.findImports();
		return Arrays.stream(HousingSourceType.values()).map(type -> {
			List<LoadedImport> loaded = imports.stream().filter(item -> item.source().equals(type.name())).toList();
			if (loaded.isEmpty()) {
				return new HousingSourceStatusDto(type, type.getLabel(), HousingSourceState.MISSING, null, null, null, null, null, null);
			}
			Optional<LoadedImport> active = loaded.stream().filter(LoadedImport::active).findFirst();
			// Du plus récent au plus ancien
			LoadedImport shown = active.orElse(loaded.getFirst());
			HousingSourceState state = active.isEmpty() ? HousingSourceState.LOADED
					: shown.readerVersion() < type.getReaderVersion() ? HousingSourceState.OUTDATED : HousingSourceState.ACTIVE;
			return new HousingSourceStatusDto(type, type.getLabel(), state, shown.vintage(), shown.loadedAt(), shown.perimeter(),
					shown.records(), shown.rejects(), shown.equals(loaded.getFirst()) ? null : loaded.getFirst().vintage());
		}).toList();
	}

	@Override
	public List<HousingHypothesisDto> getHypotheses(HousingGroupPlacement group) {
		HousingEstimates estimates = getEstimates();
		String id = group.buildings().id();
		return distributor(estimates).hypotheses(group, evidence(estimates.sources(), List.of(id)).get(id));
	}

	private static HousingDistributor distributor(HousingEstimates estimates) {
		return new HousingDistributor(estimates.territories(), estimates.sources(), estimates.coveragePercent());
	}

	private Map<String, HousingEvidence> evidence(List<HousingSource> sources, Collection<String> groupIds) {
		Map<HousingSourceType, UUID> imports = sources.stream()
				.collect(Collectors.toMap(source -> HousingSourceType.valueOf(source.source()), HousingSource::importId));
		return evidenceRepository.find(imports.remove(HousingSourceType.BDNB), imports, groupIds);
	}

	@Override
	public HousingEstimates getEstimates() {
		return estimates().orElseThrow(() -> new NotFoundException("L'estimation des logements est désactivée ou sans données"));
	}

	@Override
	public HousingGroupPlacement getPlacement(String groupId) {
		return placements(getEstimates(), List.of(groupId)).stream().findFirst()
				.orElseThrow(() -> new NotFoundException("Bâtiment introuvable dans les données actuelles"));
	}

	private List<HousingGroupPlacement> placements(HousingEstimates estimates, Collection<String> ids) {
		List<String> missing = ids.stream().filter(id -> !estimates.groups().containsKey(id)).toList();
		return Stream.concat(ids.stream().map(estimates.groups()::get).filter(Objects::nonNull),
				repository.findGroups(estimates.source().importId(), missing).stream().map(HousingEstimateService::far)).toList();
	}

	private static HousingGroupPlacement far(HousingBuildings buildings) {
		return new HousingGroupPlacement(buildings, HousingPlacement.FAR, List.of());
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
					.stream().map(HousingEstimateService::far).toList();
			return new HousingFarPageDto(totals.buildings(), totals.housing(), index, FAR_PAGE_SIZE, toGroups(estimates, groups));
		}).orElseGet(() -> new HousingFarPageDto(0, 0, index, FAR_PAGE_SIZE, List.of()));
	}

	/** Vide si l'estimation est désactivée ou sans données actives. Un seul calcul à la fois. */
	private synchronized Optional<HousingEstimates> estimates() {
		HousingSettingsDto settings = settingService.getHousingSettings();
		if (!settings.getEnabled()) {
			return Optional.empty();
		}
		List<HousingSource> sources = repository.findActiveSources();
		Optional<HousingSource> source = sources.stream().filter(item -> item.source().equals(HousingSourceType.BDNB.name())).findFirst();
		if (source.isEmpty()) {
			return Optional.empty();
		}
		CacheKey key = new CacheKey(source.get(), sources, repository.findTerritories(), settings.getCoveragePercent(), settings.getNearbyMeters(),
				correctionRepository.findActive());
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
		HousingDistributor distributor = new HousingDistributor(territories, key.sources(), key.coveragePercent());
		Map<String, HousingEvidence> evidence = evidence(groups, key);
		Map<String, List<HousingHypothesisDto>> hypotheses = evidence.entrySet().stream()
				.collect(Collectors.toMap(Map.Entry::getKey, entry -> distributor.hypotheses(groups.get(entry.getKey()), entry.getValue())));
		List<HousingCorrection> suspended = correct(groups, key, territories, hypotheses);
		Map<String, Set<HousingInsight>> insights = hypotheses.entrySet().stream()
				.collect(Collectors.toMap(Map.Entry::getKey, entry -> distributor.insights(evidence.get(entry.getKey()), entry.getValue())));
		List<TerritoryHousingDto> totals = HousingEstimator.totals(key.territories(), groups.values());
		log.info("Logements estimés pour {} territoires en {} ms", totals.size(), (System.nanoTime() - start) / 1_000_000);
		return new HousingEstimates(key.source(), Instant.now(), key.coveragePercent(), key.nearbyMeters(), territories, totals, contacts, groups,
				suspended, key.sources(), insights);
	}

	/** Pour les bâtiments à répartir ou corrigés. */
	private Map<String, HousingEvidence> evidence(Map<String, HousingGroupPlacement> groups, CacheKey key) {
		Set<String> ids = key.corrections().stream().map(HousingCorrection::groupId).filter(groups::containsKey).collect(Collectors.toSet());
		groups.values().stream().filter(group -> TO_DISTRIBUTE.contains(group.placement()) && group.buildings().hasHousing())
				.forEach(group -> ids.add(group.buildings().id()));
		return evidence(key.sources(), ids);
	}

	/** La source dont vient cette répartition en donne une autre aujourd'hui ; si elle n'est plus chargée, on n'en sait rien. */
	private static boolean sourceChanged(HousingCorrection correction, List<HousingHypothesisDto> hypotheses) {
		return hypotheses.stream().filter(hypothesis -> hypothesis.origin() == correction.origin())
				.anyMatch(hypothesis -> !counts(hypothesis.parts()).equals(counts(correction.parts())) || hypothesis.outside() != correction.outside());
	}

	private static Map<UUID, Integer> counts(List<HousingPart> parts) {
		return parts.stream().collect(Collectors.toMap(HousingPart::territoryId, HousingPart::housingCount));
	}

	/** Applique les corrections aux bâtiments ; rend celles dont le bâtiment n'est plus dans la source. */
	private List<HousingCorrection> correct(Map<String, HousingGroupPlacement> groups, CacheKey key, Map<UUID, HousingTerritory> territories,
											Map<String, List<HousingHypothesisDto>> hypotheses) {
		if (key.corrections().isEmpty()) {
			return List.of();
		}
		UUID importId = key.source().importId();
		repository.findGroups(importId, key.corrections().stream().map(HousingCorrection::groupId).filter(id -> !groups.containsKey(id)).toList())
				.forEach(buildings -> groups.put(buildings.id(), far(buildings)));
		Set<String> changedShapes = correctionRepository.findChangedShapes(importId);
		List<HousingCorrection> suspended = new ArrayList<>();
		for (HousingCorrection correction : key.corrections()) {
			HousingGroupPlacement group = groups.get(correction.groupId());
			if (group == null) {
				suspended.add(correction);
			} else {
				Set<HousingReview> detected = EnumSet.noneOf(HousingReview.class);
				if (changedShapes.contains(correction.groupId())) {
					detected.add(HousingReview.SHAPE_CHANGED);
				}
				if (SOURCED.contains(correction.origin()) && sourceChanged(correction, hypotheses.getOrDefault(correction.groupId(), List.of()))) {
					detected.add(HousingReview.SOURCE_CHANGED);
				}
				groups.put(correction.groupId(), HousingCorrector.apply(group, correction, territories, detected));
			}
		}
		return suspended;
	}

	@Override
	public Optional<HousingPreviewDto> preview(UUID territoryId, HousingPreviewRequestDto request) {
		return estimates().map(estimates -> preview(estimates, territoryId, request));
	}

	private HousingPreviewDto preview(HousingEstimates estimates, UUID territoryId, HousingPreviewRequestDto request) {
		if ((request.coordinates() == null) == (request.removedBlockId() == null)) {
			throw new IllegalArgumentException("Indiquez un pâté à ajouter ou un pâté à retirer");
		}
		HousingTerritory territory = estimates.territories().get(territoryId);
		if (territory == null) {
			throw new NotFoundException("Territoire introuvable");
		}
		if (request.removedBlockId() != null && !List.of(territory.blocks().split(",")).contains(request.removedBlockId().toString())) {
			throw new NotFoundException("Pâté introuvable dans ce territoire");
		}
		UUID importId = estimates.source().importId();
		HousingPreview preview = HousingPreview.of(estimates, territoryId,
				repository.findContacts(importId, estimates.nearbyMeters(), territoryId, drawn(request), request.removedBlockId()));
		return preview.toDto(repository.findGeometries(importId, preview.changedIds()));
	}

	private static Polygon drawn(HousingPreviewRequestDto request) {
		if (request.coordinates() == null) {
			return null;
		}
		BlockDto block = new BlockDto();
		block.setCoordinates(request.coordinates());
		Polygon polygon = GeoJsonUtils.convertGeoJsonToPolygon(block);
		double squareKm = polygon.getArea() * KM_PER_DEGREE * KM_PER_DEGREE * Math.cos(Math.toRadians(polygon.getCoordinate().y));
		if (squareKm > PREVIEW_MAX_SQUARE_KM || polygon.getNumPoints() > PREVIEW_MAX_POINTS) {
			throw new IllegalArgumentException("Pâté trop grand ou trop détaillé pour estimer ses logements");
		}
		return polygon;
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
					group.contacts().stream().map(contact -> toTerritory(contact, estimates.territories().get(contact.territoryId()))).toList(),
					HousingCorrectionDto.of(group.correction()), estimates.insights().getOrDefault(buildings.id(), Set.of()));
		}).toList();
	}

	private static GroupTerritoryDto toTerritory(HousingContact contact, HousingTerritory territory) {
		return new GroupTerritoryDto(territory.id(), territory.name(), territory.city(), territory.business(),
				percent(contact.coverage()), Math.round(contact.distance()));
	}

	/** Arrondi vers le bas : 100 veut dire en entier. */
	private static int percent(double coverage) {
		return (int) Math.floor(coverage * 100 + 1e-4);
	}

	private record CacheKey(HousingSource source, List<HousingSource> sources, List<HousingTerritory> territories, int coveragePercent, int nearbyMeters,
							List<HousingCorrection> corrections) {
	}
}
