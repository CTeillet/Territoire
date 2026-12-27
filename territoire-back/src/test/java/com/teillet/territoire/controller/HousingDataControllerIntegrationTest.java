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
import com.teillet.territoire.enums.HousingUploadStatus;
import com.teillet.territoire.service.IHousingImportReviewService;
import com.teillet.territoire.service.IHousingImportService;
import com.teillet.territoire.service.IHousingUploadService;
import com.teillet.territoire.service.impl.AuditService;
import org.apache.catalina.connector.ClientAbortException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.io.InputStream;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Droits, adresses et journal ; les traitements ont leurs propres tests. */
@SpringBootTest
@AutoConfigureMockMvc
class HousingDataControllerIntegrationTest {
	private static final String URL = "/api/logements/donnees";
	private static final UUID ID = UUID.randomUUID();
	private static final HousingUploadDto UPLOAD = new HousingUploadDto(ID, HousingSourceType.BDNB, "bdnb.zip", 10L, 10, HousingUploadStatus.LOADING,
			"2026-02.b", List.of("91326"), null, null, "a@b.fr", Instant.EPOCH, Instant.EPOCH);
	private static final HousingImportDto ITEM = new HousingImportDto(ID, HousingSourceType.BDNB, "BDNB", "2026-02.b", List.of("91326"), "bdnb.zip",
			Instant.EPOCH, 10, 0, true, false);
	private static final HousingDataDto DATA = new HousingDataDto(UPLOAD, List.of(ITEM), true);

	@Autowired
	private MockMvc mockMvc;

	@MockitoBean
	private IHousingUploadService uploadService;
	@MockitoBean
	private IHousingImportReviewService reviewService;
	@MockitoBean
	private IHousingImportService importService;
	@MockitoBean
	private AuditService auditService;

	@Test
	@WithMockUser(roles = "SUPERVISEUR")
	void everythingIsReservedToAdministrators() throws Exception {
		String upload = URL + "/envois/" + ID;
		String item = URL + "/imports/" + ID;
		List<MockHttpServletRequestBuilder> requests = List.of(get(URL), get(upload), get(upload + "/communes"), delete(upload), get(item),
				post(item + "/activation"), post(URL + "/retour"), post(URL + "/nettoyage"), post(URL + "/telechargements/IGN"), get(URL + "/nouveautes"),
				post(URL + "/envois").contentType(MediaType.APPLICATION_JSON).content("{\"source\":\"BDNB\",\"fileName\":\"a.zip\",\"fileSize\":1}"),
				post(upload + "/chargement").contentType(MediaType.APPLICATION_JSON).content("{\"vintage\":\"x\",\"communes\":[\"91326\"]}"),
				put(upload + "/contenu?position=0").contentType(MediaType.APPLICATION_OCTET_STREAM).content(new byte[1]));
		for (MockHttpServletRequestBuilder request : requests) {
			mockMvc.perform(request).andExpect(status().isForbidden());
		}
		verifyNoInteractions(uploadService, reviewService, importService);
	}

	@Test
	@WithMockUser(username = "a@b.fr", roles = "ADMIN")
	void aFileIsSentThenLoaded() throws Exception {
		when(uploadService.create(new HousingUploadRequestDto(HousingSourceType.BDNB, "bdnb.zip", 10), "a@b.fr")).thenReturn(UPLOAD);
		when(uploadService.get(ID)).thenReturn(UPLOAD);
		when(uploadService.communes(ID)).thenReturn(List.of(new HousingCommuneDto("91326", "Juvisy-sur-Orge", 10, true)));
		when(uploadService.load(ID, new HousingLoadRequestDto("2026-02.b", Set.of("91326")))).thenReturn(UPLOAD);
		when(uploadService.append(eq(ID), eq(5L), any())).thenAnswer(call -> {
			assertArrayEquals(new byte[]{1, 2}, call.<InputStream>getArgument(2).readAllBytes());
			return UPLOAD;
		});

		mockMvc.perform(post(URL + "/envois").contentType(MediaType.APPLICATION_JSON)
						.content("{\"source\":\"BDNB\",\"fileName\":\"bdnb.zip\",\"fileSize\":10}"))
				.andExpect(status().isCreated()).andExpect(jsonPath("$.received").value(10));
		mockMvc.perform(put(URL + "/envois/" + ID + "/contenu?position=5").contentType(MediaType.APPLICATION_OCTET_STREAM).content(new byte[]{1, 2}))
				.andExpect(status().isOk());
		mockMvc.perform(get(URL + "/envois/" + ID)).andExpect(jsonPath("$.status").value("LOADING"));
		mockMvc.perform(get(URL + "/envois/" + ID + "/communes")).andExpect(jsonPath("$[0].selected").value(true));
		mockMvc.perform(post(URL + "/envois/" + ID + "/chargement").contentType(MediaType.APPLICATION_JSON)
				.content("{\"vintage\":\"2026-02.b\",\"communes\":[\"91326\"]}")).andExpect(status().isAccepted());
		verify(auditService).housing(AuditAction.LOGEMENTS_CHARGEMENT, "BDNB 2026-02.b (bdnb.zip), communes 91326");
		mockMvc.perform(delete(URL + "/envois/" + ID)).andExpect(status().isNoContent());
		verify(uploadService).cancel(ID);
	}

	@Test
	@WithMockUser(username = "a@b.fr", roles = "ADMIN")
	void aSourceIsDownloaded() throws Exception {
		when(uploadService.download(HousingSourceType.IGN, "a@b.fr")).thenReturn(new HousingUploadDto(ID, HousingSourceType.IGN, "ign.json", null, 0,
				HousingUploadStatus.DOWNLOADING, null, List.of("91027", "91326"), null, null, "a@b.fr", Instant.EPOCH, Instant.EPOCH));
		when(uploadService.newVersions()).thenReturn(List.of(new HousingVersionDto(HousingSourceType.ARCEP, "2026-T4")));

		mockMvc.perform(post(URL + "/telechargements/IGN")).andExpect(status().isAccepted()).andExpect(jsonPath("$.status").value("DOWNLOADING"));
		verify(auditService).housing(AuditAction.LOGEMENTS_CHARGEMENT, "IGN téléchargée par TMS, communes 91027, 91326");
		mockMvc.perform(post(URL + "/telechargements/AUTRE")).andExpect(status().isBadRequest());
		mockMvc.perform(get(URL + "/nouveautes")).andExpect(jsonPath("$[0].vintage").value("2026-T4"));
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void incompleteRequestsAreRefused() throws Exception {
		mockMvc.perform(post(URL + "/envois").contentType(MediaType.APPLICATION_JSON).content("{\"fileName\":\"\",\"fileSize\":0}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.source").exists());
		mockMvc.perform(post(URL + "/envois/" + ID + "/chargement").contentType(MediaType.APPLICATION_JSON).content("{\"vintage\":\"x\",\"communes\":[]}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Choisissez au moins une commune"));
	}

	/** Pas une erreur 500 : l'interface reprendra l'envoi. */
	@Test
	@WithMockUser(roles = "ADMIN")
	void aCutConnectionIsNotAnError() throws Exception {
		when(uploadService.append(any(), anyLong(), any())).thenThrow(new ClientAbortException("coupure"));

		mockMvc.perform(put(URL + "/envois/" + ID + "/contenu?position=0").contentType(MediaType.APPLICATION_OCTET_STREAM).content(new byte[1]))
				.andExpect(status().isOk()).andExpect(content().string(""));
	}

	@Test
	@WithMockUser(roles = "ADMIN")
	void versionsAreManagedAndLogged() throws Exception {
		when(reviewService.getData()).thenReturn(DATA);
		when(reviewService.get(ID)).thenReturn(ITEM);
		when(reviewService.review(ID)).thenReturn(new HousingImportReviewDto(ITEM, null, List.of(), List.of(), List.of(), List.of("À vérifier")));
		when(importService.purge()).thenReturn(0, 2);

		mockMvc.perform(get(URL)).andExpect(jsonPath("$.canRollback").value(true)).andExpect(jsonPath("$.imports[0].name").value("BDNB"));
		mockMvc.perform(get(URL + "/imports/" + ID)).andExpect(jsonPath("$.alerts[0]").value("À vérifier"));
		mockMvc.perform(post(URL + "/imports/" + ID + "/activation")).andExpect(status().isOk());
		verify(importService).activate(ID);
		verify(auditService).housing(AuditAction.LOGEMENTS_ACTIVATION, "BDNB 2026-02.b");
		mockMvc.perform(post(URL + "/retour")).andExpect(status().isOk());
		verify(auditService).housing(AuditAction.LOGEMENTS_VERSION_PRECEDENTE, "BDNB 2026-02.b");
		mockMvc.perform(post(URL + "/nettoyage")).andExpect(status().isOk());
		verify(auditService, never()).housing(eq(AuditAction.LOGEMENTS_NETTOYAGE), any());
		mockMvc.perform(post(URL + "/nettoyage")).andExpect(status().isOk());
		verify(auditService).housing(AuditAction.LOGEMENTS_NETTOYAGE, "Imports supprimés : 2");

		doThrow(new IllegalStateException("Un autre chargement ou une autre activation est en cours")).when(importService).rollback();
		mockMvc.perform(post(URL + "/retour")).andExpect(status().isConflict());
	}
}
