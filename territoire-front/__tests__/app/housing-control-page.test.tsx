import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import HousingControlPage from "@/app/(app)/territoires/logements/page";
import { HousingControl } from "@/models/housing";
import { readHousingReview, saveHousingReview } from "@/lib/housing-review";
import { jsonResponse, mockApi, renderWithStore } from "../test-utils";
import {
  housingCorrection,
  housingGroup,
  housingOverview,
  noHousing,
  territoryHousing,
} from "../mocks/housing";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const push = vi.fn();
const router = { push };
let params = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/territoires/logements",
  useSearchParams: () => params,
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
  corrected: [],
  review: [],
  suspended: [],
  ...extra,
});

describe("Contrôle des logements", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
    sessionStorage.clear();
    params = new URLSearchParams();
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

  it("passe de la liste à la carte et s'en souvient", async () => {
    mockApi({ "GET /api/logements/controle": control() });
    const { unmount } = renderWithStore(<HousingControlPage />, "ADMIN");
    await userEvent.click(await screen.findByRole("tab", { name: "Carte" }));
    // jsdom ne sait pas dessiner la carte : elle renvoie à la liste
    expect(await screen.findByText("Carte indisponible")).toBeInTheDocument();
    expect(screen.queryByText("Logements comptés")).not.toBeInTheDocument();
    unmount();

    renderWithStore(<HousingControlPage />, "ADMIN");
    expect(await screen.findByText("Carte indisponible")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Liste" }));
    expect(screen.getByText("Logements comptés")).toBeInTheDocument();
  });

  it("s'ouvre sur la carte quand une fiche le demande, une seule fois", async () => {
    mockApi({ "GET /api/logements/controle": control() });
    params = new URLSearchParams("batiment=b1");
    window.history.replaceState(null, "", "/territoires/logements?batiment=b1");
    renderWithStore(<HousingControlPage />, "ADMIN");
    expect(await screen.findByText("Carte indisponible")).toBeInTheDocument();
    expect(window.location.search).toBe("");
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

  it("filtre selon ce que disent les sources et reprend au même endroit", async () => {
    const groups = [
      housingGroup({ id: "g0", insights: ["PROPOSAL", "CONTRADICTION"] }),
      housingGroup({ id: "g1", insights: ["HYPOTHESIS"] }),
      housingGroup({ id: "g2", insights: ["PROPOSAL"], addresses: ["2 Quai"] }),
      housingGroup({ id: "g3", insights: ["NO_DATA"] }),
      housingGroup({
        id: "g4",
        correction: housingCorrection({ reviews: ["SOURCE_CHANGED"] }),
      }),
    ];
    mockApi({ "GET /api/logements/controle": control({ shared: groups }) });
    const { unmount } = renderWithStore(<HousingControlPage />);
    expect(await screen.findByText("Hypothèse")).toBeInTheDocument();
    expect(screen.getByText("Sans données")).toBeInTheDocument();
    expect(screen.getByText("À revoir")).toBeInTheDocument();

    const filter = () => screen.getByRole("combobox", { name: "Filtrer" });
    await userEvent.click(filter());
    for (const name of [
      "Tous les bâtiments (5)",
      "Avec hypothèse (1)",
      "Avec contradiction (1)",
      "Sans données complémentaires (1)",
      "Correction à revoir (1)",
    ])
      expect(screen.getByRole("option", { name })).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("option", { name: "Avec proposition (2)" })
    );
    expect(screen.getByText("2 bâtiments, 24 logements")).toBeInTheDocument();
    expect(readHousingReview()).toMatchObject({
      filter: "PROPOSAL",
      ids: ["g0", "g2"],
      last: null,
    });

    // Fiche ouverte puis traitée : le bâtiment n'est plus à répartir
    saveHousingReview({ ...readHousingReview()!, last: "g0" });
    unmount();
    mockApi({
      "GET /api/logements/controle": control({ shared: groups.slice(1) }),
    });
    renderWithStore(<HousingControlPage />);
    expect(await screen.findByText("2 Quai")).toBeInTheDocument();
    expect(filter()).toHaveTextContent("Avec proposition (1)");
    expect(screen.getByText("2 Quai").closest("li")).toHaveAttribute(
      "aria-current",
      "true"
    );

    // Pas de filtre là où il n'y a rien à répartir
    await userEvent.click(
      screen.getByRole("tab", { name: "Hors territoire (1)" })
    );
    expect(screen.queryByRole("combobox", { name: "Filtrer" })).toBeNull();
    expect(screen.getByText(/à 12 m/)).toBeInTheDocument();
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

  it("liste les corrections et rattache celles dont le bâtiment a disparu", async () => {
    const corrected = housingGroup({
      id: "g1",
      addresses: ["7 Rue Corrigée"],
      placement: "DISTRIBUTED",
      correction: housingCorrection({
        remainder: 8,
        reviews: ["SHAPE_CHANGED"],
      }),
    });
    const suspended = {
      groupId: "g0",
      label: "8 Rue Disparue",
      correction: housingCorrection({ id: "c0", kind: "EXCLUSION" }),
      candidates: [
        housingGroup({ id: "g8", addresses: ["8 Rue Retrouvée"] }),
        housingGroup({
          id: "g9",
          addresses: [],
          housingCount: null,
          correction: housingCorrection(),
        }),
      ],
    };
    const api = mockApi({
      "GET /api/logements/controle": control({
        shared: [corrected],
        corrected: [
          corrected,
          housingGroup({
            id: "g2",
            correction: housingCorrection({ kind: "EXCLUSION" }),
          }),
          housingGroup({
            id: "g3",
            correction: housingCorrection({ kind: "TOTAL", total: 6 }),
          }),
        ],
        review: [corrected],
        suspended: [
          suspended,
          {
            ...suspended,
            label: null,
            correction: housingCorrection({ id: "c2" }),
            candidates: [],
          },
        ],
      }),
      "POST /api/logements/corrections/c0/rattachement": jsonResponse(
        { error: "Déjà rattachée" },
        409
      ),
    });
    renderWithStore(<HousingControlPage />);

    // Le reste seulement, pas les 12 logements du bâtiment
    const toShare = (await screen.findByText("À répartir")).parentElement!;
    expect(toShare).toHaveTextContent("8");
    await userEvent.click(screen.getByRole("tab", { name: "Corrigés (3)" }));
    expect(screen.getByText("Exclu")).toBeInTheDocument();
    expect(screen.getByText("Corrigé")).toBeInTheDocument();
    expect(screen.getByText("Total corrigé : 6 logements")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voir le bâtiment 7 Rue Corrigée" })
    ).toHaveAttribute("href", "/territoires/logements/g1");

    await userEvent.click(screen.getByRole("tab", { name: "À revoir (3)" }));
    expect(screen.getByText("8 Rue Disparue")).toBeInTheDocument();
    expect(screen.getByText(/Aucun bâtiment ressemblant/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Rattacher à g9" })
    ).toBeDisabled();
    const attach = () =>
      screen.getByRole("button", { name: "Rattacher à 8 Rue Retrouvée" });
    await userEvent.click(attach());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Déjà rattachée")
    );
    api.mockClear();
    const next = mockApi({
      "POST /api/logements/corrections/c0/rattachement": {},
      "GET /api/logements/controle": control(),
    });
    await userEvent.click(attach());
    await waitFor(() =>
      expect(screen.queryByText("8 Rue Disparue")).not.toBeInTheDocument()
    );
    expect(JSON.parse(String(next.mock.calls[0][1]?.body))).toEqual({
      groupId: "g8",
    });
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
