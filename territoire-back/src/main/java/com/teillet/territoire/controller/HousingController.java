package com.teillet.territoire.controller;

import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.service.IHousingEstimateService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Estimation des logements : les totaux pour tous, le détail des bâtiments pour ADMIN et SUPERVISEUR. */
@RestController
@RequestMapping("/api/logements")
@RequiredArgsConstructor
public class HousingController {
	private final IHousingEstimateService housingEstimateService;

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
}
