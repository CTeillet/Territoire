package com.teillet.territoire.record;

import java.util.Map;

/**
 * Bilan d'une lecture. Pour les sources autres que la BDNB, un « groupe » est une ligne gardée.
 *
 * @param groupsByCommune      groupes gardés par code INSEE
 * @param positiveGroups       groupes ayant au moins un logement
 * @param housingCount         somme des logements connus
 * @param zeroGroups           groupes dont la fiche foncière indique zéro
 * @param withoutRecordGroups  groupes sans fiche foncière (nombre inconnu)
 * @param withoutValueGroups   groupes dont la fiche existe sans valeur exploitable (nombre inconnu)
 * @param linksWithoutAddress  adresses citées par un lien mais absentes de la source
 * @param extent               emprise des groupes en Lambert-93 (xmin,ymin,xmax,ymax), à demander à l'IGN ; null hors BDNB
 */
public record HousingImportReport(Map<String, Integer> groupsByCommune, int groups, int positiveGroups, long housingCount,
                                  int zeroGroups, int withoutRecordGroups, int withoutValueGroups, int fictiveGeometries,
                                  int invalidGeometries, int addresses, int links, int linksWithoutAddress, int constructions, String extent, int rejects) {
	public static HousingImportReport observations(Map<String, Integer> byCommune, int rows, int positive, long housing, int zero,
												   int unknown, int rejects) {
		return new HousingImportReport(byCommune, rows, positive, housing, zero, 0, unknown, 0, 0, 0, 0, 0, 0, null, rejects);
	}
}
