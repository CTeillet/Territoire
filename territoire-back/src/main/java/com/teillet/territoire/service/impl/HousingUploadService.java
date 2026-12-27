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
import com.teillet.territoire.service.IHousingUploadService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.FileSystemUtils;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.text.Normalizer;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Le fichier reçu est gardé dans un dossier temporaire, un sous-dossier par envoi. Les opérations sont synchronisées :
 * l'application tourne en une seule instance.
 */
@Slf4j
@Service
public class HousingUploadService implements IHousingUploadService {
	private static final Set<HousingUploadStatus> BUSY = Set.of(HousingUploadStatus.DOWNLOADING, HousingUploadStatus.LOADING);
	static final long MAX_FILE_BYTES = 1024L * 1024 * 1024;
	/** L'interface envoie des morceaux de 5 Mo. */
	static final int MAX_CHUNK_BYTES = 8 * 1024 * 1024;
	/** À garder libre pour la base et les sauvegardes, en plus du fichier. */
	private static final long MIN_FREE_BYTES = 512L * 1024 * 1024;
	private static final String BDNB_FIRST = "Chargez et activez d'abord la BDNB : cette source la complète";
	private static final Duration KEPT = Duration.ofHours(24);
	/** Les sources ne sont interrogées qu'une fois par jour, ou une heure après un échec. */
	private static final Duration CHECKED = Duration.ofHours(24);
	private static final Duration CHECK_FAILED = Duration.ofHours(1);
	private static final Map<HousingSourceType, String> DOWNLOADS = Map.of(HousingSourceType.IGN, "ign.json",
			HousingSourceType.ARCEP, "arcep.csv.gz", HousingSourceType.ENEDIS, "enedis.json");
	/** Millésimes comparables entre eux, dans l'ordre alphabétique ; celui d'un envoi manuel est libre. */
	private static final Map<HousingSourceType, Pattern> VERSIONED = Map.of(HousingSourceType.ARCEP, Pattern.compile("\\d{4}-T[1-4]"),
			HousingSourceType.ENEDIS, Pattern.compile("\\d{4}"));
	private static final Pattern UNSAFE = Pattern.compile("[^\\p{L}\\p{N}._() -]");
	private static final Pattern ACCENTS = Pattern.compile("\\p{M}");
	private static final Pattern NOT_LETTERS = Pattern.compile("[^A-Z]+");

	private final HousingUploadRepository repository;
	private final HousingImportReviewRepository reviewRepository;
	private final CityRepository cityRepository;
	private final IHousingLoader loader;
	private final IHousingSourceClient client;
	private final Clock clock;
	private final Path root;
	private final Map<HousingSourceType, Check> checks = new ConcurrentHashMap<>();
	private Thread downloading;

	/** @param vintage null si la source n'a pas répondu */
	private record Check(Instant expiresAt, String vintage) {
	}

	public HousingUploadService(HousingUploadRepository repository, HousingImportReviewRepository reviewRepository, CityRepository cityRepository,
								IHousingLoader loader, IHousingSourceClient client, Clock clock,
								@Value("${territoire.housing.upload-directory:${java.io.tmpdir}/tms-logements}") Path root) {
		this.repository = repository;
		this.reviewRepository = reviewRepository;
		this.cityRepository = cityRepository;
		this.loader = loader;
		this.client = client;
		this.clock = clock;
		this.root = root;
	}

	@Override
	public Optional<HousingUploadDto> current() {
		return open().or(repository::findFirstByOrderByCreatedAtDesc).map(this::toDto);
	}

	@Override
	public HousingUploadDto get(UUID id) {
		return toDto(find(id));
	}

	@Override
	public synchronized HousingUploadDto create(HousingUploadRequestDto request, String author) {
		if (request.fileSize() > MAX_FILE_BYTES) {
			throw new IllegalArgumentException("Le fichier dépasse 1 Go : prenez celui d'un seul département");
		}
		requireRoom(request.fileSize());
		return toDto(save(request.source(), safeName(request.fileName()), request.fileSize(), HousingUploadStatus.RECEIVING, author));
	}

	/** Un seul fichier à la fois ; un téléchargement en échec n'en a pas laissé, et cède sa place. */
	private void requireRoom(long size) {
		Optional<HousingUpload> open = open();
		if (open.isPresent() && !failedDownload(open.get())) {
			throw new IllegalStateException("Un autre envoi est en cours : terminez-le ou abandonnez-le");
		}
		try {
			Files.createDirectories(root);
			if (Files.getFileStore(root).getUsableSpace() < size + MIN_FREE_BYTES) {
				throw new IllegalStateException("Pas assez de place sur le serveur pour ce fichier");
			}
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		open.ifPresent(repository::delete);
	}

	private static boolean failedDownload(HousingUpload upload) {
		return upload.getFileSize() == null && upload.getStatus() != HousingUploadStatus.DOWNLOADING;
	}

	private HousingUpload save(HousingSourceType source, String fileName, Long size, HousingUploadStatus status, String author) {
		Instant now = clock.instant();
		return repository.save(HousingUpload.builder().id(UUID.randomUUID()).source(source).fileName(fileName).fileSize(size).status(status)
				.author(author).createdAt(now).updatedAt(now).build());
	}

	@Override
	public synchronized HousingUploadDto download(HousingSourceType source, String author) {
		if (!DOWNLOADS.containsKey(source)) {
			throw new IllegalArgumentException("Cette source s'envoie depuis votre ordinateur : " + source.getLabel());
		}
		Set<String> communes = reviewRepository.findActivePerimeter(HousingSourceType.BDNB);
		String extent = reviewRepository.findActiveExtent().orElse(null);
		if (communes.isEmpty() || extent == null) {
			throw new IllegalStateException(BDNB_FIRST);
		}
		requireRoom(0);
		HousingUpload upload = save(source, DOWNLOADS.get(source), null, HousingUploadStatus.DOWNLOADING, author);
		upload.setPerimeter(String.join(",", communes));
		HousingUploadDto started = toDto(touch(upload));
		UUID id = upload.getId();
		Path file = file(upload);
		downloading = Thread.ofVirtual().name("logements-telechargement").start(() -> {
			String error = null;
			String vintage = null;
			try {
				Files.createDirectories(file.getParent());
				vintage = client.download(source, communes, extent, file, size -> expect(id, size));
			} catch (InterruptedException e) {
				// Abandonné ; le fil s'arrête après avoir effacé son fichier
				error = "Téléchargement interrompu";
			} catch (IOException e) {
				log.warn("Téléchargement des logements impossible ({})", source.getLabel(), e);
				error = e.getMessage();
			} catch (RuntimeException e) {
				log.error("Téléchargement des logements impossible ({})", source.getLabel(), e);
				error = "Erreur inattendue pendant le téléchargement, le détail est dans les journaux du serveur";
			}
			downloaded(id, file, vintage, communes, error);
		});
		return started;
	}

	/** Taille attendue du téléchargement, pour montrer où il en est. */
	private synchronized void expect(UUID id, long size) {
		if (Thread.currentThread().isInterrupted()) {
			return;
		}
		repository.findById(id).filter(upload -> size > 0).ifPresent(upload -> {
			upload.setFileSize(size);
			touch(upload);
		});
	}

	private synchronized void downloaded(UUID id, Path file, String vintage, Set<String> communes, String error) {
		// Un fil encore marqué interrompu casserait la connexion à la base
		Thread.interrupted();
		Optional<HousingUpload> found = repository.findById(id);
		if (found.isEmpty()) {
			// Abandonné entre-temps
			delete(id);
			return;
		}
		HousingUpload upload = found.get();
		if (error != null) {
			fail(upload, HousingUploadStatus.FAILED, error);
			return;
		}
		try {
			upload.setFileSize(Files.size(file));
			start(upload, vintage, communes);
		} catch (IOException | RuntimeException e) {
			log.error("Fichier téléchargé inutilisable", e);
			fail(upload, HousingUploadStatus.FAILED, "Le fichier téléchargé n'a pas pu être chargé, le détail est dans les journaux du serveur");
		}
	}

	/** Sans fichier à reprendre : le téléchargement est à relancer. */
	private void fail(HousingUpload upload, HousingUploadStatus status, String message) {
		upload.setFileSize(null);
		upload.setStatus(status);
		upload.setMessage(message);
		touch(upload);
		delete(upload.getId());
	}

	@Override
	public List<HousingVersionDto> newVersions() {
		Set<String> communes = reviewRepository.findActivePerimeter(HousingSourceType.BDNB);
		if (communes.isEmpty()) {
			return List.of();
		}
		List<HousingImportDto> imports = reviewRepository.findImports();
		return VERSIONED.entrySet().stream().sorted(Map.Entry.comparingByKey()).flatMap(entry -> {
			HousingSourceType source = entry.getKey();
			Optional<String> loaded = imports.stream().filter(item -> item.source() == source).map(HousingImportDto::vintage)
					.filter(vintage -> entry.getValue().matcher(vintage).matches()).max(Comparator.naturalOrder());
			// Rien de chargé, ou un millésime écrit autrement : il n'y a rien à comparer
			return loaded.flatMap(vintage -> latest(source, communes).filter(latest -> latest.compareTo(vintage) > 0))
					.map(latest -> new HousingVersionDto(source, latest)).stream();
		}).toList();
	}

	private Optional<String> latest(HousingSourceType source, Set<String> communes) {
		return Optional.ofNullable(checks.compute(source, (key, known) -> known != null && clock.instant().isBefore(known.expiresAt()) ? known
				: check(source, communes)).vintage());
	}

	private Check check(HousingSourceType source, Set<String> communes) {
		try {
			return new Check(clock.instant().plus(CHECKED), client.latestVintage(source, communes).orElse(null));
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		} catch (IOException | RuntimeException e) {
			log.warn("Dernière version inconnue ({}) : {}", source.getLabel(), e.getMessage());
		}
		return new Check(clock.instant().plus(CHECK_FAILED), null);
	}

	@Override
	public HousingUploadDto append(UUID id, long position, InputStream content) throws IOException {
		// Lu avant le verrou : un envoi lent ne bloque pas les autres appels, et une coupure n'écrit rien
		byte[] chunk = content.readNBytes(MAX_CHUNK_BYTES + 1);
		if (chunk.length > MAX_CHUNK_BYTES) {
			throw new IllegalArgumentException("Morceau trop gros : 8 Mo au plus");
		}
		return append(id, position, chunk);
	}

	private synchronized HousingUploadDto append(UUID id, long position, byte[] chunk) throws IOException {
		HousingUpload upload = find(id);
		requireIdle(upload);
		if (failedDownload(upload)) {
			throw new IllegalStateException("Ce téléchargement a échoué : relancez-le ou abandonnez-le");
		}
		Path file = file(upload);
		long received = received(upload);
		if (position != received || chunk.length == 0) {
			return toDto(upload);
		}
		if (received + chunk.length > upload.getFileSize()) {
			throw new IllegalArgumentException("Le fichier envoyé est plus gros qu'annoncé : abandonnez cet envoi et recommencez");
		}
		if (position == 0) {
			checkSignature(upload.getSource(), chunk);
			Files.createDirectories(file.getParent());
		}
		Files.write(file, chunk, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
		upload.setStatus(HousingUploadStatus.RECEIVING);
		upload.setMessage(null);
		return toDto(touch(upload));
	}

	@Override
	public List<HousingCommuneDto> communes(UUID id) throws IOException {
		HousingUpload upload = find(id);
		requireIdle(upload);
		requireComplete(upload);
		Set<String> active = reviewRepository.findActivePerimeter(upload.getSource());
		if (upload.getSource() == HousingSourceType.BDNB) {
			Set<String> cities = cityRepository.findAll().stream().map(City::getName).map(HousingUploadService::comparable).collect(Collectors.toSet());
			return BdnbArchiveReader.communes(file(upload)).stream().map(commune -> new HousingCommuneDto(commune.code(), commune.name(),
					commune.buildings(), active.isEmpty() ? cities.contains(comparable(commune.name())) : active.contains(commune.code()))).toList();
		}
		// Les autres sources complètent la BDNB : mêmes communes qu'elle
		List<HousingCommune> loaded = reviewRepository.findActiveCommunes();
		if (loaded.isEmpty()) {
			throw new IllegalStateException(BDNB_FIRST);
		}
		return loaded.stream().map(commune -> new HousingCommuneDto(commune.code(), commune.name(), commune.buildings(), true)).toList();
	}

	@Override
	public synchronized HousingUploadDto load(UUID id, HousingLoadRequestDto request) {
		HousingUpload upload = find(id);
		requireIdle(upload);
		requireComplete(upload);
		return start(upload, request.vintage().trim(), request.communes());
	}

	private HousingUploadDto start(HousingUpload upload, String vintage, Set<String> communes) {
		UUID id = upload.getId();
		HousingImportRequest load = new HousingImportRequest(upload.getSource(), file(upload), vintage, communes,
				upload.getSource().getUrl());
		upload.setVintage(load.vintage());
		upload.setPerimeter(load.perimeter());
		upload.setStatus(HousingUploadStatus.LOADING);
		upload.setMessage(null);
		HousingUploadDto started = toDto(touch(upload));
		Thread.ofVirtual().name("logements-chargement").start(() -> finish(id, run(load)));
		return started;
	}

	private HousingLoadResult run(HousingImportRequest request) {
		try {
			return loader.load(request);
		} catch (RuntimeException e) {
			log.error("Chargement des logements impossible", e);
			return HousingLoadResult.failed("Erreur inattendue pendant le chargement, le détail est dans les journaux du serveur");
		}
	}

	private synchronized void finish(UUID id, HousingLoadResult result) {
		HousingUpload upload = find(id);
		if (result.error() != null) {
			upload.setStatus(HousingUploadStatus.FAILED);
			upload.setMessage(result.error());
		} else {
			upload.setStatus(HousingUploadStatus.LOADED);
			upload.setImportId(result.importId());
			upload.setMessage(result.alreadyLoaded() ? "Ce fichier était déjà chargé pour ces communes" : null);
			delete(id);
		}
		touch(upload);
		log.info("Logements : {} {} ({})", upload.getSource().getLabel(), upload.getVintage(), upload.getStatus());
	}

	@Override
	public synchronized void cancel(UUID id) {
		HousingUpload upload = find(id);
		if (upload.getStatus() == HousingUploadStatus.DOWNLOADING) {
			downloading.interrupt();
		} else {
			requireIdle(upload);
		}
		repository.delete(upload);
		delete(id);
	}

	@Override
	public synchronized void recover() {
		open().filter(upload -> upload.getStatus() == HousingUploadStatus.LOADING).ifPresent(upload -> {
			upload.setStatus(HousingUploadStatus.INTERRUPTED);
			upload.setMessage("Chargement interrompu par un redémarrage de TMS : rien n'a changé, il est à relancer");
			touch(upload);
		});
		open().filter(upload -> upload.getStatus() == HousingUploadStatus.DOWNLOADING).ifPresent(upload ->
				fail(upload, HousingUploadStatus.INTERRUPTED, "Téléchargement interrompu par un redémarrage de TMS : rien n'a changé, il est à relancer"));
		// Fichier arrivé en entier puis perdu, par exemple avec le conteneur : il n'y a pas de suite à envoyer
		open().filter(upload -> upload.getStatus() != HousingUploadStatus.RECEIVING && upload.getFileSize() != null && received(upload) == 0)
				.ifPresent(upload -> fail(upload, HousingUploadStatus.INTERRUPTED,
						"Le fichier a été effacé par un redémarrage de TMS : rien n'a changé dans les données, il est à télécharger ou à envoyer de nouveau"));
		String kept = open().map(upload -> upload.getId().toString()).orElse("");
		if (Files.isDirectory(root)) {
			try (Stream<Path> directories = Files.list(root)) {
				directories.filter(directory -> !directory.getFileName().toString().equals(kept)).forEach(HousingUploadService::delete);
			} catch (IOException e) {
				log.warn("Anciens fichiers de logements non effacés : {}", e.getMessage());
			}
		}
	}

	@Override
	public synchronized void purgeStale() {
		Instant limit = clock.instant().minus(KEPT);
		open().filter(upload -> !BUSY.contains(upload.getStatus()) && upload.getUpdatedAt().isBefore(limit)).ifPresent(upload -> {
			log.info("Envoi de {} abandonné, sans suite depuis un jour", upload.getFileName());
			repository.delete(upload);
			delete(upload.getId());
		});
	}

	private Optional<HousingUpload> open() {
		return repository.findByStatusNot(HousingUploadStatus.LOADED).stream().findFirst();
	}

	private HousingUpload find(UUID id) {
		return repository.findById(id).orElseThrow(() -> new NotFoundException("Cet envoi n'existe plus"));
	}

	private HousingUpload touch(HousingUpload upload) {
		upload.setUpdatedAt(clock.instant());
		return repository.save(upload);
	}

	private static void requireIdle(HousingUpload upload) {
		if (upload.getStatus() == HousingUploadStatus.DOWNLOADING) {
			throw new IllegalStateException("Le téléchargement est en cours");
		}
		if (upload.getStatus() == HousingUploadStatus.LOADING) {
			throw new IllegalStateException("Le chargement est en cours");
		}
		if (upload.getStatus() == HousingUploadStatus.LOADED) {
			throw new IllegalStateException("Ce fichier est déjà chargé");
		}
	}

	private void requireComplete(HousingUpload upload) {
		if (upload.getFileSize() == null || received(upload) != upload.getFileSize()) {
			throw new IllegalStateException("Le fichier n'est pas arrivé en entier : reprenez l'envoi");
		}
	}

	/** Refuse un fichier d'un autre type dès le premier morceau, sans attendre l'envoi complet. */
	private static void checkSignature(HousingSourceType source, byte[] start) {
		boolean valid = switch (source) {
			case BDNB -> start.length > 1 && start[0] == 'P' && start[1] == 'K';
			case ARCEP -> start.length > 1 && start[0] == 0x1F && start[1] == (byte) 0x8B;
			case IGN, ENEDIS -> start[0] == '{';
		};
		if (!valid) {
			throw new IllegalArgumentException("Ce fichier ne vient pas de cette source (" + source.getLabel() + ") : " + switch (source) {
				case BDNB -> "archive .zip d'un département, au format CSV, attendue";
				case ARCEP -> "fichier .csv.gz d'un département attendu";
				case IGN, ENEDIS -> "réponse .json du service attendue";
			});
		}
	}

	private long received(HousingUpload upload) {
		Path file = file(upload);
		try {
			return Files.isRegularFile(file) ? Files.size(file) : 0;
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private Path file(HousingUpload upload) {
		return root.resolve(upload.getId().toString()).resolve(upload.getFileName());
	}

	private void delete(UUID id) {
		delete(root.resolve(id.toString()));
	}

	private static void delete(Path directory) {
		try {
			FileSystemUtils.deleteRecursively(directory);
		} catch (IOException e) {
			log.warn("Fichier de logements non effacé : {}", e.getMessage());
		}
	}

	/** Dernier élément du chemin, sans caractère qui aurait un sens pour le système de fichiers. */
	private static String safeName(String name) {
		String last = UNSAFE.matcher(name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)).replaceAll("_").strip();
		String shortened = last.length() > 150 ? last.substring(last.length() - 150).strip() : last;
		return shortened.chars().allMatch(c -> c == '.') ? "fichier" : shortened;
	}

	/** « Athis Mons » et « Athis-Mons » désignent la même commune. */
	private static String comparable(String name) {
		String plain = ACCENTS.matcher(Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFD)).replaceAll("");
		return NOT_LETTERS.matcher(plain.toUpperCase(Locale.ROOT)).replaceAll(" ").trim();
	}

	private HousingUploadDto toDto(HousingUpload upload) {
		long received = upload.getStatus() == HousingUploadStatus.LOADED ? upload.getFileSize() : received(upload);
		List<String> communes = upload.getPerimeter() == null ? List.of() : List.of(upload.getPerimeter().split(","));
		return new HousingUploadDto(upload.getId(), upload.getSource(), upload.getFileName(), upload.getFileSize(), received, upload.getStatus(),
				upload.getVintage(), communes, upload.getImportId(), upload.getMessage(), upload.getAuthor(), upload.getCreatedAt(), upload.getUpdatedAt());
	}
}
