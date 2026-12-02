import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { act, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { useSelector } from "react-redux";
import PublicAccessLayout, {
  metadata as publicMetadata,
} from "@/app/m/[token]/layout";
import AppLayout, { viewport as appViewport } from "@/app/(app)/layout";
import RootLayout, { metadata as rootMetadata } from "@/app/layout";
import type { RootState } from "@/store/store";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "font-sans" }),
  Geist_Mono: () => ({ variable: "font-mono" }),
}));
vi.mock("@/components/app-sidebar", () => ({
  AppSidebar: () => <nav>menu</nav>,
}));
// Recherche rapide testée à part (elle lit le store)
vi.mock("@/components/quick-search", () => ({
  QuickSearch: () => null,
  QuickSearchButton: () => null,
}));
// Bandeau WhatsApp testé à part (il lit le rôle dans le store)
vi.mock("@/components/whatsapp-status-banner", () => ({
  WhatsAppStatusBanner: () => null,
}));
// Barres du téléphone testées à part (elles lisent la session dans le store)
vi.mock("@/components/mobile-nav/mobile-top-bar", () => ({
  MobileTopBar: () => null,
}));
vi.mock("@/components/mobile-nav/mobile-tab-bar", () => ({
  MobileTabBar: () => null,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));

const user = { id: "u1", email: "a@b.fr", username: "Alice", role: "ADMIN" };
const expire = () => {
  document.cookie = "token=; Max-Age=0";
  document.cookie = "user=; Max-Age=0";
};

describe("Mises en page", () => {
  it("la page personnelle n'est pas indexée et seul son domaine est transmis en Referer", () => {
    expect(publicMetadata.robots).toEqual({ index: false, follow: false });
    // Jamais le chemin (qui contient le jeton), mais un Referer quand même : les tuiles OSM l'exigent
    expect(publicMetadata.referrer).toBe("strict-origin");

    render(<PublicAccessLayout>contenu</PublicAccessLayout>);
    expect(screen.getByRole("main")).toHaveTextContent("contenu");
  });

  it("l'application de gestion affiche la barre latérale", () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    render(<AppLayout>page</AppLayout>);

    expect(screen.getByRole("navigation")).toHaveTextContent("menu");
    expect(screen.getByRole("main")).toHaveTextContent("page");
    expect(
      screen.getByRole("button", { name: "Toggle Sidebar" })
    ).toBeInTheDocument();
  });

  it("l'application de gestion occupe tout l'écran de l'iPhone, zones sûres comprises", () => {
    expect(appViewport).toEqual({
      width: "device-width",
      initialScale: 1,
      viewportFit: "cover",
    });
  });

  it("ne rend la page qu'après l'hydratation : la session, inconnue du serveur, ne la fait plus échouer", async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    // Comme la page Paramètres : le serveur, sans session, rendrait d'autres onglets que le navigateur
    const html = renderToString(
      <AppLayout>
        <p>Données</p>
      </AppLayout>
    );
    expect(html).not.toContain("Données");

    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const recoverable = vi.fn();
    await act(async () => {
      hydrateRoot(
        container,
        <AppLayout>
          <p>Accès numériques</p>
        </AppLayout>,
        { onRecoverableError: recoverable }
      );
    });

    expect(within(container).getByText("Accès numériques")).toBeInTheDocument();
    expect(recoverable).not.toHaveBeenCalled();
    container.remove();
  });

  it("la mise en page racine déclare la langue, les polices et le manifeste PWA", () => {
    const html = RootLayout({ children: "page" }) as React.ReactElement<{
      lang: string;
      children: React.ReactElement<{ className: string }>;
    }>;

    expect(html.type).toBe("html");
    expect(html.props.lang).toBe("fr");
    expect(html.props.children.props.className).toContain(
      "font-sans font-mono"
    );
    expect(rootMetadata.manifest).toBe("/manifest.json");
  });

  it("l'application transmet son origine en Referer aux autres sites, sinon les tuiles OSM sont bloquées", () => {
    expect(rootMetadata.referrer).toBe("strict-origin-when-cross-origin");
  });
});

describe("Store", () => {
  beforeEach(() => {
    vi.resetModules();
    expire();
  });
  afterEach(expire);

  it("restaure la session à partir des cookies", async () => {
    document.cookie = "token=jwt";
    document.cookie = `user=${encodeURIComponent(JSON.stringify(user))}`;

    const { store } = await import("@/store/store");

    expect(store.getState().auth.user).toEqual(user);
    expect(store.getState().auth.token).toBe("jwt");
  });

  it("ignore un cookie utilisateur illisible", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    document.cookie = "token=jwt";
    document.cookie = "user=%7Bpas-du-json";

    const { store } = await import("@/store/store");

    expect(store.getState().auth.user).toBeNull();
    expect(error).toHaveBeenCalledWith(
      "Erreur lors du parsing des données utilisateur:",
      expect.any(SyntaxError)
    );
  });

  it("le provider expose le store de l'application", async () => {
    const { ReduxProvider } = await import("@/store/provider");
    const Probe = () => (
      <span>{useSelector((s: RootState) => String(s.auth.user))}</span>
    );

    render(
      <ReduxProvider>
        <Probe />
      </ReduxProvider>
    );

    expect(screen.getByText("null")).toBeInTheDocument();
  });
});
