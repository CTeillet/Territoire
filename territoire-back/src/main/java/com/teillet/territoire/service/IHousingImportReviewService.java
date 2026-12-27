package com.teillet.territoire.service;

import com.teillet.territoire.dto.HousingDataDto;
import com.teillet.territoire.dto.HousingImportDto;
import com.teillet.territoire.dto.HousingImportReviewDto;

import java.util.UUID;

/** Données de logements chargées, et ce que changerait leur activation. */
public interface IHousingImportReviewService {
	HousingDataDto getData();

	HousingImportDto get(UUID importId);

	HousingImportReviewDto review(UUID importId);
}
