package com.teillet.territoire.controller;

import com.teillet.territoire.dto.HousingCommuneDto;
import com.teillet.territoire.dto.HousingDataDto;
import com.teillet.territoire.dto.HousingImportDto;
import com.teillet.territoire.dto.HousingImportReviewDto;
import com.teillet.territoire.dto.HousingLoadRequestDto;
import com.teillet.territoire.dto.HousingUploadDto;
import com.teillet.territoire.dto.HousingUploadRequestDto;
import com.teillet.territoire.dto.HousingVersionDto;
import com.teillet.territoire.enums.AuditAction;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.service.IHousingImportReviewService;
import com.teillet.territoire.service.IHousingImportService;
import com.teillet.territoire.service.IHousingUploadService;
import com.teillet.territoire.service.impl.AuditService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/** Import des données de logements : envoi en morceaux, chargement, comparaison, activation. ADMIN seulement. */
@RestController
@RequestMapping("/api/logements/donnees")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class HousingDataController {
	private final IHousingUploadService uploadService;
	private final IHousingImportReviewService reviewService;
	private final IHousingImportService importService;
	private final AuditService auditService;

	@GetMapping
	public HousingDataDto getData() {
		return reviewService.getData();
	}

	@PostMapping("/envois")
	@ResponseStatus(HttpStatus.CREATED)
	public HousingUploadDto createUpload(@Valid @RequestBody HousingUploadRequestDto request, Authentication authentication) {
		return uploadService.create(request, authentication.getName());
	}

	/** Le téléchargement puis le chargement continuent après la réponse : leur état se lit sur l'envoi. */
	@PostMapping("/telechargements/{source}")
	@ResponseStatus(HttpStatus.ACCEPTED)
	public HousingUploadDto download(@PathVariable HousingSourceType source, Authentication authentication) {
		HousingUploadDto upload = uploadService.download(source, authentication.getName());
		auditService.housing(AuditAction.LOGEMENTS_CHARGEMENT, "%s téléchargée par TMS, communes %s".formatted(source.getLabel(),
				String.join(", ", upload.communes())));
		return upload;
	}

	/** À part des autres données : les sources peuvent être lentes à répondre. */
	@GetMapping("/nouveautes")
	public List<HousingVersionDto> getNewVersions() {
		return uploadService.newVersions();
	}

	@GetMapping("/envois/{id}")
	public HousingUploadDto getUpload(@PathVariable UUID id) {
		return uploadService.get(id);
	}

	/** Corps binaire, lu en flux : hors des limites des formulaires (spring.servlet.multipart). */
	@PutMapping(value = "/envois/{id}/contenu", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
	public HousingUploadDto appendChunk(@PathVariable UUID id, @RequestParam long position, HttpServletRequest request) throws IOException {
		return uploadService.append(id, position, request.getInputStream());
	}

	@GetMapping("/envois/{id}/communes")
	public List<HousingCommuneDto> getCommunes(@PathVariable UUID id) throws IOException {
		return uploadService.communes(id);
	}

	/** Le chargement continue après la réponse : son état se lit sur l'envoi. */
	@PostMapping("/envois/{id}/chargement")
	@ResponseStatus(HttpStatus.ACCEPTED)
	public HousingUploadDto load(@PathVariable UUID id, @Valid @RequestBody HousingLoadRequestDto request) {
		HousingUploadDto upload = uploadService.load(id, request);
		auditService.housing(AuditAction.LOGEMENTS_CHARGEMENT, "%s %s (%s), communes %s".formatted(upload.source().getLabel(), upload.vintage(),
				upload.fileName(), String.join(", ", upload.communes())));
		return upload;
	}

	@DeleteMapping("/envois/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void cancelUpload(@PathVariable UUID id) {
		uploadService.cancel(id);
	}

	@GetMapping("/imports/{id}")
	public HousingImportReviewDto review(@PathVariable UUID id) {
		return reviewService.review(id);
	}

	@PostMapping("/imports/{id}/activation")
	public HousingDataDto activate(@PathVariable UUID id) {
		HousingImportDto item = reviewService.get(id);
		importService.activate(id);
		auditService.housing(AuditAction.LOGEMENTS_ACTIVATION, item.name() + " " + item.vintage());
		return reviewService.getData();
	}

	/** Réactive la version précédente, toutes sources comprises. */
	@PostMapping("/retour")
	public HousingDataDto rollback() {
		importService.rollback();
		HousingDataDto data = reviewService.getData();
		auditService.housing(AuditAction.LOGEMENTS_VERSION_PRECEDENTE, String.join(", ", data.imports().stream().filter(HousingImportDto::active)
				.map(item -> item.name() + " " + item.vintage()).toList()));
		return data;
	}

	/** Supprime ce qui ne sert ni à la version active, ni à la précédente, ni à un import à activer. */
	@PostMapping("/nettoyage")
	public HousingDataDto purge() {
		int removed = importService.purge();
		if (removed > 0) {
			auditService.housing(AuditAction.LOGEMENTS_NETTOYAGE, "Imports supprimés : " + removed);
		}
		return reviewService.getData();
	}
}
