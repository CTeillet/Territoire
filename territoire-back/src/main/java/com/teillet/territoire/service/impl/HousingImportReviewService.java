package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingDataDto;
import com.teillet.territoire.dto.HousingImportDto;
import com.teillet.territoire.dto.HousingImportReviewDto;
import com.teillet.territoire.dto.HousingImportReviewDto.CommuneDto;
import com.teillet.territoire.dto.HousingImportReviewDto.CountsDto;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.exception.NotFoundException;
import com.teillet.territoire.repository.HousingImportReviewRepository;
import com.teillet.territoire.service.IHousingImportReviewService;
import com.teillet.territoire.service.IHousingUploadService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class HousingImportReviewService implements IHousingImportReviewService {
	/** Au-delà, une baisse vient plus sûrement du fichier que de démolitions. */
	private static final int MAX_DROP_PERCENT = 10;

	private final HousingImportReviewRepository repository;
	private final IHousingUploadService uploadService;

	@Override
	public HousingDataDto getData() {
		return new HousingDataDto(uploadService.current().orElse(null), repository.findImports(), repository.canRollback());
	}

	@Override
	public HousingImportDto get(UUID importId) {
		return find(repository.findImports(), importId);
	}

	@Override
	public HousingImportReviewDto review(UUID importId) {
		List<HousingImportDto> imports = repository.findImports();
		HousingImportDto item = find(imports, importId);
		HousingImportDto current = imports.stream()
				.filter(candidate -> candidate.active() && candidate.source() == item.source() && !candidate.id().equals(importId))
				.findFirst().orElse(null);
		List<CommuneDto> communes = compare(item, current);
		List<String> lost = current == null || item.source() != HousingSourceType.BDNB ? List.of()
				: repository.findLostCorrections(current.id(), importId);
		return new HousingImportReviewDto(item, current, communes, repository.findRejects(importId), lost, alerts(communes, lost.size()));
	}

	private static HousingImportDto find(List<HousingImportDto> imports, UUID importId) {
		return imports.stream().filter(candidate -> candidate.id().equals(importId)).findFirst()
				.orElseThrow(() -> new NotFoundException("Cet import n'existe plus"));
	}

	private List<CommuneDto> compare(HousingImportDto item, HousingImportDto current) {
		Map<String, CountsDto> after = repository.findCounts(item);
		Map<String, CountsDto> before = current == null ? new HashMap<>() : repository.findCounts(current);
		Map<String, String> names = names(item, current);
		Set<String> codes = new HashSet<>(after.keySet());
		codes.addAll(before.keySet());
		return codes.stream().map(code -> new CommuneDto(code, names.get(code), before.get(code), after.get(code)))
				.sorted(Comparator.comparing(HousingImportReviewService::nameOf)).toList();
	}

	/** Seule la BDNB nomme les communes : les autres sources reprennent les noms de l'import actif. */
	private Map<String, String> names(HousingImportDto item, HousingImportDto current) {
		Map<String, String> names = new HashMap<>();
		repository.findActiveCommunes().forEach(commune -> names.put(commune.code(), commune.name()));
		if (current != null) {
			names.putAll(repository.findNames(current.id()));
		}
		names.putAll(repository.findNames(item.id()));
		return names;
	}

	private static List<String> alerts(List<CommuneDto> communes, int lostCorrections) {
		List<String> alerts = new ArrayList<>();
		for (CommuneDto commune : communes) {
			if (commune.after() == null) {
				alerts.add(nameOf(commune) + " n'est plus dans ces données");
			} else if (commune.before() != null && 100 * commune.after().housing() < (100 - MAX_DROP_PERCENT) * commune.before().housing()) {
				alerts.add("%s perd plus de %d %% de ses logements (%d au lieu de %d)".formatted(nameOf(commune), MAX_DROP_PERCENT,
						commune.after().housing(), commune.before().housing()));
			}
		}
		if (lostCorrections > 0) {
			alerts.add(lostCorrections == 1 ? "1 correction manuelle ne retrouve pas son bâtiment : elle sera à rattacher"
					: lostCorrections + " corrections manuelles ne retrouvent pas leur bâtiment : elles seront à rattacher");
		}
		return alerts;
	}

	private static String nameOf(CommuneDto commune) {
		return commune.name() != null ? commune.name() : commune.code() != null ? commune.code() : "Toutes les communes";
	}
}
