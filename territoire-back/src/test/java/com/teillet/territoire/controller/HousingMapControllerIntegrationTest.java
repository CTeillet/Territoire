package com.teillet.territoire.controller;

import com.teillet.territoire.dto.HousingMapDto;
import com.teillet.territoire.dto.HousingMapPlaceDto;
import com.teillet.territoire.enums.HousingMapCategory;
import com.teillet.territoire.record.HousingTile;
import com.teillet.territoire.service.IHousingMapService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Droits et format des réponses ; le contenu est testé sur PostGIS (HousingMapIntegrationTest). */
@SpringBootTest
@AutoConfigureMockMvc
class HousingMapControllerIntegrationTest {
	private static final String MAP = "/api/logements/carte";
	private static final String TILE = MAP + "/tuiles/16/33206/22562?version=v1";
	private static final String PLACE = MAP + "/batiments/g1";
	private static final String SEARCH = MAP + "/recherche?texte=Haute";

	@Autowired
	private MockMvc mockMvc;

	@MockitoBean
	private IHousingMapService housingMapService;

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void onlyForThoseWhoControlHousing() throws Exception {
		for (String url : List.of(MAP, TILE, PLACE, SEARCH)) {
			mockMvc.perform(get(url)).andExpect(status().isForbidden());
		}
	}

	@Test
	void notForAnonymousVisitors() throws Exception {
		for (String url : List.of(MAP, TILE, PLACE, SEARCH)) {
			mockMvc.perform(get(url)).andExpect(status().is4xxClientError());
		}
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void mapAndSearchAreJson() throws Exception {
		when(housingMapService.getMap()).thenReturn(new HousingMapDto("v1", 14, 16, Map.of(HousingMapCategory.COUNTED, 3L), List.of(),
				List.of(new HousingMapDto.MapTerritoryDto(UUID.randomUUID(), "R-12", "Juvisy", false, 2, List.of(2.3, 48.7),
						"{\"type\":\"Polygon\"}", "{\"type\":\"MultiPolygon\"}"))));
		when(housingMapService.getPlace("g1")).thenReturn(new HousingMapPlaceDto("g1", null, HousingMapCategory.COUNTED, null, List.of(1.0, 2.0, 3.0, 4.0)));
		when(housingMapService.search("Haute")).thenReturn(List.of(new HousingMapPlaceDto("g1", "1 Rue Haute", HousingMapCategory.COUNTED, null, List.of(1.0, 2.0, 3.0, 4.0))));

		mockMvc.perform(get(MAP)).andExpect(status().isOk()).andExpect(jsonPath("$.counts.COUNTED").value(3))
				.andExpect(jsonPath("$.territories[0].geometry.type").value("Polygon"));
		// La carte se revérifie toujours, sans la renvoyer si rien n'a changé
		String tag = mockMvc.perform(get(MAP)).andExpect(header().string("Cache-Control", "no-cache, private")).andReturn().getResponse().getHeader("ETag");
		mockMvc.perform(get(MAP).header("If-None-Match", tag)).andExpect(status().isNotModified()).andExpect(content().string(""));
		mockMvc.perform(get(MAP).header("If-None-Match", "W/\"v0\"")).andExpect(status().isOk());
		mockMvc.perform(get(PLACE)).andExpect(status().isOk()).andExpect(jsonPath("$.bounds[3]").value(4));
		mockMvc.perform(get(SEARCH)).andExpect(status().isOk()).andExpect(jsonPath("$[0].buildingId").value("g1"));
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void onlyATileOfItsOwnVersionIsKept() throws Exception {
		byte[] tile = {1, 2, 3};
		when(housingMapService.getTile(16, 33206, 22562, "v1")).thenReturn(new HousingTile(tile, true));
		when(housingMapService.getTile(16, 33206, 22562, "v0")).thenReturn(new HousingTile(tile, false));

		mockMvc.perform(get(TILE)).andExpect(status().isOk()).andExpect(content().contentType("application/vnd.mapbox-vector-tile"))
				.andExpect(content().bytes(tile)).andExpect(header().string("Cache-Control", "max-age=86400, private, immutable"));
		mockMvc.perform(get(TILE.replace("v1", "v0"))).andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"));
	}
}
