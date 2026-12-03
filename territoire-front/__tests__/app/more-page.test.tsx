import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MorePage from "@/app/(app)/plus/page";
import * as authFetchModule from "@/utils/auth-fetch";
import { renderWithRole } from "../test-utils";
import { stubNativeApp, unstubNativeApp } from "../mocks/ios";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
// Le dialogue est testé à part : on vérifie seulement son ouverture et la reconnexion demandée
vi.mock("@/components/change-password-dialog", () => ({
  default: ({ open, onChanged }: { open: boolean; onChanged: () => void }) =>
    open ? <button onClick={onChanged}>simuler changement</button> : null,
}));

describe("Page Plus", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
  });

  afterEach(() => {
    unstubNativeApp();
  });

  it("liste les rubriques absentes de la barre d'onglets", () => {
    renderWithRole(<MorePage />, "ADMIN");

    expect(
      screen.getByRole("heading", { level: 1, name: "Plus" })
    ).toBeInTheDocument();
    for (const [name, href] of [
      ["Territoires en retard", "/territoires/retards"],
      ["Territoires non parcourus", "/territoires/non-parcourus"],
      ["Impression des cartes", "/territoires/impression"],
      ["Campagnes", "/campagnes"],
      ["Statistiques", "/statistiques"],
      ["Paramètres", "/parametres"],
    ]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    // Déjà dans la barre d'onglets
    expect(screen.queryByRole("link", { name: "Personnes" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Demandes" })).toBeNull();
  });

  it("affiche le compte et se déconnecte en révoquant les jetons", async () => {
    const logoutRequest = vi
      .spyOn(authFetchModule, "logoutRequest")
      .mockResolvedValue();
    const { store } = renderWithRole(<MorePage />, "UTILISATEUR");

    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("a@b.fr")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Se déconnecter" })
    );

    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
    expect(logoutRequest).toHaveBeenCalled();
    expect(store.getState().auth.user).toBeNull();
  });

  it("change le mot de passe puis renvoie à la connexion", async () => {
    const { store } = renderWithRole(<MorePage />, "UTILISATEUR");

    await userEvent.click(
      screen.getByRole("button", { name: "Changer mon mot de passe" })
    );
    await userEvent.click(screen.getByText("simuler changement"));

    expect(store.getState().auth.token).toBeNull();
    expect(push).toHaveBeenCalledWith("/login");
  });

  it("dans l'app iOS, ouvre l'écran de l'imprimante d'étiquettes", async () => {
    const postMessage = stubNativeApp();
    renderWithRole(<MorePage />, "ADMIN");

    await userEvent.click(
      screen.getByRole("button", { name: "Imprimante d'étiquettes" })
    );

    expect(postMessage).toHaveBeenCalledWith({ action: "openSettings" });
  });

  it("sans l'app iOS, ni imprimante ni réglage de l'app", () => {
    renderWithRole(<MorePage />, "ADMIN");

    expect(
      screen.queryByRole("button", { name: "Imprimante d'étiquettes" })
    ).toBeNull();
  });

  it("renvoie à la connexion sans session", async () => {
    const { container } = renderWithRole(<MorePage />, null);

    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });
});
