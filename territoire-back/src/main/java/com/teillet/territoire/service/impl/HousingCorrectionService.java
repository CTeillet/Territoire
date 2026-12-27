package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingCorrectionRequestDto;
import com.teillet.territoire.dto.HousingHypothesisDto;
import com.teillet.territoire.enums.HousingCorrectionEnd;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.exception.NotFoundException;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingEstimates;
import com.teillet.territoire.record.HousingGroupPlacement;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.record.HousingTerritory;
import com.teillet.territoire.repository.HousingCorrectionRepository;
import com.teillet.territoire.service.IHousingCorrectionService;
import com.teillet.territoire.service.IHousingEstimateService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HousingCorrectionService implements IHousingCorrectionService {
	private static final String CONFLICT = "La correction de ce bâtiment vient d'être modifiée par quelqu'un d'autre, rechargez la page et réessayez";

	private final HousingCorrectionRepository repository;
	private final IHousingEstimateService estimateService;
	private final Clock clock;

	@Override
	@Transactional
	public void save(String groupId, HousingCorrectionRequestDto request, String author) {
		HousingEstimates estimates = estimateService.getEstimates();
		HousingGroupPlacement group = estimateService.getPlacement(groupId);
		UUID current = group.correction() == null ? null : group.correction().correction().id();
		if (!Objects.equals(current, request.expectedId())) {
			throw new IllegalStateException(CONFLICT);
		}
		Integer sourceTotal = group.sourceTotal();
		Integer correctedTotal = request.kind() == HousingCorrectionKind.EXCLUSION || Objects.equals(request.total(), sourceTotal)
				? null : request.total();
		List<HousingPart> parts = request.parts().stream().map(part -> toPart(part, estimates)).toList();
		check(request, correctedTotal != null ? correctedTotal : sourceTotal, parts);
		HousingOrigin origin = origin(request, group, sourceTotal, correctedTotal, parts, estimates);
		if (current != null) {
			end(current, HousingCorrectionEnd.REPLACED, author);
		}
		insert(new HousingCorrection(UUID.randomUUID(), groupId, request.kind(), correctedTotal, sourceTotal, request.outside(), parts,
				HousingCorrector.coverages(group), request.reason().trim(), origin, author, now(), null, null, null, null), estimates, null);
	}

	private static HousingPart toPart(HousingCorrectionRequestDto.PartDto part, HousingEstimates estimates) {
		HousingTerritory territory = estimates.territories().get(part.territoryId());
		if (territory == null) {
			throw new IllegalArgumentException("Un territoire de la répartition n'est plus en service");
		}
		if (!HousingCorrector.accepts(territory)) {
			throw new IllegalArgumentException("Le territoire " + territory.name() + " est une zone d'activités, hors de l'estimation");
		}
		return new HousingPart(territory.id(), territory.name(), part.housingCount());
	}

	private static void check(HousingCorrectionRequestDto request, Integer total, List<HousingPart> parts) {
		if (request.kind() != HousingCorrectionKind.DISTRIBUTION) {
			if (!parts.isEmpty() || request.outside() > 0) {
				throw new IllegalArgumentException("Seule une répartition a des logements par territoire");
			}
			if (request.kind() == HousingCorrectionKind.TOTAL && request.total() == null) {
				throw new IllegalArgumentException("Le nombre de logements est obligatoire");
			}
			return;
		}
		if (total == null) {
			throw new IllegalArgumentException("Le nombre de logements est inconnu : indiquez-le avant de le répartir");
		}
		Set<UUID> ids = new HashSet<>();
		if (!parts.stream().allMatch(part -> ids.add(part.territoryId()))) {
			throw new IllegalArgumentException("Un territoire est présent deux fois dans la répartition");
		}
		int distributed = HousingCorrector.sum(parts) + request.outside();
		if (distributed == 0) {
			throw new IllegalArgumentException("Aucun logement n'est attribué");
		}
		if (distributed > total) {
			throw new IllegalArgumentException("La répartition compte " + distributed + " logements pour un total de " + total);
		}
	}

	/** Une proposition n'est l'origine d'une correction que si elle a été acceptée sans y toucher. */
	private static HousingOrigin origin(HousingCorrectionRequestDto request, HousingGroupPlacement group, Integer sourceTotal,
										Integer correctedTotal, List<HousingPart> parts, HousingEstimates estimates) {
		if (request.origin() == null || request.kind() != HousingCorrectionKind.DISTRIBUTION || correctedTotal != null) {
			return HousingOrigin.MANUAL;
		}
		return HousingCorrector.hypotheses(group, sourceTotal, estimates.territories(), estimates.coveragePercent()).stream()
				.filter(hypothesis -> hypothesis.origin() == request.origin() && hypothesis.conflicts().isEmpty())
				.filter(hypothesis -> new HashSet<>(hypothesis.parts()).equals(new HashSet<>(parts)) && hypothesis.outside() == request.outside())
				.map(HousingHypothesisDto::origin).findFirst().orElse(HousingOrigin.MANUAL);
	}

	@Override
	@Transactional
	public HousingCorrection withdraw(UUID correctionId, String author) {
		HousingCorrection correction = get(correctionId);
		end(correctionId, HousingCorrectionEnd.WITHDRAWN, author);
		return correction;
	}

	@Override
	@Transactional
	public void move(UUID correctionId, String groupId, String author) {
		HousingEstimates estimates = estimateService.getEstimates();
		HousingCorrection old = get(correctionId);
		if (estimates.suspended().stream().noneMatch(correction -> correction.id().equals(correctionId))) {
			throw new IllegalStateException("Cette correction n'est plus en attente d'un bâtiment, rechargez la page");
		}
		HousingGroupPlacement group = estimateService.getPlacement(groupId);
		if (group.correction() != null) {
			throw new IllegalStateException("Ce bâtiment a déjà une correction");
		}
		// Le total décidé reste celui de la correction, même si le nouveau bâtiment en annonce un autre
		Integer correctedTotal = old.kind() == HousingCorrectionKind.EXCLUSION || Objects.equals(old.total(), group.sourceTotal())
				? null : old.total();
		end(correctionId, HousingCorrectionEnd.MOVED, author);
		insert(new HousingCorrection(UUID.randomUUID(), groupId, old.kind(), correctedTotal, group.sourceTotal(), old.outside(), old.parts(),
				HousingCorrector.coverages(group), old.reason(), old.origin(), author, now(), null, null, null, null), estimates, correctionId);
	}

	private HousingCorrection get(UUID correctionId) {
		return repository.findById(correctionId).stream().findFirst()
				.orElseThrow(() -> new NotFoundException("Correction introuvable"));
	}

	private void end(UUID correctionId, HousingCorrectionEnd reason, String author) {
		if (!repository.end(correctionId, reason, author, now())) {
			throw new IllegalStateException(CONFLICT);
		}
	}

	private void insert(HousingCorrection correction, HousingEstimates estimates, UUID movedFrom) {
		try {
			repository.insert(correction, estimates.source(), movedFrom);
		} catch (DuplicateKeyException e) {
			throw new IllegalStateException(CONFLICT);
		}
	}

	/** À la microseconde, comme la base. */
	private Instant now() {
		return clock.instant().truncatedTo(ChronoUnit.MICROS);
	}
}
