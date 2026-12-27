package com.teillet.territoire.service.impl;

import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingObservationRow;
import com.teillet.territoire.service.IHousingImportSink;
import com.teillet.territoire.service.IHousingSourceReader;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.commons.io.input.BOMInputStream;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.zip.GZIPInputStream;

/**
 * Lit la base des immeubles de « Ma connexion internet » (Arcep), fichier départemental compressé. Une ligne par immeuble,
 * avec ses locaux : logements et locaux professionnels, sans distinction.
 */
class ArcepFileReader implements IHousingSourceReader {
	private static final String KEY = "imb_id";
	private static final String COUNT = "imb_nbr_logloc";
	private static final String INSEE_CODE = "addr_code_insee";
	private static final List<String> COLUMNS = List.of(KEY, "imb_code_insee", COUNT, "addr_code", "addr_numero", "addr_rep",
			"addr_nom_voie", INSEE_CODE);

	@Override
	public HousingImportReport read(HousingImportRequest request, IHousingImportSink sink) throws IOException {
		ObservationCounter counter = new ObservationCounter(request.file().getFileName().toString(), sink);
		CSVFormat format = CSVFormat.DEFAULT.builder().setDelimiter(';').setHeader().setSkipHeaderRecord(true).get();
		// La somme de contrôle de l'archive est vérifiée à la fin de la lecture : un fichier tronqué est refusé
		try (InputStream content = new GZIPInputStream(Files.newInputStream(request.file()));
			 BufferedReader reader = new BufferedReader(new InputStreamReader(BOMInputStream.builder().setInputStream(content).get(),
					 StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)));
			 CSVParser parser = format.parse(reader)) {
			List<String> missing = COLUMNS.stream().filter(column -> !parser.getHeaderMap().containsKey(column)).toList();
			if (!missing.isEmpty()) {
				throw new IllegalArgumentException("Colonnes absentes du fichier de l'Arcep : " + String.join(", ", missing));
			}
			for (CSVRecord row : parser) {
				if (!row.isConsistent()) {
					counter.reject(row.getRecordNumber(), null, "Nombre de colonnes inattendu : " + row.size());
				} else if (request.communes().contains(row.get(INSEE_CODE)) || request.communes().contains(row.get("imb_code_insee"))) {
					counter.add(row.getRecordNumber(), new HousingObservationRow(row.get(KEY), "", row.get(INSEE_CODE), text(row, "addr_code"),
							label(row), counter.count(row.getRecordNumber(), row.get(KEY), row.get(COUNT)), null));
				}
			}
		} catch (UncheckedIOException e) {
			throw e.getCause();
		}
		HousingImportReport report = counter.report();
		Set<String> absent = new TreeSet<>(request.communes());
		absent.removeAll(report.groupsByCommune().keySet());
		if (!absent.isEmpty()) {
			throw new IllegalArgumentException("Aucun immeuble dans ce fichier pour les communes : " + String.join(", ", absent));
		}
		return report;
	}

	private static String label(CSVRecord row) {
		return Stream.of(text(row, "addr_numero"), text(row, "addr_rep"), text(row, "addr_nom_voie")).filter(part -> part != null)
				.collect(Collectors.joining(" "));
	}

	private static String text(CSVRecord row, String column) {
		String value = row.get(column);
		return value == null || value.isBlank() ? null : value.trim();
	}
}
