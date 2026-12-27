package com.teillet.territoire.service;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.service.impl.HousingImportService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/** Lecture des fichiers de l'IGN, de l'Arcep et d'Enedis, sans base : une simulation. */
class HousingSourceReadersTest {
	private static final String ARCEP_HEADER = "imb_id;imb_code_insee;imb_nbr_logloc;addr_code;addr_numero;addr_rep;addr_nom_voie;addr_code_insee\n";

	@TempDir
	private Path directory;
	private final HousingImportService service = new HousingImportService(null, null);

	@Test
	void arcepKeepsTheRequestedCommunes() throws IOException {
		HousingImportReport report = read(HousingSourceType.ARCEP, gzip(ARCEP_HEADER
				+ "1;91326;4;91326_1_00023;23;;Rue Wurtz;91326\n2;91326;0;91326_1_00025;25;bis;Rue Wurtz;91326\n"
				+ "3;91326;;;27;;Rue Wurtz;91326\n4;91326;-1;;29;;Rue Wurtz;91326\n;91326;2;;31;;Rue Wurtz;91326\n"
				+ "5;91477;9;91477_1_00001;1;;Rue Loin;91477\ntrop;court\n"), "91326");

		assertEquals(Map.of("91326", 4), report.groupsByCommune());
		assertEquals(4, report.housingCount());
		assertEquals(1, report.zeroGroups());
		assertEquals(2, report.withoutValueGroups(), "vide et inexploitable restent inconnus");
		assertEquals(3, report.rejects());
	}

	@Test
	void arcepFilesThatWouldGiveAWrongResultAreRefused() throws IOException {
		String row = "1;91326;4;91326_1_00023;23;;Rue Wurtz;91326\n";
		refused(HousingSourceType.ARCEP, gzip(ARCEP_HEADER + row + row), "Identifiant en double");
		refused(HousingSourceType.ARCEP, gzip(ARCEP_HEADER.replace("imb_nbr_logloc", "nombre") + row), "Colonnes absentes du fichier de l'Arcep : imb_nbr_logloc");
		refused(HousingSourceType.ARCEP, gzip(ARCEP_HEADER + row.replace("91326;", "91477;").replace(";91326", ";91477")), "Aucune donnée exploitable");
		Path file = gzip(ARCEP_HEADER + row);
		assertThrows(IllegalArgumentException.class, () -> read(HousingSourceType.ARCEP, file, "91326", "91260"), "commune absente");
		byte[] content = Files.readAllBytes(file);
		Files.write(file, Arrays.copyOf(content, content.length - 6));
		assertThrows(IOException.class, () -> read(HousingSourceType.ARCEP, file, "91326"), "fichier tronqué");
	}

	@Test
	void ignPagesAreReadOneAfterTheOther() throws IOException {
		String first = "{\"numberMatched\":3,\"features\":[" + building("a", "8") + "," + building("b", "null") + "]}";
		String second = "{\"numberMatched\":3,\"features\":[" + building("c", "0") + "]}\n{\"numberMatched\":3,\"features\":[]}";

		HousingImportReport report = read(HousingSourceType.IGN, text(first + second), "91326");

		assertEquals(3, report.groups());
		assertEquals(1, report.positiveGroups());
		assertEquals(1, report.zeroGroups());
		assertEquals(1, report.withoutValueGroups());

		refused(HousingSourceType.IGN, text(first), "Fichier incomplet : 2 lignes sur 3");
		refused(HousingSourceType.IGN, text(first + first), "Identifiant en double");
		refused(HousingSourceType.IGN, text(first + second.replace(":3", ":4")), "Pages de demandes différentes");
		refused(HousingSourceType.IGN, text("{\"exception\":\"trop de demandes\"}"), "Ce fichier n'est pas une réponse de l'IGN");
		refused(HousingSourceType.IGN, text(""), "Fichier incomplet : 0 lignes");
		refused(HousingSourceType.IGN, text("{\"numberMatched\":1,\"features\":[{\"properties\":{\"cleabs\":\"a\"}}]}"), "Champ absent : nombre_de_logements");
		assertThrows(IOException.class, () -> read(HousingSourceType.IGN, text(first + second.substring(0, 60)), "91326"));
	}

	@Test
	void enedisKeepsEachYearAndEachLine() throws IOException {
		String rows = address("18 AVENUE JACQUES CHIRAC", "2025", 13) + "," + address("18 AVENUE JACQUES CHIRAC", "2025", 33) + ","
				+ address("18 AVENUE JACQUES CHIRAC", "2024", 46) + "," + address("1 RUE LOIN", "2025", 10).replace("91326", "91477") + ","
				+ address("", "2025", 11);

		HousingImportReport report = read(HousingSourceType.ENEDIS, text("{\"total\":5,\"next\":\"https://exemple.test\",\"results\":[" + rows + "]}"), "91326");

		assertEquals(3, report.groups(), "deux lignes de la même année sont deux séries de compteurs");
		assertEquals(1, report.rejects());
		refused(HousingSourceType.ENEDIS, text("{\"total\":9,\"results\":[" + rows + "]}"), "Fichier incomplet : 5 lignes sur 9");
	}

	private static String building(String key, String count) {
		return "{\"properties\":{\"cleabs\":\"" + key + "\",\"nombre_de_logements\":" + count + ",\"appariement_fichiers_fonciers\":\"A 1.0\"}}";
	}

	private static String address(String label, String year, int count) {
		return "{\"adresse\":\"" + label + "\",\"annee\":\"" + year + "\",\"code_commune\":\"91326\",\"nombre_de_logements\":" + count + "}";
	}

	private void refused(HousingSourceType source, Path file, String message) {
		IllegalArgumentException error = assertThrows(IllegalArgumentException.class, () -> read(source, file, "91326"));
		assertTrue(error.getMessage().startsWith(message), error.getMessage());
	}

	private HousingImportReport read(HousingSourceType source, Path file, String... communes) throws IOException {
		return service.simulate(new HousingImportRequest(source, file, "2026", Set.of(communes), source.getUrl()));
	}

	private Path text(String content) throws IOException {
		return Files.writeString(directory.resolve("source.json"), content);
	}

	private Path gzip(String content) throws IOException {
		Path file = directory.resolve("source.csv.gz");
		try (GZIPOutputStream output = new GZIPOutputStream(Files.newOutputStream(file))) {
			output.write(content.getBytes(StandardCharsets.UTF_8));
		}
		return file;
	}
}
