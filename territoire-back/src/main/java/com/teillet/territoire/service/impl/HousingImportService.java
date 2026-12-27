package com.teillet.territoire.service.impl;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingImportSummary;
import com.teillet.territoire.repository.HousingImportRepository;
import com.teillet.territoire.service.IHousingImportService;
import com.teillet.territoire.service.IHousingImportSink;
import com.teillet.territoire.service.IHousingSourceReader;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Chargement des données de référence des logements. Chaque opération tient dans une transaction : un fichier refusé en
 * cours de route ne laisse rien en base, et l'application voit l'ancienne version ou la nouvelle, jamais un mélange.
 */
@RequiredArgsConstructor
public class HousingImportService implements IHousingImportService {
	private static final IHousingSourceReader JSON_PAGES = new JsonPagesReader();
	private static final Map<HousingSourceType, IHousingSourceReader> READERS = Map.of(HousingSourceType.BDNB, new BdnbArchiveReader(),
			HousingSourceType.IGN, JSON_PAGES, HousingSourceType.ARCEP, new ArcepFileReader(), HousingSourceType.ENEDIS, JSON_PAGES);

	private final HousingImportRepository repository;
	private final TransactionTemplate transaction;

	@Override
	public HousingImportReport simulate(HousingImportRequest request) throws IOException {
		return READERS.get(request.source()).read(request, IHousingImportSink.NONE);
	}

	@Override
	public LoadResult load(HousingImportRequest request) throws IOException {
		String sha256 = sha256(request.file());
		try {
			return transaction.execute(status -> {
				lock();
				Optional<UUID> existing = repository.findImport(request, sha256);
				if (existing.isPresent()) {
					return new LoadResult(existing.get(), null);
				}
				UUID id = UUID.randomUUID();
				repository.create(id, request, sha256);
				HousingImportRepository.Writer writer = repository.writer(id);
				HousingImportReport report;
				try {
					report = READERS.get(request.source()).read(request, writer);
				} catch (IOException e) {
					throw new UncheckedIOException(e);
				}
				writer.flush();
				repository.complete(id, report);
				return new LoadResult(id, report);
			});
		} catch (UncheckedIOException e) {
			throw e.getCause();
		}
	}

	@Override
	public void activate(UUID importId) {
		transaction.executeWithoutResult(status -> {
			lock();
			String source = repository.findSource(importId)
					.orElseThrow(() -> new IllegalArgumentException("Import inconnu : " + importId));
			if (repository.isActive(importId)) {
				throw new IllegalStateException("Cet import est déjà actif");
			}
			repository.activateNewSnapshot(importId, source);
		});
	}

	@Override
	public void rollback() {
		transaction.executeWithoutResult(status -> {
			lock();
			if (!repository.activatePreviousSnapshot()) {
				throw new IllegalStateException("Aucune version précédente à réactiver");
			}
		});
	}

	@Override
	public List<HousingImportSummary> list() {
		return repository.list();
	}

	@Override
	public int purge() {
		return transaction.execute(status -> {
			lock();
			return repository.purge();
		});
	}

	private void lock() {
		if (!repository.tryLock()) {
			throw new IllegalStateException("Un autre chargement ou une autre activation est en cours");
		}
	}

	private static String sha256(Path file) throws IOException {
		try {
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			try (InputStream input = new DigestInputStream(Files.newInputStream(file), digest)) {
				input.transferTo(OutputStream.nullOutputStream());
			}
			return HexFormat.of().formatHex(digest.digest());
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}
}
