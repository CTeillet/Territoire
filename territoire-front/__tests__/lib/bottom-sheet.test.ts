import { describe, it, expect } from "vitest";
import { keyboardInset, shouldDismissSheet } from "@/lib/bottom-sheet";

describe("volet du téléphone", () => {
  describe("fermeture par glissement", () => {
    it("ferme le volet descendu d'au moins un quart de sa hauteur", () => {
      expect(
        shouldDismissSheet({ distance: 150, height: 600, velocity: 0 })
      ).toBe(true);
      expect(
        shouldDismissSheet({ distance: 149, height: 600, velocity: 0.1 })
      ).toBe(false);
    });

    it("ferme le volet sur un coup de doigt rapide, même court", () => {
      expect(
        shouldDismissSheet({ distance: 30, height: 600, velocity: 0.5 })
      ).toBe(true);
    });

    it("ignore un simple toucher et un geste vers le haut", () => {
      expect(
        shouldDismissSheet({ distance: 5, height: 600, velocity: 2 })
      ).toBe(false);
      expect(
        shouldDismissSheet({ distance: 0, height: 600, velocity: 0 })
      ).toBe(false);
      expect(
        shouldDismissSheet({ distance: -100, height: 600, velocity: -1 })
      ).toBe(false);
    });
  });

  describe("place du clavier", () => {
    const viewport = (height: number, offsetTop = 0, scale = 1) => ({
      height,
      offsetTop,
      scale,
    });

    it("vaut 0 sans clavier", () => {
      expect(keyboardInset(viewport(844), 844)).toBe(0);
    });

    it("est la hauteur cachée sous la zone visible", () => {
      expect(keyboardInset(viewport(508), 844)).toBe(336);
      // iOS a fait défiler la zone visible pour montrer le champ
      expect(keyboardInset(viewport(408, 100), 844)).toBe(336);
    });

    it("ignore un petit écart (barre d'outils) et le zoom", () => {
      expect(keyboardInset(viewport(800), 844)).toBe(0);
      expect(keyboardInset(viewport(422, 0, 2), 844)).toBe(0);
    });
  });
});
