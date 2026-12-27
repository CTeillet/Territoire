package com.teillet.territoire.service.impl;

import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingObservationRow;
import com.teillet.territoire.record.HousingRejectRow;
import com.teillet.territoire.service.IHousingImportSink;
import lombok.RequiredArgsConstructor;

import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/** Transmet les observations lues et en tient le bilan. */
@RequiredArgsConstructor
final class ObservationCounter {
	private final String fileName;
	private final IHousingImportSink sink;

	private final Set<String> seen = new HashSet<>();
	private final Map<String, Integer> byCommune = new TreeMap<>();
	private int positive;
	private int zero;
	private int unknown;
	private long housing;
	private int rejects;

	void add(long line, HousingObservationRow row) {
		if (row.key() == null || row.key().isBlank()) {
			reject(line, null, "Ligne sans identifiant");
			return;
		}
		if (!seen.add(row.period() + '|' + row.key())) {
			throw new IllegalArgumentException("Identifiant en double dans " + fileName + " : " + row.key());
		}
		if (row.inseeCode() != null) {
			byCommune.merge(row.inseeCode(), 1, Integer::sum);
		}
		if (row.housingCount() == null) {
			unknown++;
		} else if (row.housingCount() == 0) {
			zero++;
		} else {
			positive++;
			housing += row.housingCount();
		}
		sink.observation(row);
	}

	/** Nombre entier, ou null s'il est vide ou inexploitable. */
	Integer count(long line, String key, String value) {
		if (value == null || value.isBlank()) {
			return null;
		}
		try {
			int count = Integer.parseInt(value.trim());
			if (count >= 0) {
				return count;
			}
		} catch (NumberFormatException e) {
			// Signalé ci-dessous
		}
		reject(line, key, "Nombre inexploitable : " + value);
		return null;
	}

	void reject(long line, String key, String reason) {
		if (++rejects > BdnbArchiveReader.MAX_REJECTS) {
			throw new IllegalArgumentException("Plus de " + BdnbArchiveReader.MAX_REJECTS + " lignes inexploitables, format inattendu. Dernier motif : " + reason);
		}
		sink.reject(new HousingRejectRow(fileName, line, key, reason));
	}

	HousingImportReport report() {
		if (seen.isEmpty()) {
			throw new IllegalArgumentException("Aucune donnée exploitable dans " + fileName);
		}
		return HousingImportReport.observations(byCommune, seen.size(), positive, housing, zero, unknown, rejects);
	}
}
