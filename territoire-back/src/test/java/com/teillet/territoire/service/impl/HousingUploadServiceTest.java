package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingCommuneDto;
import com.teillet.territoire.dto.HousingImportDto;
import com.teillet.territoire.dto.HousingLoadRequestDto;
import com.teillet.territoire.dto.HousingUploadDto;
import com.teillet.territoire.dto.HousingUploadRequestDto;
import com.teillet.territoire.dto.HousingVersionDto;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.enums.HousingUploadStatus;
import com.teillet.territoire.exception.NotFoundException;
import com.teillet.territoire.model.City;
import com.teillet.territoire.model.HousingUpload;
import com.teillet.territoire.record.HousingCommune;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingLoadResult;
import com.teillet.territoire.repository.CityRepository;
import com.teillet.territoire.repository.HousingImportReviewRepository;
import com.teillet.territoire.repository.HousingUploadRepository;
import com.teillet.territoire.service.IHousingLoader;
import com.teillet.territoire.service.IHousingSourceClient;
import com.teillet.territoire.utils.BdnbArchives;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.function.LongConsumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class HousingUploadServiceTest {
	private static final Instant NOW = Instant.parse("2026-12-28T10:00:00Z");
	private static final HousingLoadRequestDto LOAD = new HousingLoadRequestDto("2026-02.b", Set.of("91326"));
	private static final UUID IMPORT = UUID.randomUUID();

	@TempDir
	private Path directory;
	private final Map<UUID, HousingUpload> rows = new ConcurrentHashMap<>();
	private final HousingUploadRepository repository = mock(HousingUploadRepository.class);
	private final HousingImportReviewRepository reviews = mock(HousingImportReviewRepository.class);
	private final CityRepository cities = mock(CityRepository.class);
	private final IHousingLoader loader = mock(IHousingLoader.class);
	private final IHousingSourceClient client = mock(IHousingSourceClient.class);
	private Path root;
	private HousingUploadService service;

	@BeforeEach
	void setUp() {
		root = directory.resolve("envois");
		service = service(NOW);
		when(repository.save(any())).thenAnswer(call -> {
			HousingUpload upload = call.getArgument(0);
			rows.put(upload.getId(), upload);
			return upload;
		});
		when(repository.findById(any())).thenAnswer(call -> Optional.ofNullable(rows.get(call.<UUID>getArgument(0))));
		when(repository.findByStatusNot(any())).thenAnswer(call -> rows.values().stream().filter(row -> row.getStatus() != call.getArgument(0)).toList());
		when(repository.findFirstByOrderByCreatedAtDesc()).thenAnswer(call -> rows.values().stream().max(Comparator.comparing(HousingUpload::getCreatedAt)));
		doAnswer(call -> rows.remove(call.<HousingUpload>getArgument(0).getId())).when(repository).delete(any());
	}

	@Test
	void chunksAreAppendedAndTheUploadResumes() throws IOException {
		assertEquals(Optional.empty(), service.current());
		HousingUploadDto upload = create(HousingSourceType.ENEDIS, "C:\\Mes documents\\ene/../dis?.json", 6);
		assertEquals("dis_.json", upload.fileName(), "ni chemin, ni caractère spécial");

		assertEquals(3, append(upload, 0, "{ab").received());
		assertEquals(3, append(upload, 0, "{ab").received(), "morceau déjà reçu");
		assertEquals(3, append(upload, 5, "f").received(), "morceau en avance : reprendre à 3");
		assertThrows(IllegalArgumentException.class, () -> append(upload, 3, "cdefgh"), "plus gros qu'annoncé");
		assertThrows(IllegalStateException.class, () -> service.load(upload.id(), LOAD), "incomplet");
		// Le serveur a redémarré entre-temps
		HousingUploadService restarted = service(NOW);
		restarted.recover();
		assertEquals(6, restarted.append(upload.id(), 3, stream("cd}")).received());

		assertEquals("{abcd}", Files.readString(file(upload)));
		assertEquals(upload.id(), restarted.current().orElseThrow().id());
	}

	@Test
	void aLostFileStartsAgain() throws IOException {
		HousingUploadDto upload = create(HousingSourceType.IGN, "ign.json", 4);
		append(upload, 0, "{ab}");
		Files.delete(file(upload));

		assertEquals(0, service.get(upload.id()).received());
		assertEquals(0, append(upload, 4, "x").received());
		assertEquals(4, append(upload, 0, "{ab}").received());
	}

	@Test
	void wrongFilesAreRefusedFromTheFirstChunk() {
		for (HousingSourceType source : HousingSourceType.values()) {
			HousingUploadDto upload = create(source, "...", 100);
			assertEquals("fichier", upload.fileName());
			assertTrue(assertThrows(IllegalArgumentException.class, () -> append(upload, 0, "<html>")).getMessage().contains(source.getLabel()));
			assertEquals(0, service.get(upload.id()).received());
			service.cancel(upload.id());
		}
		assertThrows(IllegalArgumentException.class, () -> create(HousingSourceType.BDNB, "a.zip", HousingUploadService.MAX_FILE_BYTES + 1));
		HousingUploadDto upload = create(HousingSourceType.BDNB, "a.zip", 100_000_000);
		assertThrows(IllegalArgumentException.class, () -> service.append(upload.id(), 0,
				new ByteArrayInputStream(new byte[HousingUploadService.MAX_CHUNK_BYTES + 1])));
	}

	@Test
	void oneUploadAtATimeUntilItIsCancelled() throws IOException {
		HousingUploadDto upload = create(HousingSourceType.IGN, "ign.json", 4);
		append(upload, 0, "{ab}");
		assertThrows(IllegalStateException.class, () -> create(HousingSourceType.IGN, "autre.json", 4));

		service.cancel(upload.id());

		assertFalse(Files.exists(file(upload).getParent()));
		assertThrows(NotFoundException.class, () -> service.get(upload.id()));
		assertNotNull(create(HousingSourceType.IGN, "autre.json", 4));
	}

	@Test
	void communesOfTheArchiveAreProposed() throws IOException {
		HousingUploadDto upload = sendArchive();
		when(cities.findAll()).thenReturn(List.of(City.builder().name("Juvisy sur Orgé").build()));

		HousingCommuneDto juvisy = service.communes(upload.id()).getFirst();
		assertEquals("91326", juvisy.code());
		assertEquals(10, juvisy.buildings());
		assertTrue(juvisy.selected(), "même nom que la ville");
		when(reviews.findActivePerimeter(HousingSourceType.BDNB)).thenReturn(Set.of("91027"));
		assertFalse(service.communes(upload.id()).getFirst().selected(), "l'import actif prime sur les noms");
	}

	@Test
	void otherSourcesTakeTheCommunesOfTheBdnb() throws IOException {
		HousingUploadDto upload = create(HousingSourceType.IGN, "ign.json", 4);
		append(upload, 0, "{ab}");
		assertThrows(IllegalStateException.class, () -> service.communes(upload.id()));

		when(reviews.findActiveCommunes()).thenReturn(List.of(new HousingCommune("91326", "Juvisy-sur-Orge", 10)));
		assertEquals(List.of(new HousingCommuneDto("91326", "Juvisy-sur-Orge", 10, true)), service.communes(upload.id()));
	}

	@Test
	void loadingRunsInTheBackgroundThenDeletesTheFile() throws Exception {
		HousingUploadDto upload = sendArchive();
		CountDownLatch end = new CountDownLatch(1);
		when(loader.load(any())).thenAnswer(call -> {
			end.await();
			return new HousingLoadResult(IMPORT, true, null);
		});

		HousingUploadDto started = service.load(upload.id(), LOAD);

		assertEquals(HousingUploadStatus.LOADING, started.status());
		assertEquals(List.of("91326"), started.communes());
		assertThrows(IllegalStateException.class, () -> service.load(upload.id(), LOAD));
		assertThrows(IllegalStateException.class, () -> service.cancel(upload.id()));
		end.countDown();
		HousingUploadDto done = await(upload.id());
		assertEquals(HousingUploadStatus.LOADED, done.status());
		assertEquals(IMPORT, done.importId());
		assertEquals(done.fileSize(), done.received());
		assertTrue(done.message().contains("déjà chargé"));
		assertFalse(Files.exists(file(upload)));
		assertThrows(IllegalStateException.class, () -> append(upload, 0, "PK"));
		ArgumentCaptor<HousingImportRequest> request = ArgumentCaptor.forClass(HousingImportRequest.class);
		verify(loader).load(request.capture());
		assertEquals("91326", request.getValue().perimeter());
		assertNotNull(create(HousingSourceType.BDNB, "suivant.zip", 10), "la place est libre");
	}

	@Test
	void aFailedLoadCanBeRetriedWithTheSameFile() throws Exception {
		HousingUploadDto upload = sendArchive();
		assertThrows(IllegalArgumentException.class, () -> service.load(upload.id(), new HousingLoadRequestDto("x", Set.of("abc"))));
		when(loader.load(any())).thenReturn(HousingLoadResult.failed("Aucun bâtiment")).thenThrow(new IllegalStateException("panne"))
				.thenReturn(new HousingLoadResult(IMPORT, false, null));

		service.load(upload.id(), LOAD);
		assertEquals("Aucun bâtiment", await(upload.id()).message());
		service.load(upload.id(), LOAD);
		assertTrue(await(upload.id()).message().startsWith("Erreur inattendue"));
		service.load(upload.id(), LOAD);

		HousingUploadDto done = await(upload.id());
		assertEquals(HousingUploadStatus.LOADED, done.status());
		assertNull(done.message());
	}

	@Test
	void anInterruptedLoadIsReportedAtStartup() throws IOException {
		HousingUploadDto upload = sendArchive();
		rows.get(upload.id()).setStatus(HousingUploadStatus.LOADING);
		Path orphan = Files.createDirectories(root.resolve(UUID.randomUUID().toString()));

		service(NOW).recover();

		assertEquals(HousingUploadStatus.INTERRUPTED, service.get(upload.id()).status());
		assertEquals(upload.fileSize(), service.get(upload.id()).received(), "le fichier peut être rechargé");
		assertFalse(Files.exists(orphan));
	}

	@Test
	void aFileLostByARestartIsToBeFetchedAgain() throws IOException {
		HousingUploadDto upload = sendArchive();
		rows.get(upload.id()).setStatus(HousingUploadStatus.LOADING);
		Files.delete(file(upload));

		service(NOW).recover();

		HousingUploadDto lost = service.get(upload.id());
		assertEquals(HousingUploadStatus.INTERRUPTED, lost.status());
		assertNull(lost.fileSize());
		assertTrue(lost.message().contains("effacé"));
		assertNotNull(create(HousingSourceType.IGN, "ign.json", 4), "la place est libre");
	}

	@Test
	void forgottenFilesAreDeletedAfterADay() throws IOException {
		service.purgeStale();
		HousingUploadDto upload = sendArchive();

		service(NOW.plusSeconds(23 * 3600)).purgeStale();
		assertTrue(Files.exists(file(upload)));
		service(NOW.plusSeconds(25 * 3600)).purgeStale();

		assertFalse(Files.exists(file(upload)));
		assertEquals(Optional.empty(), service.current());
	}

	@Test
	void aDownloadIsLoadedForTheCommunesOfTheBdnb() throws Exception {
		assertThrows(IllegalStateException.class, () -> service.download(HousingSourceType.IGN, "a@b.fr"), "BDNB d'abord");
		activeBdnb();
		assertThrows(IllegalArgumentException.class, () -> service.download(HousingSourceType.BDNB, "a@b.fr"));
		CountDownLatch started = new CountDownLatch(1);
		CountDownLatch end = new CountDownLatch(1);
		when(client.download(eq(HousingSourceType.IGN), eq(Set.of("91326")), eq("1,2,3,4"), any(), any())).thenAnswer(call -> {
			call.<LongConsumer>getArgument(4).accept(50);
			Files.writeString(call.getArgument(3), "{ab}");
			started.countDown();
			end.await();
			return "2026-12";
		});
		when(loader.load(any())).thenReturn(new HousingLoadResult(IMPORT, false, null));

		HousingUploadDto upload = service.download(HousingSourceType.IGN, "a@b.fr");

		assertEquals(HousingUploadStatus.DOWNLOADING, upload.status());
		started.await();
		assertEquals(50, service.get(upload.id()).fileSize());
		assertEquals(4, service.get(upload.id()).received());
		assertThrows(IllegalStateException.class, () -> append(upload, 0, "{"));
		assertThrows(IllegalStateException.class, () -> create(HousingSourceType.IGN, "a.json", 4));
		service(NOW.plusSeconds(25 * 3600)).purgeStale();
		end.countDown();
		HousingUploadDto done = await(upload.id());
		assertEquals(HousingUploadStatus.LOADED, done.status());
		assertEquals(4, done.fileSize());
		assertEquals("2026-12", done.vintage());
		assertEquals(IMPORT, done.importId());
		assertFalse(Files.exists(file(upload)));
	}

	@Test
	void aFailedDownloadLeavesItsPlace() throws Exception {
		activeBdnb();
		when(client.download(any(), any(), any(), any(), any())).thenAnswer(call -> {
			call.<LongConsumer>getArgument(4).accept(50);
			Files.writeString(call.getArgument(3), "{a");
			throw new IOException("Le service ne répond pas");
		}).thenThrow(new IllegalStateException("panne")).thenReturn("2026-12");

		HousingUploadDto failed = await(service.download(HousingSourceType.IGN, "a@b.fr").id());
		assertEquals(HousingUploadStatus.FAILED, failed.status());
		assertEquals("Le service ne répond pas", failed.message());
		assertNull(failed.fileSize());
		assertEquals(0, failed.received());
		assertThrows(IllegalStateException.class, () -> append(failed, 0, "{"));
		assertThrows(IllegalStateException.class, () -> service.load(failed.id(), LOAD));

		HousingUploadDto again = await(service.download(HousingSourceType.IGN, "a@b.fr").id());
		assertTrue(again.message().startsWith("Erreur inattendue"));
		// Pas de fichier malgré la réponse
		assertTrue(await(service.download(HousingSourceType.IGN, "a@b.fr").id()).message().contains("n'a pas pu être chargé"));
		assertEquals(1, rows.size());
		assertNotNull(create(HousingSourceType.IGN, "a.json", 4), "un envoi manuel prend aussi la place");
		assertEquals(1, rows.size());
	}

	@Test
	void aCancelledDownloadIsStoppedAndErased() throws Exception {
		activeBdnb();
		CountDownLatch started = new CountDownLatch(1);
		CountDownLatch stopped = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);
		when(client.download(any(), any(), any(), any(), any())).thenAnswer(call -> {
			Files.writeString(call.getArgument(3), "{a");
			started.countDown();
			try {
				release.await();
				return null;
			} catch (InterruptedException e) {
				stopped.countDown();
				release.await();
				throw e;
			}
		});
		HousingUploadDto upload = service.download(HousingSourceType.ENEDIS, "a@b.fr");
		started.await();
		CompletableFuture<Boolean> interrupted = new CompletableFuture<>();

		service.cancel(upload.id());
		when(repository.findById(upload.id())).thenAnswer(call -> {
			interrupted.complete(Thread.currentThread().isInterrupted());
			return Optional.empty();
		});

		assertTrue(stopped.await(10, java.util.concurrent.TimeUnit.SECONDS));
		release.countDown();
		assertFalse(interrupted.get(10, java.util.concurrent.TimeUnit.SECONDS), "sinon la connexion à la base serait cassée");
		assertEquals(Optional.empty(), service.current());
		assertFalse(Files.exists(file(upload)));
		verifyNoInteractions(loader);
	}

	@Test
	void aDownloadStoppedByARestartIsReported() throws IOException {
		HousingUploadDto upload = create(HousingSourceType.IGN, "ign.json", 4);
		append(upload, 0, "{a");
		rows.get(upload.id()).setStatus(HousingUploadStatus.DOWNLOADING);

		service(NOW).recover();

		HousingUploadDto stopped = service.get(upload.id());
		assertEquals(HousingUploadStatus.INTERRUPTED, stopped.status());
		assertNull(stopped.fileSize());
		assertFalse(Files.exists(file(upload)));
	}

	@Test
	void newVersionsAreLookedForOnceADay() throws Exception {
		assertEquals(List.of(), service.newVersions());
		activeBdnb();
		when(client.latestVintage(HousingSourceType.ARCEP, Set.of("91326"))).thenReturn(Optional.of("2026-T4"));
		when(client.latestVintage(HousingSourceType.ENEDIS, Set.of("91326"))).thenThrow(new IOException("panne")).thenReturn(Optional.of("2025"));
		assertEquals(List.of(), service.newVersions(), "rien de chargé");
		verifyNoInteractions(client);
		when(reviews.findImports()).thenReturn(List.of(imported(HousingSourceType.ARCEP, "2026-T2"), imported(HousingSourceType.ARCEP, "2026-T3"),
				imported(HousingSourceType.ENEDIS, "2024"), imported(HousingSourceType.IGN, "2026-01")));

		List<HousingVersionDto> arcep = List.of(new HousingVersionDto(HousingSourceType.ARCEP, "2026-T4"));
		assertEquals(arcep, service.newVersions());
		assertEquals(arcep, service.newVersions());
		verify(client).latestVintage(HousingSourceType.ARCEP, Set.of("91326"));
		verify(client).latestVintage(HousingSourceType.ENEDIS, Set.of("91326"));

		when(reviews.findImports()).thenReturn(List.of(imported(HousingSourceType.ARCEP, "2026-T4"), imported(HousingSourceType.ENEDIS, "décembre")));
		assertEquals(List.of(), service.newVersions(), "à jour, ou pas comparable");
	}

	private void activeBdnb() {
		when(reviews.findActivePerimeter(HousingSourceType.BDNB)).thenReturn(Set.of("91326"));
		when(reviews.findActiveExtent()).thenReturn(Optional.of("1,2,3,4"));
	}

	private static HousingImportDto imported(HousingSourceType source, String vintage) {
		return new HousingImportDto(UUID.randomUUID(), source, source.getLabel(), vintage, List.of("91326"), "a", NOW, 1, 0, true, false);
	}

	private HousingUploadService service(Instant now) {
		return new HousingUploadService(repository, reviews, cities, loader, client, Clock.fixed(now, ZoneOffset.UTC), root);
	}

	private HousingUploadDto create(HousingSourceType source, String name, long size) {
		return service.create(new HousingUploadRequestDto(source, name, size), "a@b.fr");
	}

	private HousingUploadDto append(HousingUploadDto upload, long position, String content) throws IOException {
		return service.append(upload.id(), position, stream(content));
	}

	private HousingUploadDto sendArchive() throws IOException {
		byte[] content = Files.readAllBytes(BdnbArchives.juvisy().write(directory.resolve("source.zip")));
		HousingUploadDto upload = create(HousingSourceType.BDNB, "bdnb.zip", content.length);
		service.append(upload.id(), 0, new ByteArrayInputStream(content, 0, 1000));
		return service.append(upload.id(), 1000, new ByteArrayInputStream(Arrays.copyOfRange(content, 1000, content.length)));
	}

	private HousingUploadDto await(UUID id) {
		return assertTimeoutPreemptively(java.time.Duration.ofSeconds(10), () -> {
			while (Set.of(HousingUploadStatus.DOWNLOADING, HousingUploadStatus.LOADING).contains(service.get(id).status())) {
				Thread.sleep(10);
			}
			return service.get(id);
		});
	}

	private Path file(HousingUploadDto upload) throws IOException {
		Path folder = root.resolve(upload.id().toString());
		return folder.resolve(upload.fileName());
	}

	private static InputStream stream(String content) {
		return new ByteArrayInputStream(content.getBytes(StandardCharsets.UTF_8));
	}
}
