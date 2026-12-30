package com.teillet.territoire.controller;

import com.teillet.territoire.dto.LateTerritoryDto;
import com.teillet.territoire.enums.ReturnSource;
import com.teillet.territoire.enums.TerritoryStatus;
import com.teillet.territoire.enums.TerritoryType;
import com.teillet.territoire.model.Assignment;
import com.teillet.territoire.model.City;
import com.teillet.territoire.model.Person;
import com.teillet.territoire.model.Setting;
import com.teillet.territoire.model.Territory;
import com.teillet.territoire.model.TerritoryReminder;
import com.teillet.territoire.repository.AssignmentRepository;
import com.teillet.territoire.repository.CityRepository;
import com.teillet.territoire.repository.PersonRepository;
import com.teillet.territoire.repository.SettingRepository;
import com.teillet.territoire.repository.TerritoryReminderRepository;
import com.teillet.territoire.repository.TerritoryRepository;
import com.teillet.territoire.service.IWahaClient;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class TerritoryReminderControllerIntegrationTest {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private TerritoryReminderRepository territoryReminderRepository;

	@Autowired
	private TerritoryRepository territoryRepository;

	@Autowired
	private AssignmentRepository assignmentRepository;

	@Autowired
	private PersonRepository personRepository;

	@Autowired
	private CityRepository cityRepository;

	@Autowired
	private SettingRepository settingRepository;

	@MockitoBean
	private IWahaClient wahaClient;

	private final GeometryFactory geometryFactory = new GeometryFactory(new PrecisionModel(), 4326);
	private final LocalDate today = LocalDate.now();
	private Territory territory;
	private Person person;
	private Assignment running;

	/** Base H2 partagée entre les classes de test : nettoyée avant et après chaque test. */
	@AfterEach
	void cleanUp() {
		territoryReminderRepository.deleteAll();
		assignmentRepository.deleteAll();
		territoryRepository.deleteAll();
		personRepository.deleteAll();
		cityRepository.deleteAll();
		settingRepository.deleteAll();
	}

	@BeforeEach
	void setUp() {
		cleanUp();

		City c = new City();
		c.setName("Rennes");
		c.setZipCode("35000");
		c.setCenter(geometryFactory.createPoint(new Coordinate(-1.6777, 48.1173)));
		City savedCity = cityRepository.save(c);

		Territory t = new Territory();
		t.setName("Territoire 1");
		t.setCity(savedCity);
		t.setStatus(TerritoryStatus.LATE);
		t.setType(TerritoryType.HOUSE);
		t.setLastModifiedDate(LocalDate.now());
		territory = territoryRepository.save(t);

		person = personRepository.save(Person.builder()
				.firstName("Alice")
				.lastName("Martin")
				.phoneNumber("+33612345678")
				.build());

		// Attribution en cours, échéance dépassée
		running = assignmentRepository.save(Assignment.builder()
				.territory(territory)
				.person(person)
				.assignmentDate(today.minusDays(150))
				.dueDate(today.minusDays(30))
				.build());
	}

	private void reminder(LocalDate date) {
		territoryReminderRepository.save(TerritoryReminder.builder()
				.territories(List.of(territory))
				.person(person)
				.reminderDate(date)
				.notes("Premier rappel")
				.build());
	}

	private ResultActions sendWhatsAppReminder() throws Exception {
		return mockMvc.perform(post("/api/territory-reminders/whatsapp")
				.param("territoryIds", territory.getId().toString())
				.param("personId", person.getId().toString())
				.contentType(MediaType.TEXT_PLAIN)
				.content("N'oubliez pas votre territoire en retard"));
	}

	private ResultActions checkReminder() throws Exception {
		return mockMvc.perform(get("/api/territory-reminders/check")
				.param("territoryId", territory.getId().toString())
				.param("personId", person.getId().toString()));
	}

	private LocalDate lastReminderDateOfLateReport() {
		LateTerritoryDto late = territoryRepository.findLate().stream()
				.filter(dto -> dto.id().equals(territory.getId()))
				.findFirst()
				.orElseThrow();
		return late.lastReminderDate();
	}

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void testCreateReminder() throws Exception {
		mockMvc.perform(post("/api/territory-reminders")
						.param("territoryIds", territory.getId().toString())
						.param("personId", person.getId().toString())
						.param("notes", "Premier rappel"))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.notes").value("Premier rappel"));
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void testSendWhatsAppReminder() throws Exception {
		doNothing().when(wahaClient).sendMessage(anyString(), anyString());

		sendWhatsAppReminder()
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.messageSend").value("N'oubliez pas votre territoire en retard"));
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void testSendWhatsAppReminder_RefusedWhenRecentlyRemindedDuringCurrentAssignment() throws Exception {
		reminder(today.minusDays(10));

		sendWhatsAppReminder().andExpect(status().isBadRequest());

		verify(wahaClient, never()).sendMessage(anyString(), anyString());
		assertThat(territoryReminderRepository.count()).isEqualTo(1);
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void testSendWhatsAppReminder_AllowedAgainOnceDelayIsOver() throws Exception {
		// Sans réglage, le délai est de 14 jours : la veille, il est encore trop tôt
		reminder(today.minusDays(13));
		checkReminder().andExpect(content().string("true"));
		sendWhatsAppReminder()
				.andExpect(status().isBadRequest());

		territoryReminderRepository.deleteAll();
		reminder(today.minusDays(14));
		checkReminder().andExpect(content().string("false"));
		sendWhatsAppReminder().andExpect(status().isCreated());

		// La première relance reste dans l'historique, et la nouvelle ouvre un nouveau délai
		assertThat(territoryReminderRepository.count()).isEqualTo(2);
		assertThat(lastReminderDateOfLateReport()).isEqualTo(today);
		sendWhatsAppReminder().andExpect(status().isBadRequest());
		verify(wahaClient, times(1)).sendMessage(anyString(), anyString());
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void testSendWhatsAppReminder_FollowsDelayFromSettings() throws Exception {
		settingRepository.save(Setting.builder().publishersCount(0).reminderDelayDays(30).build());
		reminder(today.minusDays(20));
		sendWhatsAppReminder().andExpect(status().isBadRequest());

		settingRepository.deleteAll();
		settingRepository.save(Setting.builder().publishersCount(0).reminderDelayDays(20).build());
		sendWhatsAppReminder().andExpect(status().isCreated());
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void testSendWhatsAppReminder_AfterExtension_RemindersOfPreviousAssignmentAreIgnored() throws Exception {
		// Relancée pendant l'attribution précédente, dont le jour de la prolongation (avant celle-ci)
		reminder(today.minusDays(40));
		reminder(today.minusDays(20));
		running.setReturnDate(today.minusDays(20));
		running.setReturnedVia(ReturnSource.PROLONGATION);
		assignmentRepository.save(running);
		// Nouvelle attribution, de nouveau en retard
		assignmentRepository.save(Assignment.builder()
				.territory(territory)
				.person(person)
				.assignmentDate(today.minusDays(20))
				.dueDate(today.minusDays(1))
				.build());

		checkReminder().andExpect(status().isOk()).andExpect(content().string("false"));
		assertThat(lastReminderDateOfLateReport()).isNull();

		sendWhatsAppReminder().andExpect(status().isCreated());

		checkReminder().andExpect(status().isOk()).andExpect(content().string("true"));
		assertThat(lastReminderDateOfLateReport()).isEqualTo(today);
		// Une seconde relance le même jour reste refusée
		sendWhatsAppReminder().andExpect(status().isBadRequest());
		verify(wahaClient, times(1)).sendMessage(anyString(), anyString());
	}

	@Test
	@WithMockUser(roles = "UTILISATEUR")
	void testGetAllAndByTerritoryAndPersonAndCheck() throws Exception {
		reminder(today);

		mockMvc.perform(get("/api/territory-reminders"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].notes").value("Premier rappel"));

		mockMvc.perform(get("/api/territory-reminders/territory/{territoryId}", territory.getId()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].notes").value("Premier rappel"));

		mockMvc.perform(get("/api/territory-reminders/person/{personId}", person.getId()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].notes").value("Premier rappel"));

		checkReminder()
				.andExpect(status().isOk())
				.andExpect(content().string("true"));
	}
}
