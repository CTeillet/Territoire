package com.teillet.territoire.service;

import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingImportSummary;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public interface IHousingImportService {
	/** Lit et contrôle le fichier sans rien écrire. */
	HousingImportReport simulate(HousingImportRequest request) throws IOException;

	/** Charge le fichier, sans l'activer. Un fichier déjà chargé sur le même périmètre n'est pas rechargé. */
	LoadResult load(HousingImportRequest request) throws IOException;

	/** Crée et active une version où cet import remplace celui de la même source. */
	void activate(UUID importId);

	/** Réactive la version qui précède la version active. */
	void rollback();

	List<HousingImportSummary> list();

	/** Supprime les données qui ne servent ni à la version active ni à la précédente ; renvoie le nombre d'imports supprimés. */
	int purge();

	/** @param report null si le fichier était déjà chargé */
	record LoadResult(UUID importId, HousingImportReport report) {
		public boolean alreadyLoaded() {
			return report == null;
		}
	}
}
