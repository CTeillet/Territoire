package com.teillet.territoire.service;

import com.teillet.territoire.record.HousingAddressRow;
import com.teillet.territoire.record.HousingGroupAddressRow;
import com.teillet.territoire.record.HousingGroupRow;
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

	default void reject(HousingRejectRow row) {
	}
}
