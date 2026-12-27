package com.teillet.territoire.controller;

import com.teillet.territoire.dto.HousingBalanceDto;
import com.teillet.territoire.dto.HousingBalanceExportDto;
import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingCorrectionDto;
import com.teillet.territoire.dto.HousingCorrectionRequestDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDetailDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingMoveRequestDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.dto.HousingPreviewDto;
import com.teillet.territoire.dto.HousingPreviewRequestDto;
import com.teillet.territoire.dto.HousingSourceStatusDto;
import com.teillet.territoire.enums.AuditAction;
import com.teillet.territoire.enums.HousingBalanceItem;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.service.IHousingBalanceService;
import com.teillet.territoire.service.IHousingCorrectionService;
import com.teillet.territoire.service.IHousingEstimateService;
import com.teillet.territoire.service.impl.AuditService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Estimation des logements : les totaux pour tous, le détail des bâtiments pour ADMIN et SUPERVISEUR. */
@RestController
@RequestMapping("/api/logements")
@RequiredArgsConstructor
public class HousingController {
	private static final String XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

	private final IHousingEstimateService housingEstimateService;
	private final IHousingCorrectionService housingCorrectionService;
	private final IHousingBalanceService housingBalanceService;
	private final AuditService auditService;

	@GetMapping("/territoires")
	public HousingOverviewDto getOverview() {
		return housingEstimateService.getOverview();
	}

	@GetMapping("/territoires/{territoryId}")
	public HousingOverviewDto getTerritory(@PathVariable UUID territoryId) {
		return housingEstimateService.getOverview(territoryId);
	}

	@GetMapping("/territoires/{territoryId}/batiments")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public List<HousingGroupDto> getBuildings(@PathVariable UUID territoryId) {
		return housingEstimateService.getBuildings(territoryId);
	}

	/** Effet d'un pâté à ajouter ou à retirer, sans rien enregistrer ; 204 si l'estimation est désactivée ou sans données. */
	@PostMapping("/territoires/{territoryId}/apercu")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public ResponseEntity<HousingPreviewDto> preview(@PathVariable UUID territoryId, @RequestBody HousingPreviewRequestDto request) {
		return housingEstimateService.preview(territoryId, request).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
	}

	/** Sources chargées et leur état (Paramètres > Réglages). */
	@GetMapping("/sources")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public List<HousingSourceStatusDto> getSources() {
		return housingEstimateService.getSources();
	}

	@GetMapping("/controle")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public HousingControlDto getControl() {
		return housingEstimateService.getControl();
	}

	/** Bâtiments hors territoire au-delà de la distance de détection : seulement quand on les demande. */
	@GetMapping("/controle/eloignes")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public HousingFarPageDto getFar(@RequestParam(name = "recherche", defaultValue = "") String search,
									@RequestParam(name = "page", defaultValue = "0") int page) {
		return housingEstimateService.getFar(search, page);
	}

	/** Bilan global et par commune, avec les territoires à comparer. */
	@GetMapping("/bilan")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public HousingBalanceDto getBalance() {
		return housingBalanceService.getBalance();
	}

	/** Bâtiments derrière un chiffre du bilan. */
	@GetMapping("/bilan/batiments")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public HousingFarPageDto getBalanceBuildings(@RequestParam(name = "poste") HousingBalanceItem item,
												 @RequestParam(name = "commune", defaultValue = "") String commune,
												 @RequestParam(name = "recherche", defaultValue = "") String search,
												 @RequestParam(name = "page", defaultValue = "0") int page) {
		return housingBalanceService.getBuildings(item, commune, search, page);
	}

	/** Classeur Excel du bilan affiché ; en POST, car le classement des territoires vient de l'écran. */
	@PostMapping(value = "/bilan/export", produces = XLSX)
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public ResponseEntity<byte[]> exportBalance(@Valid @RequestBody HousingBalanceExportDto request) {
		return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"bilan-logements.xlsx\"")
				.body(housingBalanceService.export(request));
	}

	@GetMapping("/batiments/{groupId}")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public HousingGroupDetailDto getGroup(@PathVariable String groupId) {
		return housingEstimateService.getGroup(groupId);
	}

	/** Remplace la correction en vigueur, qui passe dans l'historique. */
	@PutMapping("/batiments/{groupId}/correction")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public HousingGroupDetailDto saveCorrection(@PathVariable String groupId, @Valid @RequestBody HousingCorrectionRequestDto request,
												Authentication authentication) {
		housingCorrectionService.save(groupId, request, authentication.getName());
		HousingGroupDetailDto detail = housingEstimateService.getGroup(groupId);
		audit(AuditAction.LOGEMENTS_CORRIGES, detail);
		return detail;
	}

	@DeleteMapping("/corrections/{correctionId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public void withdrawCorrection(@PathVariable UUID correctionId, Authentication authentication) {
		HousingCorrection correction = housingCorrectionService.withdraw(correctionId, authentication.getName());
		auditService.housing(AuditAction.LOGEMENTS_CORRECTION_RETIREE, name(correction.label(), correction.groupId()) + " : "
				+ HousingCorrectionDto.of(correction).describe());
	}

	/** Reprend la correction d'un bâtiment disparu de la source sur un bâtiment actuel. */
	@PostMapping("/corrections/{correctionId}/rattachement")
	@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
	public HousingGroupDetailDto moveCorrection(@PathVariable UUID correctionId, @Valid @RequestBody HousingMoveRequestDto request,
												Authentication authentication) {
		housingCorrectionService.move(correctionId, request.groupId(), authentication.getName());
		HousingGroupDetailDto detail = housingEstimateService.getGroup(request.groupId());
		audit(AuditAction.LOGEMENTS_CORRECTION_RATTACHEE, detail);
		return detail;
	}

	private void audit(AuditAction action, HousingGroupDetailDto detail) {
		HousingGroupDto group = detail.group();
		String address = group.addresses().isEmpty() ? null : group.addresses().getFirst();
		auditService.housing(action, name(address, group.id()) + (group.correction() == null ? "" : " : " + group.correction().describe()));
	}

	private static String name(String address, String groupId) {
		return address == null ? groupId : address + " (" + groupId + ")";
	}
}
