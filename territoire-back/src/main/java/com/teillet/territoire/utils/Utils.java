package com.teillet.territoire.utils;

import java.awt.*;
import java.util.regex.Pattern;

public class Utils {
	/** Première lettre de chaque partie d'un nom, séparées par une espace ou un tiret. */
	private static final Pattern NAME_PART_START = Pattern.compile("(?<![^\\s-])\\p{L}");

	private Utils() {}

	public static String formatName(String firstName, String lastName) {
		return "%s %s".formatted(capitalize(firstName), capitalize(lastName));
	}

	/** « JEAN » -> « Jean », « MARIE-CLAIRE » -> « Marie-Claire » : même règle que la page des retards du front. */
	public static String capitalize(String str) {
		if (str == null || str.isBlank()) return "";
		return NAME_PART_START.matcher(str.toLowerCase()).replaceAll(start -> start.group().toUpperCase());
	}

	public static Color parseColor(String hex, Color fallback) {
		if (hex == null || !hex.matches("^#?[0-9A-Fa-f]{6}$")) {
			return fallback;
		}
		String clean = hex.startsWith("#") ? hex.substring(1) : hex;
		int r = Integer.parseInt(clean.substring(0, 2), 16);
		int g = Integer.parseInt(clean.substring(2, 4), 16);
		int b = Integer.parseInt(clean.substring(4, 6), 16);
		return new Color(r, g, b, 110); // alpha fixé à 110
	}
}
