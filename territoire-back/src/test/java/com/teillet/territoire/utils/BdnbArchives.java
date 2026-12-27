package com.teillet.territoire.utils;

import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.UnaryOperator;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** Archives BDNB de test : dix groupes réels de Juvisy (millésime 2026-02.b), modifiables fichier par fichier. */
public final class BdnbArchives {
	private static final String[] FILES = {"batiment_groupe", "batiment_groupe_ffo_bat",
			"batiment_groupe_synthese_propriete_usage", "rel_batiment_groupe_adresse", "adresse",
			"batiment_construction", "rel_batiment_groupe_bdtopo_bat", "rel_batiment_construction_adresse"};

	private final Map<String, String> contents = new LinkedHashMap<>();

	private BdnbArchives() {
	}

	public static BdnbArchives juvisy() throws IOException {
		BdnbArchives archive = new BdnbArchives();
		for (String file : FILES) {
			archive.contents.put(file, new ClassPathResource("housing/bdnb-91326/" + file + ".csv").getContentAsString(StandardCharsets.UTF_8)
					.replace("\r\n", "\n"));
		}
		return archive;
	}

	public BdnbArchives edit(String file, UnaryOperator<String> change) {
		contents.compute(file, (name, content) -> change.apply(content));
		return this;
	}

	public BdnbArchives without(String file) {
		contents.remove(file);
		return this;
	}

	public Path write(Path path) throws IOException {
		try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(path))) {
			for (Map.Entry<String, String> file : contents.entrySet()) {
				zip.putNextEntry(new ZipEntry("csv/" + file.getKey() + ".csvt"));
				zip.write("\"String\"".getBytes(StandardCharsets.UTF_8));
				zip.putNextEntry(new ZipEntry("csv/" + file.getKey() + ".csv"));
				zip.write(("\uFEFF" + file.getValue()).getBytes(StandardCharsets.UTF_8));
			}
		}
		return path;
	}
}
