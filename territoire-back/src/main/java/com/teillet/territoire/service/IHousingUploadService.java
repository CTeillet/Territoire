package com.teillet.territoire.service;

import com.teillet.territoire.dto.HousingCommuneDto;
import com.teillet.territoire.dto.HousingLoadRequestDto;
import com.teillet.territoire.dto.HousingUploadDto;
import com.teillet.territoire.dto.HousingUploadRequestDto;
import com.teillet.territoire.dto.HousingVersionDto;
import com.teillet.territoire.enums.HousingSourceType;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Envoi d'un fichier de logements en morceaux, puis son chargement. Un seul envoi à la fois. */
public interface IHousingUploadService {
	/** Envoi en cours, sinon le dernier terminé. */
	Optional<HousingUploadDto> current();

	HousingUploadDto get(UUID id);

	HousingUploadDto create(HousingUploadRequestDto request, String author);

	/** TMS télécharge la source lui-même pour les communes de la BDNB active, puis la charge. Rend la main tout de suite. */
	HousingUploadDto download(HousingSourceType source, String author);

	/** Versions publiées plus récentes que celles chargées ; une source injoignable est passée sous silence. */
	List<HousingVersionDto> newVersions();

	/**
	 * Ajoute un morceau à la suite. Un morceau déjà reçu, ou trop en avance, est ignoré : {@code received} dit dans tous les
	 * cas d'où reprendre.
	 */
	HousingUploadDto append(UUID id, long position, InputStream content) throws IOException;

	/** Communes du fichier reçu, celles à charger étant déjà choisies. */
	List<HousingCommuneDto> communes(UUID id) throws IOException;

	/** Lance le chargement et rend la main tout de suite. */
	HousingUploadDto load(UUID id, HousingLoadRequestDto request);

	/** Abandonne l'envoi ou le téléchargement et efface le fichier. */
	void cancel(UUID id);

	/** Au démarrage : un chargement en cours a été interrompu par l'arrêt du serveur. */
	void recover();

	/** Efface les fichiers restés sans suite depuis un jour. */
	void purgeStale();
}
