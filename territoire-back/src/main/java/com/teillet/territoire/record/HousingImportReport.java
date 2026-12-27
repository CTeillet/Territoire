package com.teillet.territoire.record;

import java.util.Map;

/**
 * Bilan d'une lecture de la BDNB.
 *
 * @param groupsByCommune      groupes gardés par code INSEE
 * @param positiveGroups       groupes ayant au moins un logement
 * @param housingCount         somme des logements connus
 * @param zeroGroups           groupes dont la fiche foncière indique zéro
 * @param withoutRecordGroups  groupes sans fiche foncière (nombre inconnu)
 * @param withoutValueGroups   groupes dont la fiche existe sans valeur exploitable (nombre inconnu)
 * @param linksWithoutAddress  adresses citées par un lien mais absentes de la source
 */
public record HousingImportReport(Map<String, Integer> groupsByCommune, int groups, int positiveGroups, long housingCount,
                                  int zeroGroups, int withoutRecordGroups, int withoutValueGroups, int fictiveGeometries,
                                  int invalidGeometries, int addresses, int links, int linksWithoutAddress, int rejects) {
}
