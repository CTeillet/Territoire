package com.teillet.territoire.service;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.record.HousingAddressRow;
import com.teillet.territoire.record.HousingConstructionLinkRow;
import com.teillet.territoire.record.HousingConstructionRow;
import com.teillet.territoire.record.HousingGroupAddressRow;
import com.teillet.territoire.record.HousingGroupRow;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingRejectRow;
import com.teillet.territoire.service.impl.BdnbArchiveReader;
import com.teillet.territoire.utils.BdnbArchives;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class BdnbArchiveReaderTest {
	private static final String CHATILLON = "bdnb-bg-8CSM-358D-J2VV";
	private static final String SCHOLL = "bdnb-bg-EAX4-NMFT-3QKE";

	@TempDir
	private Path directory;
	private BdnbArchives archive;
	private final Sink sink = new Sink();

	@BeforeEach
	void setUp() throws IOException {
		archive = BdnbArchives.juvisy();
	}

	@Test
	void realGroupsAreReadWithTheirAddresses() throws IOException {
		HousingImportReport report = read();

		assertEquals(Map.of("91326", 10), report.groupsByCommune());
		assertEquals(6, report.positiveGroups());
		assertEquals(90 + 65 + 5 + 72 + 148 + 138, report.housingCount());
		assertEquals(0, report.rejects());
		assertEquals(90, sink.groups.get(CHATILLON).housingCount());
		assertEquals(3, sink.links.stream().filter(link -> link.groupId().equals(CHATILLON)).count());
		assertEquals(report.addresses(), sink.addresses.size());
		assertTrue(sink.addresses.stream().allMatch(address -> address.wkt().startsWith("POINT")));
	}

	@Test
	void constructionsAreReadWithTheirIgnObjectsAndAddresses() throws IOException {
		String other = "bdnb-bc-AILLEURS;%s;bdnb-bg-AILLEURS;\"91\"\n";
		archive.edit("rel_batiment_groupe_bdtopo_bat", csv -> csv + other.formatted(csv.lines().skip(1).findFirst().orElseThrow().split(";")[1]));

		HousingImportReport report = read();

		assertEquals(26, report.constructions());
		assertEquals(26, sink.constructions.size());
		assertEquals(26, sink.ignLinks.size());
		assertEquals(1, sink.ignLinks.stream().filter(HousingConstructionLinkRow::shared).count(), "objet lié à un bâtiment non gardé");
		assertTrue(sink.addressLinks.size() > 20);
		assertEquals(4, report.extent().split(",").length);
	}

	@Test
	void constructionsKeepTheirHeight() throws IOException {
		archive.edit("batiment_construction", csv -> {
			List<String> lines = new ArrayList<>(csv.lines().toList());
			List<String> header = List.of(lines.getFirst().split(";"));
			int height = header.indexOf("hauteur");
			int fictive = header.indexOf("fictive_hauteur_cstr");
			replace(lines, 1, height, "12.5");
			replace(lines, 1, fictive, "0");
			replace(lines, 2, height, "5");
			replace(lines, 2, fictive, "1");
			replace(lines, 3, height, "");
			replace(lines, 4, height, "0");
			replace(lines, 5, height, "9999");
			return String.join("\n", lines) + "\n";
		});

		read();

		assertEquals(12.5, sink.constructions.get(0).height());
		assertFalse(sink.constructions.get(0).fictiveHeight());
		assertEquals(5, sink.constructions.get(1).height());
		assertTrue(sink.constructions.get(1).fictiveHeight());
		assertEquals(26, sink.constructions.size(), "une hauteur inconnue n'écarte pas la construction");
		for (int index = 2; index < 5; index++) {
			assertNull(sink.constructions.get(index).height());
		}
	}

	private static void replace(List<String> lines, int line, int column, String value) {
		String[] cells = lines.get(line).split(";", -1);
		cells[column] = value;
		lines.set(line, String.join(";", cells));
	}

	/** Zéro, fiche absente et valeur vide sont trois états : seuls des zéros écrits dans la source valent zéro. */
	@Test
	void zeroMissingRecordAndEmptyValueStayDistinct() throws IOException {
		changeHousingCount(SCHOLL, "");

		HousingImportReport report = read();

		assertEquals(2, report.zeroGroups());
		assertEquals(2, report.withoutRecordGroups());
		assertEquals(1, report.withoutValueGroups());
		HousingGroupRow empty = sink.groups.get(SCHOLL);
		assertTrue(empty.hasLandRecord());
		assertNull(empty.housingCount());
		assertEquals(2, sink.groups.values().stream().filter(g -> !g.hasLandRecord() && g.housingCount() == null).count());
	}

	@Test
	void unusableCountIsUnknownAndReported() throws IOException {
		changeHousingCount(SCHOLL, "-3");

		assertEquals(1, read().rejects());
		assertNull(sink.groups.get(SCHOLL).housingCount());
		assertEquals("Nombre de logements inexploitable : -3", sink.rejects.getFirst().reason());
	}

	@Test
	void unusableLinesAreSetAsideWithTheirReason() throws IOException {
		archive.edit("batiment_groupe", csv -> csv
				+ line(csv, "MULTIPOLYGON (((2.3 48.6,2.4 48.6,2.4 48.7,2.3 48.6)))", "bdnb-bg-DEGRES")
				+ line(csv, "MULTIPOLYGON (((", "bdnb-bg-ILLISIBLE")
				+ line(csv, "POINT (654640 6843227)", "bdnb-bg-POINT")
				+ "trop;court\n");
		archive.edit("rel_batiment_groupe_adresse", csv -> csv + csv.lines().skip(1).findFirst().orElseThrow() + "\n");

		HousingImportReport report = read();

		assertEquals(10, report.groups());
		assertEquals(List.of("Nombre de colonnes inattendu : 2", "Coordonnées hors de la métropole en Lambert-93", "Géométrie absente ou illisible",
						"Emprise inattendue : Point"),
				sink.rejects.stream().map(HousingRejectRow::reason).filter(r -> !r.startsWith("Lien en double")).distinct().toList());
		assertEquals(1, sink.rejects.stream().filter(r -> r.reason().startsWith("Lien en double")).count());
	}

	@Test
	void invalidDrawingIsKeptAndFlagged() throws IOException {
		archive.edit("batiment_groupe", csv -> csv
				+ line(csv, "POLYGON ((654640 6843220,654650 6843230,654650 6843220,654640 6843230,654640 6843220))", "bdnb-bg-PAPILLON"));

		assertEquals(1, read().invalidGeometries());
		assertFalse(sink.groups.get("bdnb-bg-PAPILLON").validGeometry());
	}

	@Test
	void addressWithoutPositionKeepsItsLinks() throws IOException {
		String key = "91326_";
		archive.edit("adresse", csv -> csv.lines().findFirst().orElseThrow() + "\n");

		HousingImportReport report = read();

		assertTrue(report.links() > 0 && sink.links.stream().anyMatch(link -> link.banKey().startsWith(key)));
		assertEquals(sink.links.stream().map(HousingGroupAddressRow::banKey).distinct().count(), report.linksWithoutAddress());
	}

	@Test
	void filesThatWouldGiveAWrongResultAreRefused() throws IOException {
		assertRefused(archive.without("adresse"), "Fichier absent de l'archive : adresse.csv");
		assertRefused(BdnbArchives.juvisy().edit("batiment_groupe_ffo_bat", csv -> csv.replaceFirst("nb_log", "nombre")),
				"Colonnes absentes de batiment_groupe_ffo_bat.csv : nb_log");
		assertRefused(BdnbArchives.juvisy().edit("batiment_groupe_ffo_bat", csv -> csv + csv.lines().skip(1).findFirst().orElseThrow() + "\n"),
				"Clé en double dans batiment_groupe_ffo_bat.csv");
		assertRefused(BdnbArchives.juvisy().edit("batiment_groupe", csv -> csv + csv.lines().skip(1).findFirst().orElseThrow() + "\n"),
				"Clé en double dans batiment_groupe.csv");
	}

	/** Le code postal de Juvisy (91260) n'est pas son code INSEE (91326). */
	@Test
	void communeWithoutBuildingIsRefused() throws IOException {
		Path file = archive.write(directory.resolve("bdnb.zip"));
		IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
				() -> new BdnbArchiveReader().read(request(file, "91326", "91260"), sink));
		assertTrue(error.getMessage().contains("91260") && !error.getMessage().contains("91326,"), error.getMessage());
	}

	@Test
	void truncatedOrDamagedArchiveIsRefused() throws IOException {
		byte[] content = Files.readAllBytes(archive.write(directory.resolve("bdnb.zip")));
		Path truncated = Files.write(directory.resolve("tronquee.zip"), Arrays.copyOf(content, content.length / 2));
		assertThrows(IOException.class, () -> new BdnbArchiveReader().read(request(truncated, "91326"), sink));

		// Un octet changé dans les données compressées du premier CSV
		byte[] damaged = content.clone();
		damaged[content.length / 10] ^= 0x55;
		Path file = Files.write(directory.resolve("abimee.zip"), damaged);
		assertThrows(Exception.class, () -> new BdnbArchiveReader().read(request(file, "91326"), IHousingImportSink.NONE));
	}

	@Test
	void tooManyRejectsMeanAnUnexpectedFormat() {
		archive.edit("adresse", csv -> csv + "x;y\n".repeat(1001));
		assertRefused(archive, "Plus de 1000 lignes inexploitables");
	}

	@Test
	void requestIsChecked() {
		Path file = Path.of("bdnb.zip");
		assertThrows(IllegalArgumentException.class, () -> new HousingImportRequest(HousingSourceType.BDNB, file, " ", Set.of("91326"), "url"));
		assertThrows(IllegalArgumentException.class, () -> new HousingImportRequest(HousingSourceType.BDNB, file, "2026", Set.of(), "url"));
		assertThrows(IllegalArgumentException.class, () -> request(file, "Juvisy"));
		assertThrows(IllegalArgumentException.class, () -> request(file, "97105"));
		assertEquals("2A004,91326", request(file, "91326", "2A004").perimeter());
	}

	private void changeHousingCount(String groupId, String count) {
		archive.edit("batiment_groupe_ffo_bat", csv -> csv.replaceFirst("(?m)^(" + groupId + ";.*;)\\d+$", "$1" + count));
	}

	/** Ligne de batiment_groupe copiée d'une ligne existante, avec une autre emprise et un autre identifiant. */
	private static String line(String csv, String wkt, String id) {
		String model = csv.lines().filter(row -> row.contains(CHATILLON)).findFirst().orElseThrow();
		return '"' + wkt + "\";" + id + model.substring(model.indexOf(CHATILLON) + CHATILLON.length()) + "\n";
	}

	private void assertRefused(BdnbArchives refused, String message) {
		IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
				() -> new BdnbArchiveReader().read(request(refused.write(directory.resolve("bdnb.zip")), "91326"), sink));
		assertTrue(error.getMessage().startsWith(message), error.getMessage());
	}

	private HousingImportReport read() throws IOException {
		return new BdnbArchiveReader().read(request(archive.write(directory.resolve("bdnb.zip")), "91326"), sink);
	}

	private static HousingImportRequest request(Path file, String... communes) {
		return new HousingImportRequest(HousingSourceType.BDNB, file, "2026-02.b", Set.of(communes), "https://www.bdnb.io/download/");
	}

	private static final class Sink implements IHousingImportSink {
		private final Map<String, HousingGroupRow> groups = new HashMap<>();
		private final List<HousingAddressRow> addresses = new ArrayList<>();
		private final List<HousingGroupAddressRow> links = new ArrayList<>();
		private final List<HousingRejectRow> rejects = new ArrayList<>();
		private final List<HousingConstructionRow> constructions = new ArrayList<>();
		private final List<HousingConstructionLinkRow> ignLinks = new ArrayList<>();
		private final List<HousingConstructionLinkRow> addressLinks = new ArrayList<>();

		@Override
		public void construction(HousingConstructionRow row) {
			constructions.add(row);
		}

		@Override
		public void constructionIgn(HousingConstructionLinkRow row) {
			ignLinks.add(row);
		}

		@Override
		public void constructionAddress(HousingConstructionLinkRow row) {
			addressLinks.add(row);
		}

		@Override
		public void group(HousingGroupRow row) {
			groups.put(row.groupId(), row);
		}

		@Override
		public void address(HousingAddressRow row) {
			addresses.add(row);
		}

		@Override
		public void groupAddress(HousingGroupAddressRow row) {
			links.add(row);
		}

		@Override
		public void reject(HousingRejectRow row) {
			rejects.add(row);
		}
	}
}
