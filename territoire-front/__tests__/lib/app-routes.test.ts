import { describe, it, expect } from "vitest";
import {
  defaultTitleOf,
  isOutsideApp,
  isTabRoot,
  parentOf,
  tabOf,
} from "@/lib/app-routes";

describe("Organisation des pages sur téléphone", () => {
  it("les pages des onglets n'ont ni bouton retour ni page parente", () => {
    for (const root of [
      "/",
      "/territoires",
      "/personnes",
      "/demandes",
      "/plus",
    ]) {
      expect(isTabRoot(root)).toBe(true);
      expect(parentOf(root)).toBeNull();
    }
    expect(isTabRoot("/territoires/t1")).toBe(false);
  });

  it("met en avant l'onglet de chaque page", () => {
    expect(tabOf("/")).toBe("/");
    expect(tabOf("/territoires")).toBe("/territoires");
    expect(tabOf("/territoires/t1")).toBe("/territoires");
    expect(tabOf("/personnes/p1")).toBe("/personnes");
    expect(tabOf("/demandes")).toBe("/demandes");
    // Listes particulières de territoires et rubriques moins fréquentes : sous « Plus »
    expect(tabOf("/territoires/retards")).toBe("/plus");
    expect(tabOf("/territoires/non-parcourus")).toBe("/plus");
    expect(tabOf("/territoires/impression")).toBe("/plus");
    expect(tabOf("/territoires/logements")).toBe("/plus");
    expect(tabOf("/territoires/logements/g1")).toBe("/plus");
    expect(parentOf("/territoires/logements/g1")).toBe(
      "/territoires/logements"
    );
    expect(defaultTitleOf("/territoires/logements/g1")).toBe("Bâtiment");
    expect(tabOf("/campagnes")).toBe("/plus");
    expect(tabOf("/campagnes/c1")).toBe("/plus");
    expect(tabOf("/statistiques")).toBe("/plus");
    expect(tabOf("/parametres")).toBe("/plus");
    expect(tabOf("/plus")).toBe("/plus");
    expect(tabOf("/login")).toBeNull();
  });

  it("sans historique, une fiche revient à sa liste et une rubrique à « Plus »", () => {
    expect(parentOf("/territoires/t1")).toBe("/territoires");
    expect(parentOf("/personnes/p1")).toBe("/personnes");
    expect(parentOf("/campagnes/c1")).toBe("/campagnes");
    expect(parentOf("/campagnes")).toBe("/plus");
    expect(parentOf("/statistiques")).toBe("/plus");
    expect(parentOf("/territoires/retards")).toBe("/plus");
    expect(parentOf("/login")).toBeNull();
  });

  it("donne un titre à chaque rubrique et aux fiches qui n'ont pas encore donné le leur", () => {
    expect(defaultTitleOf("/")).toBe("Tableau de bord");
    expect(defaultTitleOf("/territoires/retards")).toBe(
      "Territoires en retard"
    );
    expect(defaultTitleOf("/plus")).toBe("Plus");
    expect(defaultTitleOf("/territoires/t1")).toBe("Territoire");
    expect(defaultTitleOf("/personnes/p1")).toBe("Personne");
    expect(defaultTitleOf("/campagnes/c1")).toBe("Campagne");
  });

  it("la connexion et les pages personnelles sont hors de l'application", () => {
    expect(isOutsideApp("/login")).toBe(true);
    expect(isOutsideApp("/m/jeton")).toBe(true);
    expect(isOutsideApp("/personnes")).toBe(false);
  });
});
