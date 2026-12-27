package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingCommuneDto;
import com.teillet.territoire.dto.HousingLoadRequestDto;
import com.teillet.territoire.dto.HousingUploadDto;
import com.teillet.territoire.dto.HousingUploadRequestDto;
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
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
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
	static final long MAX_FILE_BYTES = 1024L * 1024 * 1024;
	/** L'interface envoie des morceaux de 5 Mo. */
	static final int MAX_CHUNK_BYTES = 8 * 1024 * 1024;
	/** À garder libre pour la base et les sauvegardes, en plus du fichier. */
	private static final long MIN_FREE_BYTES = 512L * 1024 * 1024;
	private static final Duration KEPT = Duration.ofHours(24);
	private static final Pattern UNSAFE = Pattern.compile("[^\\p{L}\\p{N}._() -]");
	private static final Pattern ACCENTS = Pattern.compile("\\p{M}");
	private static final Pattern NOT_LETTERS = Pattern.compile("[^A-Z]+");

	private final HousingUploadRepository repository;
	private final HousingImportReviewRepository reviewRepository;
	private final CityRepository cityRepository;
	private final IHousingLoader loader;
	private final Clock clock;
	private final Path root;

	public HousingUploadService(HousingUploadRepository repository, HousingImportReviewRepository reviewRepository, CityRepository cityRepository,
								IHousingLoader loader, Clock clock,
								@Value("${territoire.housing.upload-directory:${java.io.tmpdir}/tms-logements}") Path root) {
		this.repository = repository;
		this.reviewRepository = reviewRepository;
		this.cityRepository = cityRepository;
		this.loader = loader;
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
		if (open().isPresent()) {
			throw new IllegalStateException("Un autre envoi est en cours : terminez-le ou abandonnez-le");
		}
		if (request.fileSize() > MAX_FILE_BYTES) {
			throw new IllegalArgumentException("Le fichier dépasse 1 Go : prenez celui d'un seul département");
		}
		try {
			Files.createDirectories(root);
			if (Files.getFileStore(root).getUsableSpace() < request.fileSize() + MIN_FREE_BYTES) {
				throw new IllegalStateException("Pas assez de place sur le serveur pour ce fichier");
			}
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		Instant now = clock.instant();
		return toDto(repository.save(HousingUpload.builder().id(UUID.randomUUID()).source(request.source()).fileName(safeName(request.fileName()))
				.fileSize(request.fileSize()).status(HousingUploadStatus.RECEIVING).author(author).createdAt(now).updatedAt(now).build()));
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
			throw new IllegalStateException("Chargez et activez d'abord la BDNB : cette source la complète");
		}
		return loaded.stream().map(commune -> new HousingCommuneDto(commune.code(), commune.name(), commune.buildings(), true)).toList();
	}

	@Override
	public synchronized HousingUploadDto load(UUID id, HousingLoadRequestDto request) {
		HousingUpload upload = find(id);
		requireIdle(upload);
		requireComplete(upload);
		HousingImportRequest load = new HousingImportRequest(upload.getSource(), file(upload), request.vintage().trim(), request.communes(),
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
		requireIdle(upload);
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
		open().filter(upload -> upload.getStatus() != HousingUploadStatus.LOADING && upload.getUpdatedAt().isBefore(limit)).ifPresent(upload -> {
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
		if (upload.getStatus() == HousingUploadStatus.LOADING) {
			throw new IllegalStateException("Le chargement est en cours");
		}
		if (upload.getStatus() == HousingUploadStatus.LOADED) {
			throw new IllegalStateException("Ce fichier est déjà chargé");
		}
	}

	private void requireComplete(HousingUpload upload) {
		if (received(upload) != upload.getFileSize()) {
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
