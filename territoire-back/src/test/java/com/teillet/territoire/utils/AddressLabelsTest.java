package com.teillet.territoire.utils;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.junit.jupiter.api.Assertions.*;

class AddressLabelsTest {
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"17bis Allée de l’Étang 91260 Juvisy-sur-Orge | 17 B ALLEE DE L ETANG",
			"10 B GRANDE RUE | 10b Grande Rue 91200 Athis-Mons",
			"3 Avenue du Général de Gaulle | 3 AV GAL GAULLE",
			"8 Rue Saint-Exupéry | 8 rue saint exupery",
			"4 QUATER Place du Maréchal Foch | 4 q pl marechal foch",
	})
	void sameAddress(String a, String b) {
		assertNotNull(AddressLabels.normalize(a));
		assertEquals(AddressLabels.normalize(a), AddressLabels.normalize(b));
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"36 Avenue de la République | 36 B Avenue de la République",
			"36 A Avenue de la République | 36 B Avenue de la République",
			"3 Rue Petit | 13 Rue Petit",
			"3 Rue Petit | 3 Allée Petit",
	})
	void differentAddresses(String a, String b) {
		assertNotEquals(AddressLabels.normalize(a), AddressLabels.normalize(b));
	}

	@Test
	void labelsWithoutANumberAreNotAddresses() {
		assertNull(AddressLabels.normalize(null));
		assertNull(AddressLabels.normalize("Résidence du Parc"));
		assertNull(AddressLabels.normalize("12"));
	}
}
