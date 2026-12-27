package com.teillet.territoire.controller;

import com.teillet.territoire.dto.HousingBreakdownDto;
import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingCorrectionDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingGroupDetailDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.dto.HousingPreviewDto;
import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.AuditAction;
import com.teillet.territoire.enums.HousingBalanceItem;
import com.teillet.territoire.enums.HousingCorrectionKind;
import com.teillet.territoire.enums.HousingOrigin;
import com.teillet.territoire.enums.HousingPlacement;
import com.teillet.territoire.enums.HousingPreviewState;
import com.teillet.territoire.enums.HousingReliability;
import com.teillet.territoire.enums.HousingStatus;
import com.teillet.territoire.record.HousingAppliedCorrection;
import com.teillet.territoire.record.HousingCorrection;
import com.teillet.territoire.record.HousingPart;
import com.teillet.territoire.service.IHousingBalanceService;
import com.teillet.territoire.service.IHousingCorrectionService;
import com.teillet.territoire.service.IHousingEstimateService;
import com.teillet.territoire.service.impl.AuditService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Droits et adresses de l'API ; le calcul est testé sur PostGIS (HousingEstimateIntegrationTest), pas sur H2. */
@SpringBootTest
@AutoConfigureMockMvc
class HousingControllerIntegrationTest {
	private static final String TERRITORY = "/api/logements/territoires/" + UUID.randomUUID();
	private static final List<String> RESTRICTED = List.of(TERRITORY + "/batiments", "/api/logements/controle", "/api/logements/controle/eloignes",
			"/api/logements/batiments/g1", "/api/logements/sources", "/api/logements/bilan", "/api/logements/bilan/batiments?poste=ALL");
	private static final HousingCorrection CORRECTION = new HousingCorrection(UUID.randomUUID(), "g1", HousingCorrectionKind.DISTRIBUTION, null, 40, 5,
			List.of(new HousingPart(UUID.randomUUID(), "R-12", 30)), Map.of(), "Vu sur place", HousingOrigin.MANUAL, "a@b.fr", Instant.EPOCH,
			null, null, null, "1 Rue Haute");
	private static final HousingGroupDetailDto DETAIL = new HousingGroupDetailDto(new HousingGroupDto("g1", List.of("1 Rue Haute"), 40, true, null,
			false, 200, HousingPlacement.DISTRIBUTED, List.of(), HousingCorrectionDto.of(new HousingAppliedCorrection(CORRECTION, 40,
			CORRECTION.parts(), 5, Set.of())), Set.of()), "{\"type\":\"MultiPolygon\"}", "{}", List.of(), List.of(), List.of(),
			new HousingBreakdownDto(List.of(), List.of()), List.of());
	private static final String BODY = "{\"kind\":\"DISTRIBUTION\",\"outside\":5,\"reason\":\"Vu sur place\",\"parts\":[{\"territoryId\":\"%s\",\"housingCount\":30}]}"
			.formatted(UUID.randomUUID());

	@Autowired
	private MockMvc mockMvc;

	@MockitoBean
	private IHousingEstimateService housingEstimateService;
	@MockitoBean
	private IHousingBalanceService housingBalanceService;
	@MockitoBean
	private IHousingCorrectionService housingCorrectionService;
	@MockitoBean
	private AuditService auditService;

	@BeforeEach
	void setUp() {
		HousingOverviewDto overview = new HousingOverviewDto(true, null, null, null, null, List.of());
		when(housingEstimateService.getOverview()).thenReturn(overview);
		when(housingEstimateService.getOverview(any())).thenReturn(overview);
		when(housingEstimateService.getBuildings(any())).thenReturn(List.of());
		when(housingEstimateService.getControl()).thenReturn(new HousingControlDto(overview, List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of()));
		when(housingEstimateService.getGroup("g1")).thenReturn(DETAIL);
		when(housingEstimateService.getFar("Rue Haute", 2)).thenReturn(new HousingFarPageDto(120, 300, 2, 50, List.of()));
		when(housingEstimateService.getFar("", 0)).thenReturn(new HousingFarPageDto(0, 0, 0, 50, List.of()));
	}

	@Test
	@WithMockUser(roles = "UTILISATEUR")
	void totalsAreForEveryoneAndDetailsAreNot() throws Exception {
		mockMvc.perform(get("/api/logements/territoires")).andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(true));
		mockMvc.perform(get(TERRITORY)).andExpect(status().isOk());
		for (String url : RESTRICTED) {
			mockMvc.perform(get(url)).andExpect(status().isForbidden());
		}
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void previewIsEmptyWithoutData() throws Exception {
		TerritoryHousingDto total = new TerritoryHousingDto(UUID.randomUUID(), HousingStatus.COMPLETE, HousingReliability.HIGH, 65, 0, 0, 0, 0, 0, 0, 0, 0);
		String body = "{\"coordinates\":[[[2.1,48.1],[2.2,48.1],[2.2,48.2]]]}";
		when(housingEstimateService.preview(any(), any())).thenReturn(Optional.empty());
		mockMvc.perform(post(TERRITORY + "/apercu").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isNoContent());

		when(housingEstimateService.preview(any(), any())).thenReturn(Optional.of(new HousingPreviewDto(total, total, "Juvisy", 50, 3, List.of(),
				List.of(new HousingPreviewDto.PreviewBuildingDto("g1", 5, null, HousingPreviewState.COUNTED, List.of(), "{\"type\":\"MultiPolygon\"}")))));
		mockMvc.perform(post(TERRITORY + "/apercu").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk())
				.andExpect(jsonPath("$.after.housingCount").value(65))
				.andExpect(jsonPath("$.buildings[0].geometry.type").value("MultiPolygon"));
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void balanceListsTheBuildingsOfAnItem() throws Exception {
		when(housingBalanceService.getBuildings(HousingBalanceItem.OUTSIDE, "Juvisy", "", 1)).thenReturn(new HousingFarPageDto(70, 300, 1, 50, List.of()));
		mockMvc.perform(get("/api/logements/bilan")).andExpect(status().isOk());
		mockMvc.perform(get("/api/logements/bilan/batiments?poste=OUTSIDE&commune=Juvisy&page=1")).andExpect(status().isOk())
				.andExpect(jsonPath("$.total").value(70));
		mockMvc.perform(get("/api/logements/bilan/batiments?poste=AUTRE")).andExpect(status().isBadRequest());
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void balanceIsExportedToExcel() throws Exception {
		String body = "{\"computedAt\":\"2026-12-27T10:00:00.123456789Z\",\"commune\":\"\",\"target\":%s,\"smallPercent\":80,\"largePercent\":120,"
				+ "\"wholeCommune\":false,\"filters\":[],\"statistics\":[],\"territories\":[]}";
		when(housingBalanceService.export(any())).thenReturn(new byte[]{1, 2});
		mockMvc.perform(post("/api/logements/bilan/export").contentType(MediaType.APPLICATION_JSON).content(body.formatted("80")))
				.andExpect(status().isOk()).andExpect(content().bytes(new byte[]{1, 2}))
				.andExpect(header().string("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
		mockMvc.perform(post("/api/logements/bilan/export").contentType(MediaType.APPLICATION_JSON).content(body.formatted("0")))
				.andExpect(status().isBadRequest());
		when(housingBalanceService.export(any())).thenThrow(new IllegalStateException("rechargez la page"));
		mockMvc.perform(post("/api/logements/bilan/export").accept(MediaType.ALL).contentType(MediaType.APPLICATION_JSON).content(body.formatted("null")))
				.andExpect(status().isConflict());
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void balanceExportIsRefusedToManagers() throws Exception {
		mockMvc.perform(post("/api/logements/bilan/export").contentType(MediaType.APPLICATION_JSON).content("{\"computedAt\":\"2026-12-27T10:00:00Z\","
				+ "\"commune\":\"\",\"smallPercent\":80,\"largePercent\":120,\"filters\":[],\"statistics\":[],\"territories\":[]}"))
				.andExpect(status().isForbidden());
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void previewIsForThoseWhoDraw() throws Exception {
		mockMvc.perform(post(TERRITORY + "/apercu").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isForbidden());
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void detailsAreRefusedToManagersToo() throws Exception {
		for (String url : RESTRICTED) {
			mockMvc.perform(get(url)).andExpect(status().isForbidden());
		}
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void supervisorsSeeDetails() throws Exception {
		for (String url : RESTRICTED) {
			mockMvc.perform(get(url)).andExpect(status().isOk());
		}
		mockMvc.perform(get("/api/logements/controle/eloignes").param("recherche", "Rue Haute").param("page", "2"))
				.andExpect(status().isOk()).andExpect(jsonPath("$.total").value(120));
	}

	@Test
	@WithMockUser(username = "a@b.fr", roles = "SUPERVISEUR")
	void correctionsAreSavedAndAudited() throws Exception {
		mockMvc.perform(put("/api/logements/batiments/g1/correction").contentType(MediaType.APPLICATION_JSON).content(BODY))
				.andExpect(status().isOk()).andExpect(jsonPath("$.geometry.type").value("MultiPolygon"))
				.andExpect(jsonPath("$.group.correction.remainder").value(5));
		verify(housingCorrectionService).save(eq("g1"), any(), eq("a@b.fr"));
		verify(auditService).housing(AuditAction.LOGEMENTS_CORRIGES,
				"1 Rue Haute (g1) : 40 logement(s) : R-12 30, hors territoire 5, reste 5 (Vu sur place)");

		when(housingCorrectionService.withdraw(CORRECTION.id(), "a@b.fr")).thenReturn(CORRECTION);
		mockMvc.perform(delete("/api/logements/corrections/" + CORRECTION.id())).andExpect(status().isNoContent());
		verify(auditService).housing(eq(AuditAction.LOGEMENTS_CORRECTION_RETIREE), startsWith("1 Rue Haute (g1) : 40"));

		mockMvc.perform(post("/api/logements/corrections/" + CORRECTION.id() + "/rattachement").contentType(MediaType.APPLICATION_JSON)
				.content("{\"groupId\":\"g1\"}")).andExpect(status().isOk());
		verify(housingCorrectionService).move(CORRECTION.id(), "g1", "a@b.fr");
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void invalidOrConcurrentCorrectionsAreRefused() throws Exception {
		mockMvc.perform(put("/api/logements/batiments/g1/correction").contentType(MediaType.APPLICATION_JSON)
						.content("{\"kind\":\"DISTRIBUTION\",\"reason\":\" \",\"parts\":[{\"territoryId\":null,\"housingCount\":0}]}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value(org.hamcrest.Matchers.containsString("Le motif est obligatoire")));
		doThrow(new IllegalStateException("Modifiée")).when(housingCorrectionService).save(any(), any(), any());
		mockMvc.perform(put("/api/logements/batiments/g1/correction").contentType(MediaType.APPLICATION_JSON).content(BODY))
				.andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("Modifiée"));
		verifyNoInteractions(auditService);
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void managersCannotCorrect() throws Exception {
		String correction = "/api/logements/corrections/" + UUID.randomUUID();
		mockMvc.perform(put("/api/logements/batiments/g1/correction").contentType(MediaType.APPLICATION_JSON).content(BODY)).andExpect(status().isForbidden());
		mockMvc.perform(delete(correction)).andExpect(status().isForbidden());
		mockMvc.perform(post(correction + "/rattachement").contentType(MediaType.APPLICATION_JSON).content("{\"groupId\":\"g1\"}"))
				.andExpect(status().isForbidden());
		verifyNoInteractions(housingCorrectionService);
	}

	@Test
	void nothingWithoutAnAccount() throws Exception {
		mockMvc.perform(get("/api/logements/territoires")).andExpect(status().isUnauthorized());
	}
}
