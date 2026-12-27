import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HousingControlPage from "@/app/(app)/territoires/logements/page";
import { HousingControl } from "@/models/housing";
import { jsonResponse, mockApi, renderWithStore } from "../test-utils";
import {
  housingGroup,
  housingOverview,
  noHousing,
  territoryHousing,
} from "../mocks/housing";

const push = vi.fn();
const router = { push };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/territoires/logements",
}));

const control = (extra: Partial<HousingControl> = {}): HousingControl => ({
  overview: housingOverview([
    territoryHousing({ housingCount: 1000 }),
    territoryHousing({ territoryId: "t2", housingCount: null }),
  ]),
  shared: [
    housingGroup({
      addresses: ["1 Rue Haute", "2 Rue Haute", "3 Rue Haute", "4 Rue Haute"],
    }),
    housingGroup({
      id: "bdnb-bg-2",
      addresses: ["9 Quai Bas"],
      housingCount: 1,
    }),
  ],
  overflow: [],
  nearby: [
    housingGroup({
      id: "bdnb-bg-3",
      placement: "NEARBY",
      territories: [{ ...housingGroup().territories[0], distanceMeters: 12 }],
    }),
  ],
  business: [],
  ...extra,
});

describe("Contrôle des logements", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
  });

  it("liste les bâtiments à répartir, avec leurs adresses et leurs territoires", async () => {
    mockApi({ "GET /api/logements/controle": control() });
    renderWithStore(<HousingControlPage />, "SUPERVISEUR");

    const total = (await screen.findByText("Logements comptés")).parentElement!;
    expect(total).toHaveTextContent(/1\s000/);
    expect(screen.getByText("12 logements")).toBeInTheDocument();
    expect(screen.getByText("1 logement")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "R-12" })[0]).toHaveAttribute(
      "href",
      "/territoires/t1"
    );

    // Au-delà de trois, les adresses sont repliées
    expect(screen.queryByText("4 Rue Haute")).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("et 1 autre adresse"));
    expect(screen.getByText("4 Rue Haute")).toBeInTheDocument();

    await userEvent.type(
      screen.getByRole("searchbox", { name: "Rechercher un bâtiment" }),
      "quai"
    );
    expect(screen.queryByText("1 Rue Haute")).not.toBeInTheDocument();
    expect(screen.getByText("9 Quai Bas")).toBeInTheDocument();
  });

  it("ne montre les bâtiments éloignés qu'à la demande, page par page", async () => {
    const far = vi.fn();
    const api = mockApi({
      "GET /api/logements/controle": control(),
      "GET /api/logements/controle/eloignes": () => {
        const url = String(api.mock.calls.at(-1)![0]);
        far(url);
        const page = Number(new URLSearchParams(url.split("?")[1]).get("page"));
        return {
          total: 60,
          totalHousing: 90,
          page,
          pageSize: 50,
          groups: [
            housingGroup({
              id: `loin-${page}`,
              addresses: [`${page} Rue Loin`],
              placement: "FAR",
              territories: [],
            }),
          ],
        };
      },
    });
    renderWithStore(<HousingControlPage />, "ADMIN");

    await userEvent.click(
      await screen.findByRole("tab", { name: "Hors territoire (1)" })
    );
    expect(screen.getByText(/à 12 m/)).toBeInTheDocument();
    expect(far).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("checkbox", { name: /à plus de 25 m/ })
    );
    expect(await screen.findByText("0 Rue Loin")).toBeInTheDocument();
    expect(
      screen.getByText("60 bâtiments éloignés, 90 logements")
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText("1 Rue Loin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Précédent" }));
    expect(await screen.findByText("0 Rue Loin")).toBeInTheDocument();

    await userEvent.type(
      screen.getByRole("searchbox", { name: "Rechercher un bâtiment" }),
      "bas"
    );
    await waitFor(() =>
      expect(far).toHaveBeenLastCalledWith(
        expect.stringContaining("recherche=bas&page=0")
      )
    );
  });

  it("signale l'échec du chargement des bâtiments éloignés", async () => {
    mockApi({
      "GET /api/logements/controle": control(),
      "GET /api/logements/controle/eloignes": jsonResponse(
        { error: "Recherche impossible" },
        500
      ),
    });
    renderWithStore(<HousingControlPage />);
    await userEvent.click(
      await screen.findByRole("tab", { name: "Hors territoire (1)" })
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: /à plus de 25 m/ })
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("montre 50 bâtiments à la fois", async () => {
    mockApi({
      "GET /api/logements/controle": control({
        shared: Array.from({ length: 60 }, (_, index) =>
          housingGroup({ id: `g${index}`, addresses: [`${index} Rue Longue`] })
        ),
      }),
    });
    renderWithStore(<HousingControlPage />);
    expect(await screen.findByText("49 Rue Longue")).toBeInTheDocument();
    expect(screen.queryByText("50 Rue Longue")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Voir plus (10)" })
    );
    expect(screen.getByText("59 Rue Longue")).toBeInTheDocument();
  });

  it.each([
    [true, "Aucune donnée de logements"],
    [false, "Estimation désactivée"],
  ])("dit pourquoi il n'y a rien (activée : %s)", async (enabled, title) => {
    mockApi({
      "GET /api/logements/controle": control({ overview: noHousing(enabled) }),
    });
    renderWithStore(<HousingControlPage />);
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it("affiche l'erreur du serveur", async () => {
    mockApi({
      "GET /api/logements/controle": jsonResponse({ error: "Panne" }, 500),
    });
    renderWithStore(<HousingControlPage />);
    expect(
      await screen.findByText("Contrôle indisponible")
    ).toBeInTheDocument();
  });

  it("est fermé aux autres rôles et sans connexion", () => {
    const api = mockApi({});
    renderWithStore(<HousingControlPage />, "GESTIONNAIRE");
    expect(push).toHaveBeenCalledWith("/territoires");
    renderWithStore(<HousingControlPage />, null);
    expect(push).toHaveBeenLastCalledWith("/login");
    expect(api).not.toHaveBeenCalled();
    expect(within(document.body).queryByRole("heading")).toBeNull();
  });
});
