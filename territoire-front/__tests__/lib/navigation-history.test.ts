import { describe, it, expect, vi, afterEach } from "vitest";
import { previousAppPath, subscribeToHistory } from "@/lib/navigation-history";
import { stubNavigationHistory } from "../test-utils";

describe("Historique de navigation", () => {
  let history: ReturnType<typeof stubNavigationHistory> | null = null;

  afterEach(() => {
    history?.restore();
    history = null;
  });

  it("donne la page précédente de l'application, paramètres compris", () => {
    history = stubNavigationHistory([
      "/territoires/retards?ville=Rennes",
      "/territoires/t1",
    ]);
    expect(previousAppPath()).toBe("/territoires/retards?ville=Rennes");
  });

  it("rien avant la première page, ni vers la connexion ou une page personnelle", () => {
    history = stubNavigationHistory(["/territoires"]);
    expect(previousAppPath()).toBeNull();
    history.navigate(["/login", "/"]);
    expect(previousAppPath()).toBeNull();
    history.navigate(["/m/jeton", "/"]);
    expect(previousAppPath()).toBeNull();
  });

  it("rien sans l'API Navigation (anciens navigateurs)", () => {
    expect(previousAppPath()).toBeNull();
  });

  it("prévient après le rendu en cours, jamais pendant : Next.js écrit l'historique dans un useInsertionEffect", async () => {
    history = stubNavigationHistory(["/territoires"]);
    const onChange = vi.fn();
    const unsubscribe = subscribeToHistory(onChange);

    history.navigate(["/territoires", "/territoires/t1"]);
    expect(onChange).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(onChange).toHaveBeenCalledTimes(1);

    // Désabonné avant la notification : plus rien
    history.navigate(["/territoires"]);
    unsubscribe();
    await Promise.resolve();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("sans l'API Navigation, suit les retours du navigateur", async () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeToHistory(onChange);

    window.dispatchEvent(new PopStateEvent("popstate"));
    await Promise.resolve();

    expect(onChange).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
