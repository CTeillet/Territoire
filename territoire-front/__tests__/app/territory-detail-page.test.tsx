import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  type MockInstance,
} from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast, Toaster } from "sonner";
import TerritoryPage from "@/app/(app)/territoires/[id]/page";
import TerritoryHeader from "@/components/territory/id/territory-header";
import AddressNotToDoList from "@/components/territory/id/address-not-to-do-list";
import AssignmentsList from "@/components/territory/id/assignments-list";
import TerritoryMapViewer from "@/components/territory/id/territory-map-viewer";
import { Territory } from "@/models/territory";
import { Assignment } from "@/models/assignment";
import { TerritoryType } from "@/models/territory-type";
import { fetchTerritories } from "@/store/slices/territory-slice";
import * as assignmentLabel from "@/lib/assignment-label";
import {
  jsonResponse,
  mockApi,
  renderWithStore,
  stubNavigationHistory,
  TEST_CITY,
} from "../test-utils";
import {
  FakePrinterPort,
  stubSerial,
  unstubSerial,
} from "../mocks/serial-port";
import {
  captureDownloads,
  stubIPhone,
  stubNativeApp,
  unstubNativeApp,
} from "../mocks/ios";

const push = vi.fn();
const replace = vi.fn();
const back = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, back }),
  useParams: () => ({ id: "t1" }),
}));
vi.mock("next/dynamic", () => import("../mocks/leaflet-dynamic"));
// Plan de la carte physique dessiné par MapLibre (WebGL), absent de jsdom
vi.mock("@/lib/ign-plan", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ign-plan")>()),
  renderIgnPlan: vi.fn(async () => new Blob(["plan"], { type: "image/png" })),
}));

const territory = (overrides: Partial<Territory> = {}): Territory => ({
  id: "t1",
  name: "R-12",
  status: "ASSIGNED",
  type: TerritoryType.HOUSE,
  lastModifiedDate: "2026-10-01",
  note: "Commencer par la rue des Lilas",
  city: TEST_CITY,
  addressesNotToDo: [
    {
      id: "a1",
      number: "12",
      street: "rue des Lilas",
      zipCode: "35000",
      city: "Rennes",
    },
    {
      id: "a2",
      number: "4",
      street: "rue des Roses",
      zipCode: "35000",
      city: "Rennes",
    },
  ] as Territory["addressesNotToDo"],
  assignments: [],
  geojson: '{"type":"FeatureCollection","features":[]}',
  lastVisitedOn: "2026-01-01",
  assignedOn: "2026-09-01",
  waitedFor: "2027-01-01",
  assignedTo: "Jean Dupont",
  ...overrides,
});

const assignment = (overrides: Partial<Assignment> = {}): Assignment => ({
  id: "as1",
  territory: {
    territoryId: "t1",
    name: "R-12",
    status: "ASSIGNED",
    cityId: "c1",
    cityName: "Rennes",
  },
  person: { id: "p1", firstName: "Jean", lastName: "Dupont" },
  assignmentDate: "2026-09-01",
  dueDate: "2027-01-01",
  returnDate: null,
  ...overrides,
});

describe("Page d'un territoire", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    push.mockClear();
    URL.createObjectURL = vi.fn(() => "blob:carte");
    URL.revokeObjectURL = vi.fn();
  });

  it("affiche l'en-tête, la carte, les adresses et l'historique", async () => {
    mockApi({
      "GET /api/territoires/t1": territory({
        territoryMapId: "t1",
        assignments: [assignment()],
      }),
      "GET /api/territoires/t1/carte": {},
      "GET /api/villes": [TEST_CITY],
      "GET /api/personnes": [],
    });
    renderWithStore(<TerritoryPage />);

    expect(
      await screen.findByRole("heading", { name: "R-12" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Commencer par la rue des Lilas")
    ).toBeInTheDocument();
    expect(screen.getByText(/12, rue des Lilas/)).toBeInTheDocument();
    expect(screen.getByText("Jean Dupont")).toBeInTheDocument();
    expect(await screen.findByAltText("Carte du territoire")).toHaveAttribute(
      "src",
      "blob:carte"
    );
    expect(screen.getByRole("link", { name: /Retour/ })).toHaveAttribute(
      "href",
      "/territoires"
    );
  });

  it("indique l'absence de carte téléversée", async () => {
    mockApi({
      "GET /api/territoires/t1": territory(),
      "GET /api/villes": [TEST_CITY],
      "GET /api/personnes": [],
    });
    renderWithStore(<TerritoryPage />);

    expect(
      await screen.findByText(
        "Aucune carte n'a été téléchargée pour ce territoire."
      )
    ).toBeInTheDocument();
  });

  it("génère la carte physique d'un territoire sans carte puis l'affiche", async () => {
    mockApi({
      "GET /api/territoires/t1/carte-physique/emprise": {
        west: 2.35,
        south: 48.69,
        east: 2.37,
        north: 48.7,
        width: 828,
        height: 376,
      },
      "POST /api/territoires/t1/carte-physique/apercu": {},
      "POST /api/territoires/t1/carte-physique": new Response(null, {
        status: 204,
      }),
      "GET /api/territoires/t1/carte": {},
      "GET /api/territoires/t1": territory(),
      "GET /api/villes": [TEST_CITY],
      "GET /api/personnes": [],
    });
    renderWithStore(<TerritoryPage />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Générer la carte" })
    );
    await screen.findByAltText("Carte physique du territoire R-12");
    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer la carte" })
    );

    expect(await screen.findByAltText("Carte du territoire")).toHaveAttribute(
      "src",
      "blob:carte"
    );
    expect(
      screen.queryByText("Aucune carte n'a été téléchargée pour ce territoire.")
    ).not.toBeInTheDocument();
  });

  it("ne propose la carte physique qu'aux administrateurs et superviseurs", async () => {
    mockApi({
      "GET /api/territoires/t1": territory({ territoryMapId: "t1" }),
      "GET /api/territoires/t1/carte": {},
      "GET /api/villes": [TEST_CITY],
      "GET /api/personnes": [],
    });
    renderWithStore(<TerritoryPage />, "GESTIONNAIRE");

    expect(
      await screen.findByAltText("Carte du territoire")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Générer la carte" })
    ).not.toBeInTheDocument();
  });

  it("reste affichée pendant le chargement de tous les territoires (carte)", async () => {
    mockApi({
      "GET /api/territoires/t1": territory(),
      "GET /api/territoires/geojson": () => new Promise(() => {}),
      "GET /api/villes": [TEST_CITY],
      "GET /api/personnes": [],
    });
    const { store } = renderWithStore(<TerritoryPage />);
    expect(
      await screen.findByRole("heading", { name: "R-12" })
    ).toBeInTheDocument();

    act(() => {
      store.dispatch(fetchTerritories());
    });

    expect(store.getState().territories.loading).toBe(true);
    expect(screen.getByRole("heading", { name: "R-12" })).toBeInTheDocument();
  });

  it("affiche le chargement puis redirige sans utilisateur connecté", async () => {
    mockApi({ "GET /api/territoires/t1": jsonResponse({}, 500) });
    const { unmount } = renderWithStore(<TerritoryPage />);
    expect(screen.getByText("Chargement du territoire...")).toBeInTheDocument();
    unmount();

    renderWithStore(<TerritoryPage />, null);
    expect(screen.getByText("Redirection en cours...")).toBeInTheDocument();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });
});

describe("En-tête d'un territoire", () => {
  let api: ReturnType<typeof mockApi>;

  const renderHeader = (
    role: "ADMIN" | "UTILISATEUR" = "ADMIN",
    props: Partial<React.ComponentProps<typeof TerritoryHeader>> = {}
  ) => {
    api = mockApi({
      "GET /api/villes": [
        TEST_CITY,
        { ...TEST_CITY, id: "c2", name: "Cesson" },
      ],
      "GET /api/personnes": [],
      "PUT /api/territoires/t1": { id: "t1", name: "R-12 bis" },
      "DELETE /api/territoires/t1": null,
    });
    return renderWithStore(
      <TerritoryHeader
        territoryId="t1"
        name="R-12"
        city="Rennes"
        status="AVAILABLE"
        type={TerritoryType.HOUSE}
        lastModifiedDate="2026-10-01"
        note="Note interne"
        {...props}
      />,
      role
    );
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
    replace.mockClear();
    back.mockClear();
  });

  it("affiche les informations du territoire", () => {
    renderHeader();

    expect(screen.getByText("Rennes")).toBeInTheDocument();
    expect(screen.getByText("Disponible")).toBeInTheDocument();
    expect(screen.getByText("Pavillon")).toBeInTheDocument();
    expect(
      screen.getByText(/Dernière modification : 2026-10-01/)
    ).toBeInTheDocument();
    expect(screen.getByText("Note interne")).toBeInTheDocument();
  });

  it("affiche des valeurs par défaut sans type ni note", () => {
    renderHeader("ADMIN", {
      type: undefined,
      note: null,
      lastModifiedDate: null,
    });

    expect(screen.getByText("-")).toBeInTheDocument();
    expect(screen.getByText("Aucune note")).toBeInTheDocument();
    expect(screen.queryByText(/Dernière modification/)).not.toBeInTheDocument();
  });

  it("modifie le nom, la note, la ville et le type", async () => {
    renderHeader();

    await userEvent.click(
      screen.getByRole("button", { name: "Modifier le territoire" })
    );
    const [nameInput, noteInput] = screen.getAllByRole("textbox");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "R-12 bis");
    await userEvent.clear(noteInput);
    await userEvent.type(noteInput, "Nouvelle note");
    const [citySelect, typeSelect] = screen.getAllByRole("combobox");
    await userEvent.click(citySelect);
    await userEvent.click(
      await screen.findByRole("option", { name: "Cesson" })
    );
    await userEvent.click(typeSelect);
    await userEvent.click(
      await screen.findByRole("option", { name: "Immeuble" })
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer les modifications" })
    );

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/territoires/t1",
        expect.objectContaining({ method: "PUT" })
      )
    );
    const put = api.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(JSON.parse(String(put[1]?.body))).toEqual({
      name: "R-12 bis",
      note: "Nouvelle note",
      cityId: "c2",
      type: "BUILDING",
    });
  });

  it("annule la modification", async () => {
    renderHeader();

    await userEvent.click(
      screen.getByRole("button", { name: "Modifier le territoire" })
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Annuler les modifications" })
    );

    expect(screen.getByRole("heading", { name: "R-12" })).toBeInTheDocument();
    expect(api.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(
      false
    );
  });

  it("supprime le territoire après confirmation puis revient à la liste", async () => {
    renderHeader();

    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer le territoire" })
    );
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/territoires"));
  });

  it("après la suppression, revient à la page d'où l'on venait (une personne)", async () => {
    const history = stubNavigationHistory(["/personnes/p1", "/territoires/t1"]);
    renderHeader();

    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer le territoire" })
    );
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    );

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(replace).not.toHaveBeenCalled();
    history.restore();
  });

  it("reste sur la page si la suppression échoue", async () => {
    renderHeader();
    api.mockImplementation(async (url: string, init?: RequestInit) =>
      init?.method === "DELETE" ? jsonResponse({}, 409) : jsonResponse([])
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer le territoire" })
    );
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    );

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("/api/territoires/t1", {
        method: "DELETE",
      })
    );
    expect(replace).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  it("n'autorise pas la modification à un simple utilisateur", () => {
    renderHeader("UTILISATEUR");

    expect(
      screen.queryByRole("button", { name: "Modifier le territoire" })
    ).not.toBeInTheDocument();
  });
});

describe("Adresses à ne pas visiter", () => {
  let api: ReturnType<typeof mockApi>;

  const renderList = (selected: Territory | null = territory()) => {
    api = mockApi({
      "POST /api/territoires/t1/adresses-a-ne-pas-visiter": (
        init?: RequestInit
      ) => ({ id: "a3", ...JSON.parse(String(init?.body)) }),
      "PUT /api/territoires/t1/adresses-a-ne-pas-visiter/a1": (
        init?: RequestInit
      ) => ({ id: "a1", ...JSON.parse(String(init?.body)) }),
      "DELETE /api/territoires/t1/adresses-a-ne-pas-visiter/a2": null,
    });
    return renderWithStore(<AddressNotToDoList />, "ADMIN", {
      territories: { selectedTerritory: selected },
    });
  };

  let geocoding: MockInstance<typeof fetch>;
  const geocodingResponse = (features: unknown[]) =>
    ({
      ok: true,
      status: 200,
      json: async () => ({ type: "FeatureCollection", features }),
    }) as Response;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    geocoding = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(geocodingResponse([]));
  });

  const field = () => screen.getByLabelText("Ajouter une adresse");
  const postedAddress = () =>
    JSON.parse(
      String(
        api.mock.calls.find(([, init]) => init?.method === "POST")?.[1]?.body
      )
    );

  it("ajoute une adresse tapée d'un seul tenant, dans la ville du territoire", async () => {
    renderList();

    expect(
      screen.getByText("Ville du territoire par défaut : 35000 Rennes")
    ).toBeInTheDocument();
    await userEvent.type(field(), "8 bis rue des Iris{Enter}");

    expect(await screen.findByText(/8 bis, rue des Iris/)).toBeInTheDocument();
    expect(postedAddress()).toEqual({
      number: "8 bis",
      street: "rue des Iris",
      zipCode: "35000",
      city: "Rennes",
    });
    expect(field()).toHaveValue("");
    expect(field()).toHaveFocus();
  });

  it("garde le code postal et la ville tapés après la rue", async () => {
    renderList();

    await userEvent.type(field(), "3 allée des Pins, 35510 Cesson-Sévigné");
    await userEvent.click(
      screen.getByRole("button", { name: "Ajouter l'adresse" })
    );

    expect(await screen.findByText(/3, allée des Pins/)).toBeInTheDocument();
    expect(postedAddress()).toEqual({
      number: "3",
      street: "allée des Pins",
      zipCode: "35510",
      city: "Cesson-Sévigné",
    });
  });

  it("ajoute une adresse suggérée près de la ville du territoire", async () => {
    geocoding.mockResolvedValue(
      geocodingResponse([
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [-1.67, 48.11] },
          properties: {
            label: "8 Rue des Iris 35000 Rennes",
            type: "housenumber",
            housenumber: "8",
            street: "Rue des Iris",
            postcode: "35000",
            city: "Rennes",
          },
        },
        // Rue sans numéro : pas proposée
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [-1.68, 48.12] },
          properties: {
            label: "Rue des Iris 35200 Rennes",
            type: "street",
            street: "Rue des Iris",
            postcode: "35200",
            city: "Rennes",
          },
        },
      ])
    );
    renderList();

    await userEvent.type(field(), "8 rue des ir");
    const suggestions = await screen.findByRole("list", {
      name: "Adresses suggérées",
    });
    expect(within(suggestions).getAllByRole("button")).toHaveLength(1);
    const url = new URL(String(geocoding.mock.calls.at(-1)?.[0]));
    expect(url.searchParams.get("q")).toBe("8 rue des ir");
    expect(url.searchParams.get("lat")).toBe("48.11000");
    expect(url.searchParams.get("lon")).toBe("-1.67000");

    await userEvent.click(
      within(suggestions).getByRole("button", {
        name: "Ajouter 8 Rue des Iris, 35000 Rennes",
      })
    );

    expect(await screen.findByText(/8, Rue des Iris/)).toBeInTheDocument();
    expect(postedAddress()).toEqual({
      number: "8",
      street: "Rue des Iris",
      zipCode: "35000",
      city: "Rennes",
    });
    expect(
      screen.queryByRole("list", { name: "Adresses suggérées" })
    ).not.toBeInTheDocument();
  });

  it("parcourt les suggestions au clavier", async () => {
    geocoding.mockResolvedValue(
      geocodingResponse(
        ["35000", "35200"].map((postcode) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [-1.67, 48.11] },
          properties: {
            label: `8 Rue des Iris ${postcode} Rennes`,
            housenumber: "8",
            street: "Rue des Iris",
            postcode,
            city: "Rennes",
          },
        }))
      )
    );
    renderList();

    await userEvent.type(field(), "8 rue des iris");
    const buttons = within(
      await screen.findByRole("list", { name: "Adresses suggérées" })
    ).getAllByRole("button");

    await userEvent.keyboard("{ArrowDown}");
    expect(buttons[0]).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(buttons[1]).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(field()).toHaveFocus();
  });

  it("n'interroge pas le service sans numéro et explique quoi saisir", async () => {
    renderList();

    await userEvent.type(field(), "rue des Iris");
    await userEvent.click(
      screen.getByRole("button", { name: "Ajouter l'adresse" })
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Commencez par le numéro, ex. 21 rue de la Paix"
    );
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(api).not.toHaveBeenCalled();
    expect(geocoding).not.toHaveBeenCalled();

    // L'erreur disparaît dès que la saisie reprend
    await userEvent.type(field(), "x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("refuse une adresse déjà dans la liste", async () => {
    renderList();

    await userEvent.type(field(), "12 Rue des lilas{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Cette adresse est déjà dans la liste"
    );
    expect(api).not.toHaveBeenCalled();
  });

  it("demande la ville quand le territoire n'en a pas", async () => {
    renderList(territory({ city: undefined as unknown as Territory["city"] }));

    expect(
      screen.getByText(
        "Précisez le code postal et la ville, ex. 21 rue de la Paix, 35000 Rennes"
      )
    ).toBeInTheDocument();
    await userEvent.type(field(), "8 rue des Iris{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Précisez le code postal et la ville"
    );
    expect(api).not.toHaveBeenCalled();
  });

  it("modifie une adresse", async () => {
    renderList();

    await userEvent.click(
      screen.getAllByRole("button", { name: "Modifier l'adresse" })[0]
    );
    const number = screen.getByDisplayValue("12");
    await userEvent.clear(number);
    await userEvent.type(number, "14");
    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer l'adresse" })
    );

    expect(await screen.findByText(/14, rue des Lilas/)).toBeInTheDocument();
  });

  it("supprime une adresse après confirmation", async () => {
    renderList();

    await userEvent.click(
      screen.getAllByRole("button", { name: "Supprimer l'adresse" })[1]
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("4 rue des Roses")).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Supprimer" })
    );

    await waitFor(() =>
      expect(screen.queryByText(/rue des Roses/)).not.toBeInTheDocument()
    );
  });

  it.each([
    ["l'ajout", "❌ Erreur lors de l'ajout de l'adresse :"],
    ["la modification", "❌ Erreur lors de la modification de l'adresse :"],
    ["la suppression", "❌ Erreur lors de la suppression de l'adresse :"],
  ])("journalise l'échec de %s", async (action, message) => {
    renderList();
    api.mockResolvedValue(jsonResponse({}, 500));

    if (action === "l'ajout") {
      await userEvent.type(field(), "8 rue des Iris{Enter}");
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "L'adresse n'a pas pu être ajoutée, réessayez"
      );
    } else if (action === "la modification") {
      await userEvent.click(
        screen.getAllByRole("button", { name: "Modifier l'adresse" })[0]
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Enregistrer l'adresse" })
      );
    } else {
      await userEvent.click(
        screen.getAllByRole("button", { name: "Supprimer l'adresse" })[0]
      );
      await userEvent.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Supprimer",
        })
      );
    }

    await waitFor(() =>
      expect(console.error).toHaveBeenCalledWith(message, expect.anything())
    );
  });

  it("ne fait rien sans territoire sélectionné", async () => {
    renderList(null);

    await userEvent.type(field(), "8 rue des Iris, 35000 Rennes{Enter}");

    expect(api).not.toHaveBeenCalled();
  });
});

describe("Historique des attributions", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("indique l'absence d'historique", () => {
    renderWithStore(<AssignmentsList assignments={[]} />);

    expect(
      screen.getByText("Pas d'historique pour ce territoire")
    ).toBeInTheDocument();
  });

  it("liste l'attribution en cours puis les terminées de la plus récente à la plus ancienne, avec campagnes", () => {
    renderWithStore(
      <AssignmentsList
        assignments={[
          assignment(),
          assignment({
            id: "as2",
            person: undefined,
            campaign: { name: "Automne" } as never,
            assignmentDate: "2026-01-01",
            returnDate: "2026-02-01",
          }),
          assignment({
            id: "as3",
            person: undefined,
            assignmentDate: "2025-01-01",
            returnDate: "2025-03-01",
          }),
          assignment({
            id: "as4",
            person: { id: "p2", firstName: "Anne", lastName: "Martin" },
            assignmentDate: "2025-06-01",
            returnDate: "2025-08-01",
          }),
        ]}
      />
    );

    const names = screen
      .getAllByRole("listitem")
      .map((li) => li.querySelector("strong")?.textContent);
    expect(names).toEqual([
      "Jean Dupont",
      "Campagne: Automne",
      "Anne Martin",
      "N/A",
    ]);
    expect(screen.getByText(/En cours/)).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("link", { name: "Voir les détails de la personne" })
        .map((link) => link.getAttribute("href"))
    ).toEqual(["/personnes/p1", "/personnes/p2"]);
  });

  it("réimprime l'étiquette de l'attribution en cours sur un appareil relié à une imprimante", async () => {
    const print = vi
      .spyOn(assignmentLabel, "printAssignmentLabel")
      .mockResolvedValue();
    const returned = assignment({ id: "as0", returnDate: "2026-08-01" });
    const running = assignment();

    // Sans imprimante sur l'appareil : pas de bouton
    const { unmount } = renderWithStore(
      <AssignmentsList assignments={[returned, running]} />
    );
    await act(async () => {});
    expect(
      screen.queryByRole("button", { name: "Imprimer l'étiquette" })
    ).not.toBeInTheDocument();
    unmount();

    stubSerial([new FakePrinterPort()]);
    try {
      renderWithStore(<AssignmentsList assignments={[returned, running]} />);
      await userEvent.click(
        await screen.findByRole("button", { name: "Imprimer l'étiquette" })
      );
      expect(print).toHaveBeenCalledWith(running);
      // Une seule attribution en cours
      expect(
        screen.getAllByRole("button", { name: "Imprimer l'étiquette" })
      ).toHaveLength(1);
    } finally {
      unstubSerial();
    }
  });

  it("sur iPhone, propose le fichier LBX de l'attribution en cours, sans imprimante, avec son échéance actuelle", async () => {
    stubIPhone();
    const downloads = captureDownloads();
    const returned = assignment({ id: "as0", returnDate: "2026-08-01" });
    // Échéance modifiée depuis l'attribution
    const running = assignment({ dueDate: "2027-04-15" });
    const campaign = assignment({
      id: "as2",
      person: undefined,
      campaign: { name: "Automne" } as never,
    });
    render(<Toaster />);

    // Rôle sans gestion des attributions : pas de bouton
    const { unmount } = renderWithStore(
      <AssignmentsList assignments={[returned, running, campaign]} />,
      "UTILISATEUR"
    );
    await act(async () => {});
    expect(
      screen.queryByRole("button", { name: "Télécharger l'étiquette" })
    ).not.toBeInTheDocument();
    unmount();

    try {
      renderWithStore(
        <AssignmentsList assignments={[returned, running, campaign]} />
      );
      // Une seule attribution en cours avec une personne
      const [download] = await screen.findAllByRole("button", {
        name: "Télécharger l'étiquette",
      });
      expect(
        screen.getAllByRole("button", { name: "Télécharger l'étiquette" })
      ).toHaveLength(1);
      expect(
        screen.queryByRole("button", { name: "Imprimer l'étiquette" })
      ).not.toBeInTheDocument();

      await userEvent.click(download);
      expect(
        await screen.findByText("Jean D. · À rendre le 15/04/2027")
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Télécharger" })
      );
      expect(downloads.map(({ name }) => name)).toEqual([
        "etiquette-jean-d-2027-04-15.lbx",
      ]);
    } finally {
      act(() => {
        toast.dismiss();
      });
    }
  });

  it("dans l'app iOS TMS, réimprime directement par l'app avec l'échéance actuelle", async () => {
    const postMessage = stubNativeApp();
    try {
      renderWithStore(
        <AssignmentsList
          assignments={[
            assignment({ dueDate: "2027-04-15" }),
            assignment({ id: "as0", returnDate: "2026-08-01" }),
          ]}
        />
      );
      const buttons = await screen.findAllByRole("button", {
        name: "Imprimer l'étiquette",
      });
      expect(buttons).toHaveLength(1);
      // Pas de fichier LBX dans l'app
      expect(
        screen.queryByRole("button", { name: "Télécharger l'étiquette" })
      ).not.toBeInTheDocument();

      await userEvent.click(buttons[0]);

      await waitFor(() =>
        expect(postMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            action: "print",
            name: "Jean D.",
            dueDate: "2027-04-15",
          })
        )
      );
    } finally {
      unstubNativeApp();
      act(() => {
        toast.dismiss();
      });
    }
  });

  it("signale une attribution close par une prolongation", () => {
    renderWithStore(
      <AssignmentsList
        assignments={[
          assignment({
            id: "as1",
            assignmentDate: "2026-06-01",
            returnDate: "2026-11-02",
            returnedVia: "PROLONGATION",
          }),
          assignment({ id: "as2", assignmentDate: "2026-11-02" }),
        ]}
      />
    );

    const [running, extended] = screen.getAllByRole("listitem");
    expect(extended).toHaveTextContent("(prolongé)");
    expect(running).not.toHaveTextContent("(prolongé)");
  });

  const openDatesDialog = () =>
    userEvent.click(screen.getByRole("button", { name: "Modifier les dates" }));

  it("modifie les dates de l'attribution en cours (l'échéance par défaut suit)", async () => {
    const api = mockApi({
      "PUT /api/attributions/as1": assignment({
        assignmentDate: "2026-05-15",
        dueDate: "2026-09-15",
        territory: { ...assignment().territory, status: "LATE" },
      }),
    });
    renderWithStore(<AssignmentsList assignments={[assignment()]} />);

    await openDatesDialog();
    expect(screen.queryByLabelText("Date de retour")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Date d'attribution"), {
      target: { value: "2026-05-15" },
    });
    expect(screen.getByLabelText("Échéance")).toHaveValue("2026-09-15");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/attributions/as1",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({
            assignmentDate: "2026-05-15",
            dueDate: "2026-09-15",
            returnDate: null,
          }),
        })
      )
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
  });

  it("garde une échéance prolongée et modifie la date de retour d'une attribution terminée", async () => {
    const returned = assignment({
      dueDate: "2027-03-01",
      returnDate: "2026-10-01",
    });
    const api = mockApi({
      "PUT /api/attributions/as1": assignment({
        returnDate: "2026-09-20",
        territory: { ...assignment().territory, status: "PENDING" },
      }),
    });
    renderWithStore(<AssignmentsList assignments={[returned]} />);

    await openDatesDialog();
    fireEvent.change(screen.getByLabelText("Date d'attribution"), {
      target: { value: "2026-08-20" },
    });
    expect(screen.getByLabelText("Échéance")).toHaveValue("2027-03-01");
    fireEvent.change(screen.getByLabelText("Date de retour"), {
      target: { value: "2026-09-20" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/attributions/as1",
        expect.objectContaining({
          body: JSON.stringify({
            assignmentDate: "2026-08-20",
            dueDate: "2027-03-01",
            returnDate: "2026-09-20",
          }),
        })
      )
    );
  });

  it("signale des dates incohérentes puis l'erreur renvoyée par le serveur", async () => {
    const api = mockApi({
      "PUT /api/attributions/as1": jsonResponse(
        { error: "Ce territoire vient d'être modifié par quelqu'un d'autre" },
        409
      ),
    });
    renderWithStore(
      <AssignmentsList
        assignments={[assignment({ returnDate: "2026-10-01" })]}
      />
    );

    await openDatesDialog();
    fireEvent.change(screen.getByLabelText("Date de retour"), {
      target: { value: "2026-08-01" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "La date de retour ne peut pas précéder la date d'attribution"
    );
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Date de retour"), {
      target: { value: "2026-09-10" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ce territoire vient d'être modifié par quelqu'un d'autre"
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Un seul envoi : le premier clic était bloqué par la date incohérente
    expect(
      api.mock.calls.filter(([, init]) => init?.method === "PUT")
    ).toHaveLength(1);
  });

  it("désigne une date inexistante et garde l'échéance par défaut qui suit", async () => {
    mockApi({});
    renderWithStore(<AssignmentsList assignments={[assignment()]} />);

    await openDatesDialog();
    const assignmentDate = screen.getByLabelText("Date d'attribution");
    // Un 31/06 saisi au clavier : le navigateur donne une valeur vide
    fireEvent.change(assignmentDate, { target: { value: "" } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Date d'attribution invalide ou incomplète"
    );
    expect(assignmentDate).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();

    fireEvent.change(assignmentDate, { target: { value: "2026-07-31" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Échéance")).toHaveValue("2026-11-30");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeEnabled();
  });

  it("annule la modification des dates", async () => {
    const api = mockApi({});
    renderWithStore(<AssignmentsList assignments={[assignment()]} />);

    await openDatesDialog();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    expect(api).not.toHaveBeenCalledWith(
      "/api/attributions/as1",
      expect.anything()
    );
  });

  it("fait suivre l'échéance selon la durée d'attribution des paramètres", async () => {
    mockApi({
      "GET /api/settings/durees": {
        assignmentDurationMonths: 3,
        pendingDurationMonths: 4,
      },
    });
    renderWithStore(
      <AssignmentsList assignments={[assignment({ dueDate: "2026-12-01" })]} />
    );

    await openDatesDialog();
    await screen.findByText("Par défaut : 3 mois après l'attribution");
    fireEvent.change(screen.getByLabelText("Date d'attribution"), {
      target: { value: "2026-05-15" },
    });

    expect(screen.getByLabelText("Échéance")).toHaveValue("2026-08-15");
  });

  it("ne propose pas la modification aux utilisateurs ni pour une campagne", () => {
    const campaign = assignment({
      id: "as2",
      person: undefined,
      campaign: { name: "Automne" } as never,
      returnDate: "2026-10-01",
    });
    const { unmount } = renderWithStore(
      <AssignmentsList assignments={[assignment()]} />,
      "UTILISATEUR"
    );
    expect(
      screen.queryByRole("button", { name: "Modifier les dates" })
    ).not.toBeInTheDocument();
    unmount();

    renderWithStore(
      <AssignmentsList assignments={[campaign]} />,
      "GESTIONNAIRE"
    );
    expect(
      screen.queryByRole("button", { name: "Modifier les dates" })
    ).not.toBeInTheDocument();
  });
});

describe("Visionneuse de la carte téléversée", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:carte");
    URL.revokeObjectURL = vi.fn();
  });

  it("affiche l'image puis libère l'URL au démontage", async () => {
    mockApi({ "GET /api/territoires/t1/carte": {} });
    const { unmount } = render(<TerritoryMapViewer territoryMapId="t1" />);

    const image = await screen.findByAltText("Carte du territoire");
    fireEvent.load(image);
    unmount();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:carte");
  });

  it("affiche une erreur si l'image ne s'affiche pas", async () => {
    mockApi({ "GET /api/territoires/t1/carte": {} });
    render(<TerritoryMapViewer territoryMapId="t1" />);

    fireEvent.error(await screen.findByAltText("Carte du territoire"));

    expect(
      screen.getByText(/Impossible de charger l'image/)
    ).toBeInTheDocument();
  });

  it("affiche une erreur si la carte est introuvable ou le réseau coupé", async () => {
    mockApi({ "GET /api/territoires/t1/carte": jsonResponse({}, 404) });
    const { unmount } = render(<TerritoryMapViewer territoryMapId="t1" />);
    expect(
      await screen.findByText(/Impossible de charger l'image/)
    ).toBeInTheDocument();
    unmount();

    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockApi({}).mockRejectedValue(new Error("réseau"));
    render(<TerritoryMapViewer territoryMapId="t1" />);
    expect(
      await screen.findByText(/Impossible de charger l'image/)
    ).toBeInTheDocument();
  });
});
