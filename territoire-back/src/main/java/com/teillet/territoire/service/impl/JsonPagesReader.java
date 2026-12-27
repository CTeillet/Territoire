package com.teillet.territoire.service.impl;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingObservationRow;
import com.teillet.territoire.service.IHousingImportSink;
import com.teillet.territoire.service.IHousingSourceReader;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.MappingIterator;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.Map;

/**
 * Lit les réponses des services de l'IGN (WFS) et d'Enedis, enregistrées telles quelles, les pages à la suite dans un même
 * fichier. Chaque réponse annonce le nombre de lignes attendu : s'il en manque une seule, le fichier est refusé.
 */
class JsonPagesReader implements IHousingSourceReader {
	private static final JsonMapper MAPPER = JsonMapper.builder().build();

	@Override
	public HousingImportReport read(HousingImportRequest request, IHousingImportSink sink) throws IOException {
		boolean ign = request.source() == HousingSourceType.IGN;
		String fileName = request.file().getFileName().toString();
		ObservationCounter counter = new ObservationCounter(fileName, sink);
		Map<String, Integer> duplicates = new HashMap<>();
		long expected = -1;
		long read = 0;
		try (InputStream content = Files.newInputStream(request.file());
			 MappingIterator<JsonNode> pages = MAPPER.readerFor(JsonNode.class).readValues(content)) {
			while (pages.hasNextValue()) {
				JsonNode page = pages.nextValue();
				JsonNode rows = page.path(ign ? "features" : "results");
				JsonNode total = page.path(ign ? "numberMatched" : "total");
				if (!rows.isArray() || !total.isIntegralNumber()) {
					throw new IllegalArgumentException("Ce fichier n'est pas une réponse " + (ign ? "de l'IGN" : "d'Enedis") + " : " + fileName);
				}
				if (expected >= 0 && expected != total.longValue()) {
					throw new IllegalArgumentException("Pages de demandes différentes dans " + fileName + ", à télécharger de nouveau");
				}
				expected = total.longValue();
				for (JsonNode row : rows) {
					read++;
					if (ign) {
						readBuilding(read, row.path("properties"), counter);
					} else {
						readAddress(read, row, request, counter, duplicates);
					}
				}
			}
		} catch (JacksonException e) {
			throw new IOException("Fichier illisible ou tronqué : " + fileName, e);
		}
		if (read != expected) {
			throw new IllegalArgumentException("Fichier incomplet : " + read + " lignes sur " + Math.max(0, expected) + " annoncées");
		}
		return counter.report();
	}

	private static void readBuilding(long line, JsonNode building, ObservationCounter counter) {
		requireField(building, "nombre_de_logements");
		String key = text(building, "cleabs");
		counter.add(line, new HousingObservationRow(key, "", null, null, null,
				counter.count(line, key, text(building, "nombre_de_logements")), text(building, "appariement_fichiers_fonciers")));
	}

	private static void readAddress(long line, JsonNode row, HousingImportRequest request, ObservationCounter counter,
									Map<String, Integer> duplicates) {
		requireField(row, "nombre_de_logements");
		String commune = text(row, "code_commune");
		String label = text(row, "adresse");
		String year = text(row, "annee");
		if (!request.communes().contains(commune)) {
			return;
		}
		if (label == null || year == null || year.length() != 4) {
			counter.reject(line, label, "Adresse ou année absente");
			return;
		}
		// Une adresse peut avoir plusieurs lignes la même année : des compteurs différents, qui s'ajoutent
		String key = commune + '|' + label;
		int occurrence = duplicates.merge(year + '|' + key, 1, Integer::sum);
		counter.add(line, new HousingObservationRow(occurrence == 1 ? key : key + '|' + occurrence, year, commune, null, label,
				counter.count(line, label, text(row, "nombre_de_logements")), null));
	}

	private static void requireField(JsonNode row, String field) {
		if (!row.has(field)) {
			throw new IllegalArgumentException("Champ absent : " + field);
		}
	}

	private static String text(JsonNode row, String field) {
		JsonNode value = row.path(field);
		return value.isMissingNode() || value.isNull() || value.asString().isBlank() ? null : value.asString().trim();
	}
}
