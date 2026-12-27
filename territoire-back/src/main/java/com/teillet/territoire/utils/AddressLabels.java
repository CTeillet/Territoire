package com.teillet.territoire.utils;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Libellés d'adresse rendus comparables d'une source à l'autre : « 17bis Allée de l'Étang » et « 17 B ALL ETANG ». */
public final class AddressLabels {
	private static final Pattern CITY = Pattern.compile("\\s\\d{5}\\s.*$");
	private static final Pattern ACCENTS = Pattern.compile("\\p{M}");
	private static final Pattern SEPARATORS = Pattern.compile("[^A-Z0-9]+");
	private static final Pattern SMALL_WORDS = Pattern.compile("\\b(DE|DU|DES|LA|LE|LES|L|D|ET)\\b");
	/**
	 * Numéro, répétition et voie. « B » et « bis » se confondent, comme chez Enedis : si les deux existent dans la rue, le
	 * libellé n'est plus unique et rien n'est rapproché. Le numéro seul, lui, reste une autre adresse.
	 */
	private static final Pattern NUMBER = Pattern.compile("^(\\d+) ?(BIS|TER|QUATER|[A-Z])?(?= |$)");
	private static final Map<String, String> SUFFIXES = Map.of("BIS", "B", "TER", "T", "QUATER", "Q");
	private static final Pattern WORD = Pattern.compile("[A-Z]+");
	private static final Map<String, String> WORDS = Map.ofEntries(Map.entry("ALLEE", "ALL"), Map.entry("AVENUE", "AV"),
			Map.entry("BOULEVARD", "BD"), Map.entry("PLACE", "PL"), Map.entry("CHEMIN", "CHE"), Map.entry("ROUTE", "RTE"),
			Map.entry("SQUARE", "SQ"), Map.entry("IMPASSE", "IMP"), Map.entry("RESIDENCE", "RES"), Map.entry("GENERAL", "GAL"),
			Map.entry("DOCTEUR", "DR"), Map.entry("SAINT", "ST"), Map.entry("PROFESSEUR", "PR"), Map.entry("PRESIDENT", "PDT"),
			Map.entry("CAPITAINE", "CNE"), Map.entry("MARECHAL", "MAL"));

	private AddressLabels() {
	}

	/** @return null sans numéro au début : le nom d'une voie ne désigne pas une adresse */
	public static String normalize(String label) {
		if (label == null) {
			return null;
		}
		String text = ACCENTS.matcher(Normalizer.normalize(CITY.matcher(label.trim()).replaceFirst(""), Normalizer.Form.NFD)).replaceAll("");
		text = SEPARATORS.matcher(text.toUpperCase(Locale.ROOT)).replaceAll(" ").trim();
		var number = NUMBER.matcher(text);
		if (!number.find()) {
			return null;
		}
		String suffix = number.group(2) == null ? "" : SUFFIXES.getOrDefault(number.group(2), number.group(2));
		String street = WORD.matcher(text.substring(number.end())).replaceAll(word -> WORDS.getOrDefault(word.group(), word.group()));
		street = SMALL_WORDS.matcher(street).replaceAll("").replaceAll(" +", " ").trim();
		return street.isEmpty() ? null : number.group(1) + suffix + " " + street;
	}
}
