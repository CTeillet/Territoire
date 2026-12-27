package com.teillet.territoire.service;

import com.teillet.territoire.record.HousingAddressRow;
import com.teillet.territoire.record.HousingConstructionLinkRow;
import com.teillet.territoire.record.HousingConstructionRow;
import com.teillet.territoire.record.HousingGroupAddressRow;
import com.teillet.territoire.record.HousingGroupRow;
import com.teillet.territoire.record.HousingObservationRow;
import com.teillet.territoire.record.HousingRejectRow;

/** Destination des lignes lues : la base pour un chargement, rien ({@link #NONE}) pour une simulation. */
public interface IHousingImportSink {
	IHousingImportSink NONE = new IHousingImportSink() {
	};

	default void group(HousingGroupRow row) {
	}

	default void address(HousingAddressRow row) {
	}

	default void groupAddress(HousingGroupAddressRow row) {
	}

	default void construction(HousingConstructionRow row) {
	}

	default void constructionIgn(HousingConstructionLinkRow row) {
	}

	default void constructionAddress(HousingConstructionLinkRow row) {
	}

	default void observation(HousingObservationRow row) {
	}

	default void reject(HousingRejectRow row) {
	}
}
