package com.teillet.territoire.service;

import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingLoadResult;

/** Charge un fichier sans l'activer, et rend la main une fois terminé. Ne lève pas d'exception : l'échec est dans le résultat. */
@FunctionalInterface
public interface IHousingLoader {
	HousingLoadResult load(HousingImportRequest request);
}
