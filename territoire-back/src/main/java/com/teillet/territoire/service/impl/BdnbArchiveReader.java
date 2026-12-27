package com.teillet.territoire.service.impl;

import com.teillet.territoire.record.HousingAddressRow;
import com.teillet.territoire.record.HousingCommune;
import com.teillet.territoire.record.HousingConstructionLinkRow;
import com.teillet.territoire.record.HousingConstructionRow;
import com.teillet.territoire.record.HousingGroupAddressRow;
import com.teillet.territoire.record.HousingGroupRow;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingRejectRow;
import com.teillet.territoire.service.IHousingImportSink;
import com.teillet.territoire.service.IHousingSourceReader;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.commons.io.input.BOMInputStream;
import org.locationtech.jts.geom.Envelope;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.MultiPolygon;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.Polygon;
import org.locationtech.jts.io.ParseException;
import org.locationtech.jts.io.WKTReader;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.zip.CRC32;
import java.util.zip.CheckedInputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/**
 * Lit une archive départementale de la BDNB (CSV séparés par des points-virgules) en ne gardant que les communes
 * demandées. Les fichiers sont lus en flux, sans être extraits sur le disque.
 * <p>
 * Une ligne inexploitable est mise de côté avec son motif. Le fichier entier est refusé quand le résultat serait faux
 * sans que cela se voie : archive tronquée, colonne disparue, clé en double, commune absente.
 */
public class BdnbArchiveReader implements IHousingSourceReader {
	/** Au-delà, le format a sans doute changé. */
	static final int MAX_REJECTS = 1000;
	/** Taille décompressée maximale d'un fichier (le plus gros du département 91 fait 130 Mo). */
	private static final long MAX_ENTRY_BYTES = 2L * 1024 * 1024 * 1024;
	/** En mètres ; au-delà, ce n'est pas un bâtiment (la tour First, la plus haute de France, en fait 231). */
	private static final double MAX_HEIGHT = 350;
	/** Emprise large de la métropole en Lambert-93 : repère un fichier livré dans une autre projection. */
	private static final Envelope LAMBERT_93 = new Envelope(0, 1_300_000, 6_000_000, 7_200_000);

	private static final String GROUPS = "batiment_groupe";
	private static final String LAND_RECORDS = "batiment_groupe_ffo_bat";
	private static final String USAGES = "batiment_groupe_synthese_propriete_usage";
	private static final String LINKS = "rel_batiment_groupe_adresse";
	private static final String ADDRESSES = "adresse";
	private static final String CONSTRUCTIONS = "batiment_construction";
	private static final String CONSTRUCTION_IGN = "rel_batiment_groupe_bdtopo_bat";
	private static final String CONSTRUCTION_ADDRESSES = "rel_batiment_construction_adresse";
	private static final String CONSTRUCTION_ID = "batiment_construction_id";
	private static final String CLEABS = "bdtopo_bat_cleabs";
	private static final String GROUP_ID = "batiment_groupe_id";
	private static final String INSEE_CODE = "code_commune_insee";
	private static final String BAN_KEY = "cle_interop_adr";

	@Override
	public HousingImportReport read(HousingImportRequest request, IHousingImportSink sink) throws IOException {
		try (ZipFile archive = open(request.file())) {
			return new Reading(archive, request.communes(), sink).run();
		} catch (UncheckedIOException e) {
			// Guillemets mal fermés, flux compressé abîmé : commons-csv enveloppe l'erreur
			throw e.getCause();
		}
	}

	/** Communes de l'archive, par nom : une seule lecture du fichier des groupes, quelques secondes au plus. */
	static List<HousingCommune> communes(Path file) throws IOException {
		try (ZipFile archive = open(file)) {
			return new Reading(archive, Set.of(), IHousingImportSink.NONE).communes();
		} catch (UncheckedIOException e) {
			throw e.getCause();
		}
	}

	private static ZipFile open(Path file) throws IOException {
		try {
			return new ZipFile(file.toFile());
		} catch (ZipException e) {
			throw new IOException("Archive illisible ou tronquée : " + file.getFileName(), e);
		}
	}

	private record LandRecord(Integer housingCount, String usage) {
	}

	@FunctionalInterface
	private interface RowHandler {
		void accept(CSVRecord row);
	}

	private static final class Reading {
		private final ZipFile archive;
		private final Set<String> communes;
		private final IHousingImportSink sink;
		private final WKTReader wktReader = new WKTReader();

		private final Map<String, Integer> groupsByCommune = new TreeMap<>();
		private int groups;
		private int positiveGroups;
		private long housingCount;
		private int zeroGroups;
		private int withoutRecordGroups;
		private int withoutValueGroups;
		private int fictiveGeometries;
		private int invalidGeometries;
		private final Envelope extent = new Envelope();
		private int links;
		private int rejects;

		private Reading(ZipFile archive, Set<String> communes, IHousingImportSink sink) {
			this.archive = archive;
			this.communes = communes;
			this.sink = sink;
		}

		private HousingImportReport run() throws IOException {
			Set<String> selected = selectGroups();
			Map<String, LandRecord> landRecords = readLandRecords(selected);
			Map<String, String> usages = readUsages(selected);
			Set<String> loaded = readGroups(selected, landRecords, usages);
			Set<String> linkedKeys = readLinks(loaded);
			Set<String> addresses = readAddresses(linkedKeys);
			Map<String, String> constructions = readConstructions(loaded);
			readIgnLinks(constructions);
			readConstructionAddresses(constructions.keySet());
			int linksWithoutAddress = (int) linkedKeys.stream().filter(key -> !addresses.contains(key)).count();
			return new HousingImportReport(groupsByCommune, groups, positiveGroups, housingCount, zeroGroups,
					withoutRecordGroups, withoutValueGroups, fictiveGeometries, invalidGeometries, addresses.size(),
					links, linksWithoutAddress, constructions.size(), extent(), rejects);
		}

		private List<HousingCommune> communes() throws IOException {
			Map<String, HousingCommune> found = new HashMap<>();
			forEachRow(GROUPS, List.of(INSEE_CODE, "libelle_commune_insee"), row -> {
				String code = row.get(INSEE_CODE);
				HousingCommune known = found.get(code);
				found.put(code, new HousingCommune(code, known == null ? row.get("libelle_commune_insee") : known.name(),
						known == null ? 1 : known.buildings() + 1));
			});
			return found.values().stream().sorted(Comparator.comparing(HousingCommune::name).thenComparing(HousingCommune::code)).toList();
		}

		/** Premier passage : identifiants des groupes des communes demandées, pour ne garder qu'eux des autres fichiers. */
		private Set<String> selectGroups() throws IOException {
			Set<String> selected = new HashSet<>();
			Set<String> found = new HashSet<>();
			forEachRow(GROUPS, List.of(GROUP_ID, INSEE_CODE), row -> {
				String commune = row.get(INSEE_CODE);
				if (communes.contains(commune)) {
					requireUnique(selected.add(row.get(GROUP_ID)), GROUPS, row.get(GROUP_ID));
					found.add(commune);
				}
			});
			Set<String> missing = new TreeSet<>(communes);
			missing.removeAll(found);
			if (!missing.isEmpty()) {
				throw new IllegalArgumentException("Aucun bâtiment dans ce fichier pour les communes : " + String.join(", ", missing)
						+ " (code INSEE attendu, pas le code postal)");
			}
			return selected;
		}

		private Map<String, LandRecord> readLandRecords(Set<String> selected) throws IOException {
			Map<String, LandRecord> records = new HashMap<>();
			forEachRow(LAND_RECORDS, List.of(GROUP_ID, "nb_log", "usage_niveau_1_txt"), row -> {
				String id = row.get(GROUP_ID);
				if (!selected.contains(id)) {
					return;
				}
				LandRecord landRecord = new LandRecord(housingCount(row, id), text(row, "usage_niveau_1_txt"));
				requireUnique(records.put(id, landRecord) == null, LAND_RECORDS, id);
			});
			return records;
		}

		/** Nombre de logements, ou null s'il est vide ou inexploitable : le groupe est alors gardé comme inconnu. */
		private Integer housingCount(CSVRecord row, String id) {
			String value = text(row, "nb_log");
			if (value == null) {
				return null;
			}
			try {
				int count = Integer.parseInt(value);
				if (count >= 0) {
					return count;
				}
			} catch (NumberFormatException e) {
				// Signalé ci-dessous
			}
			reject(LAND_RECORDS, row, id, "Nombre de logements inexploitable : " + value);
			return null;
		}

		private Map<String, String> readUsages(Set<String> selected) throws IOException {
			Map<String, String> usages = new HashMap<>();
			forEachRow(USAGES, List.of(GROUP_ID, "usage_principal_bdnb_open"), row -> {
				String id = row.get(GROUP_ID);
				if (selected.contains(id)) {
					usages.put(id, text(row, "usage_principal_bdnb_open"));
				}
			});
			return usages;
		}

		private Set<String> readGroups(Set<String> selected, Map<String, LandRecord> landRecords,
		                               Map<String, String> usages) throws IOException {
			Set<String> loaded = new HashSet<>();
			forEachRow(GROUPS, List.of(GROUP_ID, INSEE_CODE, "geom_groupe", "contient_fictive_geom_groupe"), row -> {
				String id = row.get(GROUP_ID);
				if (!selected.contains(id)) {
					return;
				}
				Geometry geometry = geometry(GROUPS, row, id, "geom_groupe");
				if (geometry == null) {
					return;
				}
				if (!(geometry instanceof Polygon || geometry instanceof MultiPolygon)) {
					reject(GROUPS, row, id, "Emprise inattendue : " + geometry.getGeometryType());
					return;
				}
				LandRecord landRecord = landRecords.get(id);
				HousingGroupRow group = new HousingGroupRow(id, row.get(INSEE_CODE),
						landRecord == null ? null : landRecord.housingCount(), landRecord != null,
						landRecord == null ? null : landRecord.usage(), usages.get(id),
						!"0".equals(row.get("contient_fictive_geom_groupe")), geometry.isValid(), row.get("geom_groupe"));
				count(group);
				loaded.add(id);
				extent.expandToInclude(geometry.getEnvelopeInternal());
				sink.group(group);
			});
			return loaded;
		}

		private void count(HousingGroupRow group) {
			groups++;
			groupsByCommune.merge(group.inseeCode(), 1, Integer::sum);
			if (!group.hasLandRecord()) {
				withoutRecordGroups++;
			} else if (group.housingCount() == null) {
				withoutValueGroups++;
			} else if (group.housingCount() == 0) {
				zeroGroups++;
			} else {
				positiveGroups++;
				housingCount += group.housingCount();
			}
			if (group.fictiveGeometry()) {
				fictiveGeometries++;
			}
			if (!group.validGeometry()) {
				invalidGeometries++;
			}
		}

		private Set<String> readLinks(Set<String> loaded) throws IOException {
			Set<String> linkedKeys = new HashSet<>();
			Set<String> seen = new HashSet<>();
			forEachRow(LINKS, List.of(GROUP_ID, BAN_KEY, "origine", "fiabilite"), row -> {
				String id = row.get(GROUP_ID);
				String key = row.get(BAN_KEY);
				if (!loaded.contains(id)) {
					return;
				}
				if (key.isBlank()) {
					reject(LINKS, row, id, "Lien sans clé d'adresse");
				} else if (!seen.add(id + '|' + key)) {
					reject(LINKS, row, id, "Lien en double vers l'adresse " + key);
				} else {
					links++;
					linkedKeys.add(key);
					sink.groupAddress(new HousingGroupAddressRow(id, key, text(row, "origine"), text(row, "fiabilite")));
				}
			});
			return linkedKeys;
		}

		/** Adresses des communes demandées, et celles d'à côté qui desservent un groupe gardé. */
		private Set<String> readAddresses(Set<String> linkedKeys) throws IOException {
			Set<String> addresses = new HashSet<>();
			forEachRow(ADDRESSES, List.of("WKT", BAN_KEY, INSEE_CODE, "libelle_adresse"), row -> {
				String key = row.get(BAN_KEY);
				if (key.isBlank() || !(linkedKeys.contains(key) || communes.contains(row.get(INSEE_CODE)))) {
					return;
				}
				requireUnique(addresses.add(key), ADDRESSES, key);
				String wkt = text(row, "WKT");
				if (wkt != null && !(geometry(ADDRESSES, row, key, "WKT") instanceof Point)) {
					// Adresse gardée sans position : son libellé et ses liens restent utiles
					wkt = null;
				}
				sink.address(new HousingAddressRow(key, text(row, INSEE_CODE), text(row, "libelle_adresse"), wkt));
			});
			return addresses;
		}

		/** @return le groupe de chaque construction gardée */
		private Map<String, String> readConstructions(Set<String> loaded) throws IOException {
			Map<String, String> constructions = new HashMap<>();
			forEachRow(CONSTRUCTIONS, List.of("WKT", CONSTRUCTION_ID, GROUP_ID, "fictive_geom_cstr", "hauteur", "fictive_hauteur_cstr"), row -> {
				String id = row.get(CONSTRUCTION_ID);
				if (!loaded.contains(row.get(GROUP_ID))) {
					return;
				}
				Geometry geometry = geometry(CONSTRUCTIONS, row, id, "WKT");
				if (geometry == null) {
					return;
				}
				if (!(geometry instanceof Polygon || geometry instanceof MultiPolygon)) {
					reject(CONSTRUCTIONS, row, id, "Emprise inattendue : " + geometry.getGeometryType());
					return;
				}
				requireUnique(constructions.put(id, row.get(GROUP_ID)) == null, CONSTRUCTIONS, id);
				sink.construction(new HousingConstructionRow(id, row.get(GROUP_ID), !"0".equals(row.get("fictive_geom_cstr")),
						height(row), !"0".equals(row.get("fictive_hauteur_cstr")), row.get("WKT")));
			});
			return constructions;
		}

		/** Une hauteur absurde n'empêche pas de garder la construction : elle est seulement inconnue. */
		private static Double height(CSVRecord row) {
			try {
				double height = Double.parseDouble(row.get("hauteur"));
				return height > 0 && height <= MAX_HEIGHT ? height : null;
			} catch (NumberFormatException e) {
				return null;
			}
		}

		/** En deux passages : un objet IGN peut aussi correspondre à un bâtiment d'une commune qui n'est pas gardée. */
		private void readIgnLinks(Map<String, String> constructions) throws IOException {
			List<String> columns = List.of(CONSTRUCTION_ID, CLEABS, GROUP_ID);
			Set<String> kept = new HashSet<>();
			forEachRow(CONSTRUCTION_IGN, columns, row -> {
				if (constructions.containsKey(row.get(CONSTRUCTION_ID)) && !row.get(CLEABS).isBlank()) {
					kept.add(row.get(CLEABS));
				}
			});
			Map<String, Set<String>> groupsByObject = new HashMap<>();
			Set<HousingConstructionLinkRow> ignLinks = new LinkedHashSet<>();
			forEachRow(CONSTRUCTION_IGN, columns, row -> {
				String key = row.get(CLEABS);
				if (kept.contains(key)) {
					groupsByObject.computeIfAbsent(key, object -> new HashSet<>()).add(row.get(GROUP_ID));
					if (constructions.containsKey(row.get(CONSTRUCTION_ID))) {
						ignLinks.add(new HousingConstructionLinkRow(row.get(CONSTRUCTION_ID), key, false));
					}
				}
			});
			ignLinks.forEach(link -> sink.constructionIgn(
					new HousingConstructionLinkRow(link.constructionId(), link.key(), groupsByObject.get(link.key()).size() > 1)));
		}

		private void readConstructionAddresses(Set<String> constructions) throws IOException {
			Set<HousingConstructionLinkRow> addressLinks = new HashSet<>();
			forEachRow(CONSTRUCTION_ADDRESSES, List.of(CONSTRUCTION_ID, BAN_KEY), row -> {
				HousingConstructionLinkRow link = new HousingConstructionLinkRow(row.get(CONSTRUCTION_ID), row.get(BAN_KEY), false);
				if (constructions.contains(link.constructionId()) && !link.key().isBlank() && addressLinks.add(link)) {
					sink.constructionAddress(link);
				}
			});
		}

		private String extent() {
			return extent.isNull() ? null : String.format(Locale.ROOT, "%.0f,%.0f,%.0f,%.0f", Math.floor(extent.getMinX()),
					Math.floor(extent.getMinY()), Math.ceil(extent.getMaxX()), Math.ceil(extent.getMaxY()));
		}

		/** Géométrie lue, ou null si elle est illisible, vide ou hors métropole (la ligne est alors mise de côté). */
		private Geometry geometry(String file, CSVRecord row, String key, String column) {
			try {
				Geometry geometry = wktReader.read(row.get(column));
				if (geometry != null && !geometry.isEmpty()) {
					if (LAMBERT_93.contains(geometry.getEnvelopeInternal())) {
						return geometry;
					}
					reject(file, row, key, "Coordonnées hors de la métropole en Lambert-93");
					return null;
				}
			} catch (ParseException | IllegalArgumentException e) {
				// Signalé ci-dessous
			}
			reject(file, row, key, "Géométrie absente ou illisible");
			return null;
		}

		private void forEachRow(String name, List<String> columns, RowHandler handler) throws IOException {
			String fileName = name + ".csv";
			ZipEntry entry = archive.stream()
					.filter(candidate -> candidate.getName().equals(fileName) || candidate.getName().endsWith("/" + fileName))
					.findFirst()
					.orElseThrow(() -> new IllegalArgumentException("Fichier absent de l'archive : " + fileName));
			if (entry.getSize() > MAX_ENTRY_BYTES) {
				throw new IllegalArgumentException("Fichier trop volumineux : " + fileName);
			}
			CheckedInputStream content = new CheckedInputStream(archive.getInputStream(entry), new CRC32());
			CSVFormat format = CSVFormat.DEFAULT.builder().setDelimiter(';').setHeader().setSkipHeaderRecord(true).get();
			try (BufferedReader reader = new BufferedReader(new InputStreamReader(
					BOMInputStream.builder().setInputStream(content).get(),
					// Encodage inattendu : refusé plutôt que remplacé par des caractères inconnus
					StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)));
			     CSVParser parser = format.parse(reader)) {
				List<String> missing = columns.stream().filter(column -> !parser.getHeaderMap().containsKey(column)).toList();
				if (!missing.isEmpty()) {
					throw new IllegalArgumentException("Colonnes absentes de " + fileName + " : " + String.join(", ", missing));
				}
				for (CSVRecord row : parser) {
					if (row.isConsistent()) {
						handler.accept(row);
					} else {
						reject(name, row, null, "Nombre de colonnes inattendu : " + row.size());
					}
				}
			}
			// ZipFile ne vérifie pas la somme de contrôle : un fichier abîmé passerait pour complet
			if (content.getChecksum().getValue() != entry.getCrc()) {
				throw new IOException("Fichier abîmé dans l'archive : " + fileName);
			}
		}

		private void requireUnique(boolean unique, String file, String key) {
			if (!unique) {
				throw new IllegalArgumentException("Clé en double dans " + file + ".csv : " + key);
			}
		}

		private void reject(String file, CSVRecord row, String key, String reason) {
			if (++rejects > MAX_REJECTS) {
				throw new IllegalArgumentException("Plus de " + MAX_REJECTS + " lignes inexploitables, format inattendu. Dernier motif : "
						+ reason + " (" + file + ".csv)");
			}
			sink.reject(new HousingRejectRow(file + ".csv", row.getRecordNumber(), key, reason));
		}

		private static String text(CSVRecord row, String column) {
			String value = row.get(column);
			return value == null || value.isBlank() ? null : value.trim();
		}
	}
}
