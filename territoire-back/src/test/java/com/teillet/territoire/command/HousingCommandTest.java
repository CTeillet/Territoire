package com.teillet.territoire.command;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportSummary;
import com.teillet.territoire.record.HousingLoadResult;
import com.teillet.territoire.service.IHousingImportService;
import com.teillet.territoire.service.IHousingImportService.LoadResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.*;

class HousingCommandTest {
	private static final UUID ID = UUID.randomUUID();
	private static final HousingImportReport REPORT =
			new HousingImportReport(Map.of("91326", 3087), 3087, 2289, 10531, 112, 686, 0, 11, 0, 2977, 3000, 0, 3500, "651000,6841500,656000,6846000", 0);

	@TempDir
	private Path directory;
	private final IHousingImportService service = mock(IHousingImportService.class);
	private final ByteArrayOutputStream output = new ByteArrayOutputStream();
	private String file;

	@BeforeEach
	void setUp() throws IOException {
		file = "--fichier=" + Files.createFile(directory.resolve("bdnb.zip"));
	}

	@Test
	void simulationPrintsTheReport() throws IOException {
		when(service.simulate(any())).thenReturn(REPORT);

		assertEquals(0, run("simuler", file, "--millesime=2026-02.b", "--communes=91326, 91027"));

		verify(service).simulate(argThat(request -> request.source() == HousingSourceType.BDNB && request.perimeter().equals("91027,91326")));
		assertTrue(text().contains("emprise pour l'IGN : 651000,6841500,656000,6846000"), text());
		assertTrue(text().contains("avec logements : 2289, soit 10531 logements"), text());
		assertTrue(text().contains("rien n'a été écrit"));
	}

	@Test
	void loadTellsHowToActivate() throws IOException {
		when(service.load(any())).thenReturn(new LoadResult(ID, REPORT), new LoadResult(ID, null));

		assertEquals(0, run("charger", file, "--millesime=2026-02.b", "--communes=91326", "--url=https://exemple.fr/a.zip"));
		assertTrue(text().contains("logements activer --import=" + ID));
		assertEquals(0, run("charger", file, "--millesime=2026-02.b", "--communes=91326"));
		assertTrue(text().contains("Fichier déjà chargé"));
	}

	@Test
	void loadWritesItsResultForTheApi() throws IOException {
		Path result = directory.resolve("resultat.json");
		String option = "--resultat=" + result;
		when(service.load(any())).thenReturn(new LoadResult(ID, REPORT)).thenThrow(new IllegalArgumentException("Colonnes absentes"));

		assertEquals(0, run("charger", file, "--millesime=2026-02.b", "--communes=91326", option));
		assertEquals(new HousingLoadResult(ID, false, null), JsonMapper.shared().readValue(result, HousingLoadResult.class));
		assertEquals(1, run("charger", file, "--millesime=2026-02.b", "--communes=91326", option));
		assertEquals(HousingLoadResult.failed("Colonnes absentes"), JsonMapper.shared().readValue(result, HousingLoadResult.class));
	}

	@Test
	void otherSourcesAreLoadedTheSameWay() throws IOException {
		when(service.simulate(any())).thenReturn(HousingImportReport.observations(Map.of("91326", 2948), 2948, 2900, 9000, 40, 8, 0));

		assertEquals(0, run("simuler", file, "--source=arcep", "--millesime=2026-T3", "--communes=91326"));

		verify(service).simulate(argThat(request -> request.source() == HousingSourceType.ARCEP && request.sourceUrl().contains("data.gouv.fr")));
		assertTrue(text().contains("Lignes gardées (Arcep) : 2948 {91326=2948}"), text());
		assertEquals(1, run("simuler", file, "--source=insee", "--millesime=2026-T3", "--communes=91326"));
		assertTrue(text().contains("Source inconnue : insee"), text());
	}

	@Test
	void versionsAreManaged() {
		when(service.list()).thenReturn(List.of(), List.of(
				new HousingImportSummary(ID, "BDNB", "2026-02.b", "91326", Instant.EPOCH, 3087, 10531, 0, true),
				new HousingImportSummary(UUID.randomUUID(), "IGN", "2026-12", "91326", Instant.EPOCH, 5000, 9000, 0, false)));

		assertEquals(0, run("activer", "--import=" + ID));
		assertEquals(0, run("retour"));
		assertEquals(0, run("purger"));
		assertEquals(0, run("lister"));
		assertEquals(0, run("lister"));

		verify(service).activate(ID);
		verify(service).rollback();
		verify(service).purge();
		assertTrue(text().contains("Aucun import.") && text().contains("* " + ID) && text().contains("5000 lignes"), text());
	}

	@Test
	void errorsGiveANonZeroExitCode() {
		doThrow(new IllegalStateException("Aucune version précédente à réactiver")).when(service).rollback();

		assertEquals(1, run("retour"));
		assertTrue(text().contains("Échec, rien n'a changé : Aucune version précédente"));
		assertEquals(1, run("activer"));
		assertEquals(1, run("simuler", "--fichier=absent.zip", "--millesime=x", "--communes=91326"));
		assertEquals(2, run());
		assertEquals(2, run("inconnu"));
		assertTrue(text().contains("Usage : logements"));
	}

	private int run(String... args) {
		return new HousingCommand(service, new PrintStream(output, true, StandardCharsets.UTF_8)).run(args);
	}

	private String text() {
		return output.toString(StandardCharsets.UTF_8);
	}
}
