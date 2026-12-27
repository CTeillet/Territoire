package com.teillet.territoire.record;

import com.teillet.territoire.enums.HousingSourceType;

import java.nio.file.Path;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * Fichier de référence à charger.
 *
 * @param file      fichier tel que la source le publie
 * @param vintage   millésime de la source, ex. 2026-02.b
 * @param communes  codes INSEE à garder (à ne pas confondre avec les codes postaux), communes limitrophes comprises
 * @param sourceUrl adresse d'où vient le fichier
 */
public record HousingImportRequest(HousingSourceType source, Path file, String vintage, Set<String> communes, String sourceUrl) {
	private static final Pattern INSEE_CODE = Pattern.compile("\\d{5}|2[AB]\\d{3}");

	public HousingImportRequest {
		if (vintage == null || vintage.isBlank()) {
			throw new IllegalArgumentException("Le millésime de la source est obligatoire");
		}
		if (communes == null || communes.isEmpty()) {
			throw new IllegalArgumentException("Au moins un code INSEE de commune est obligatoire");
		}
		for (String commune : communes) {
			if (!INSEE_CODE.matcher(commune).matches()) {
				throw new IllegalArgumentException("Code INSEE invalide : " + commune);
			}
			if (commune.startsWith("97") || commune.startsWith("98")) {
				throw new IllegalArgumentException("Commune " + commune + " hors métropole : les calculs sont en Lambert-93");
			}
		}
		communes = new TreeSet<>(communes);
	}

	/** Communes triées, pour reconnaître un périmètre déjà chargé quel que soit l'ordre demandé. */
	public String perimeter() {
		return String.join(",", communes);
	}
}
