package com.teillet.territoire.controller;

import tools.jackson.databind.ObjectMapper;
import com.teillet.territoire.model.Setting;
import com.teillet.territoire.repository.SettingRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SettingControllerIntegrationTest {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private SettingRepository settingRepository;

	@Autowired
	private ObjectMapper objectMapper;

	@BeforeEach
	void setUp() {
		settingRepository.deleteAll();
		settingRepository.save(Setting.builder()
				.publishersCount(30)
				.lateReminderMessage("Rappel standard")
				.build());
	}

	/** Base H2 partagée : des durées réglées ici ne doivent pas changer les échéances des autres tests. */
	@AfterEach
	void cleanUp() {
		settingRepository.deleteAll();
	}

	@Test
	@WithMockUser(roles = "UTILISATEUR")
	void testGetPublishersCountAndLateReminderMessage() throws Exception {
		mockMvc.perform(get("/api/settings/publishers-count"))
				.andExpect(status().isOk())
				.andExpect(content().string("30"));

		mockMvc.perform(get("/api/settings/late-reminder-message"))
				.andExpect(status().isOk())
				.andExpect(content().string("Rappel standard"));
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void testUpdatePublishersCount() throws Exception {
		mockMvc.perform(put("/api/settings/publishers-count")
						.contentType(MediaType.APPLICATION_JSON)
						.content("45"))
				.andExpect(status().isOk())
				.andExpect(content().string("45"));

		mockMvc.perform(put("/api/settings/publishers-count")
						.contentType(MediaType.APPLICATION_JSON)
						.content("-5"))
				.andExpect(status().isBadRequest());
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void testGetDurationSettings_DefaultsReadableByAll() throws Exception {
		mockMvc.perform(get("/api/settings/durees"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.assignmentDurationMonths").value(4))
				.andExpect(jsonPath("$.pendingDurationMonths").value(4));

		// Le réglage reste réservé à l'ADMIN et au SUPERVISEUR
		mockMvc.perform(put("/api/settings/durees")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"assignmentDurationMonths\":3,\"pendingDurationMonths\":6}"))
				.andExpect(status().isForbidden());
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void testGetMapThemes_ReadableByAllButSetByAdminsAndSupervisors() throws Exception {
		mockMvc.perform(get("/api/settings/cartes"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.maps.CARD[0]").value("PLACES"))
				.andExpect(jsonPath("$.maps.CARD[1]").value("BUILDINGS"))
				.andExpect(jsonPath("$.maps.TERRITORIES").isArray());

		mockMvc.perform(put("/api/settings/cartes")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"maps\":{\"CARD\":[\"HOUSES\"]}}"))
				.andExpect(status().isForbidden());
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void testUpdateMapThemes() throws Exception {
		mockMvc.perform(put("/api/settings/cartes")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"maps\":{\"PUBLIC\":[\"NUMBERS\",\"PLACES\"]}}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.maps.PUBLIC[0]").value("PLACES"))
				.andExpect(jsonPath("$.maps.PUBLIC[1]").value("NUMBERS"))
				.andExpect(jsonPath("$.maps.CARD[0]").value("PLACES"));

		mockMvc.perform(get("/api/settings/cartes"))
				.andExpect(jsonPath("$.maps.PUBLIC.length()").value(2));

		// Thème inconnu : refusé, rien n'est changé
		mockMvc.perform(put("/api/settings/cartes")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"maps\":{\"PUBLIC\":[\"PISCINES\"]}}"))
				.andExpect(status().isBadRequest());
		mockMvc.perform(put("/api/settings/cartes")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{}"))
				.andExpect(status().isBadRequest());
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void testUpdateDurationSettings() throws Exception {
		mockMvc.perform(put("/api/settings/durees")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"assignmentDurationMonths\":3,\"pendingDurationMonths\":6}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.assignmentDurationMonths").value(3))
				.andExpect(jsonPath("$.pendingDurationMonths").value(6));

		Setting saved = settingRepository.findAll().getFirst();
		assertEquals(3, saved.getAssignmentDurationMonths());
		assertEquals(6, saved.getPendingDurationMonths());

		mockMvc.perform(put("/api/settings/durees")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"assignmentDurationMonths\":0,\"pendingDurationMonths\":6}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.error").value("La durée d'attribution doit être d'au moins 1 mois"));
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void testGetReminderSettings_DefaultReadableByAll() throws Exception {
		mockMvc.perform(get("/api/settings/relances"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.delayDays").value(14));

		mockMvc.perform(put("/api/settings/relances")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"delayDays\":21}"))
				.andExpect(status().isForbidden());
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void testUpdateReminderSettings() throws Exception {
		mockMvc.perform(put("/api/settings/relances")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"delayDays\":21}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.delayDays").value(21));
		assertEquals(21, settingRepository.findAll().getFirst().getReminderDelayDays());

		mockMvc.perform(put("/api/settings/relances")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"delayDays\":0}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.error").value("Le délai avant une nouvelle relance doit être d'au moins 1 jour"));
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void testUpdateLateReminderMessage() throws Exception {
		mockMvc.perform(put("/api/settings/late-reminder-message")
						.contentType(MediaType.APPLICATION_JSON)
						.content("Nouveau message"))
				.andExpect(status().isOk())
				.andExpect(content().string("Nouveau message"));
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void testHousingSettings_DefaultsThenUpdated() throws Exception {
		mockMvc.perform(get("/api/settings/logements"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.enabled").value(true))
				.andExpect(jsonPath("$.coveragePercent").value(95))
				.andExpect(jsonPath("$.nearbyMeters").value(25));

		mockMvc.perform(put("/api/settings/logements")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"enabled\":false,\"coveragePercent\":90,\"nearbyMeters\":0}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.enabled").value(false))
				.andExpect(jsonPath("$.coveragePercent").value(90))
				.andExpect(jsonPath("$.nearbyMeters").value(0));

		for (String invalid : new String[]{"49,\"nearbyMeters\":25", "101,\"nearbyMeters\":25", "95,\"nearbyMeters\":-1", "95"}) {
			mockMvc.perform(put("/api/settings/logements")
							.contentType(MediaType.APPLICATION_JSON)
							.content("{\"enabled\":true,\"coveragePercent\":" + invalid + "}"))
					.andExpect(status().isBadRequest());
		}
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void testHousingSettings_BalanceThresholdsAndTarget() throws Exception {
		String body = "{\"enabled\":true,\"coveragePercent\":95,\"nearbyMeters\":25%s}";
		mockMvc.perform(put("/api/settings/logements").contentType(MediaType.APPLICATION_JSON)
						.content(body.formatted(",\"verySmallPercent\":40,\"smallPercent\":75,\"largePercent\":130,\"veryLargePercent\":200,\"target\":80")))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.verySmallPercent").value(40))
				.andExpect(jsonPath("$.veryLargePercent").value(200))
				.andExpect(jsonPath("$.target").value(80));

		for (String invalid : new String[]{",\"verySmallPercent\":0", ",\"verySmallPercent\":80", ",\"smallPercent\":101", ",\"largePercent\":99",
				",\"largePercent\":150", ",\"veryLargePercent\":1001", ",\"target\":0", ",\"target\":10001"}) {
			mockMvc.perform(put("/api/settings/logements").contentType(MediaType.APPLICATION_JSON).content(body.formatted(invalid)))
					.andExpect(status().isBadRequest());
		}

		// Sans seuils ni objectif : valeurs par défaut
		mockMvc.perform(put("/api/settings/logements").contentType(MediaType.APPLICATION_JSON).content(body.formatted("")))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.verySmallPercent").value(50))
				.andExpect(jsonPath("$.smallPercent").value(80))
				.andExpect(jsonPath("$.largePercent").value(120))
				.andExpect(jsonPath("$.veryLargePercent").value(150))
				.andExpect(jsonPath("$.target").doesNotExist());
	}

	@Test
	@WithMockUser(roles = "GESTIONNAIRE")
	void testHousingSettings_ReservedToAdminsAndSupervisors() throws Exception {
		mockMvc.perform(get("/api/settings/logements")).andExpect(status().isForbidden());
		mockMvc.perform(put("/api/settings/logements")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"enabled\":false,\"coveragePercent\":90,\"nearbyMeters\":0}"))
				.andExpect(status().isForbidden());
	}
}
