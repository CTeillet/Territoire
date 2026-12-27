package com.teillet.territoire.controller;

import com.teillet.territoire.dto.HousingControlDto;
import com.teillet.territoire.dto.HousingFarPageDto;
import com.teillet.territoire.dto.HousingOverviewDto;
import com.teillet.territoire.service.IHousingEstimateService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Droits et adresses de l'API ; le calcul est testé sur PostGIS (HousingEstimateIntegrationTest), pas sur H2. */
@SpringBootTest
@AutoConfigureMockMvc
class HousingControllerIntegrationTest {
	private static final String TERRITORY = "/api/logements/territoires/" + UUID.randomUUID();
	private static final List<String> RESTRICTED = List.of(TERRITORY + "/batiments", "/api/logements/controle", "/api/logements/controle/eloignes");

	@Autowired
	private MockMvc mockMvc;

	@MockitoBean
	private IHousingEstimateService housingEstimateService;

	@BeforeEach
	void setUp() {
		HousingOverviewDto overview = new HousingOverviewDto(true, null, null, null, null, List.of());
		when(housingEstimateService.getOverview()).thenReturn(overview);
		when(housingEstimateService.getOverview(any())).thenReturn(overview);
		when(housingEstimateService.getBuildings(any())).thenReturn(List.of());
		when(housingEstimateService.getControl()).thenReturn(new HousingControlDto(overview, List.of(), List.of(), List.of(), List.of()));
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
	void nothingWithoutAnAccount() throws Exception {
		mockMvc.perform(get("/api/logements/territoires")).andExpect(status().isUnauthorized());
	}
}
