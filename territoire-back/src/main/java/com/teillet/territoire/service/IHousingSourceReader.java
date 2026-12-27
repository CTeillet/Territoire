package com.teillet.territoire.service;

import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;

import java.io.IOException;

/** Lecture d'un fichier de référence. Un fichier incomplet ou d'un format inattendu est refusé en entier. */
@FunctionalInterface
public interface IHousingSourceReader {
	HousingImportReport read(HousingImportRequest request, IHousingImportSink sink) throws IOException;
}
