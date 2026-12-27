import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { HousingDataSection } from "@/components/parameters/housing-data/housing-data-section";
import { HousingSourceStatus } from "@/models/housing";
import {
  HousingData,
  HousingImport,
  HousingImportReview,
  HousingUpload,
} from "@/models/housing-data";
import { jsonResponse, mockApi } from "../test-utils";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const URL = "/api/logements/donnees";
const ZIP = "open_data_millesime_2026-02-b_dep91_csv.zip";

const item = (extra: Partial<HousingImport> = {}): HousingImport => ({
  id: "i1",
  source: "BDNB",
  name: "BDNB",
  vintage: "2025-07.a",
  communes: ["91027", "91326"],
  fileName: "a.zip",
  loadedAt: "2026-10-01T10:00:00Z",
  records: 10090,
  rejects: 0,
  active: true,
  previous: false,
  ...extra,
});
const NEW = item({ id: "i2", vintage: "2026-02.b", active: false, rejects: 3 });
const upload = (extra: Partial<HousingUpload> = {}): HousingUpload => ({
  id: "e1",
  source: "BDNB",
  fileName: ZIP,
  fileSize: 4,
  received: 0,
  status: "RECEIVING",
  vintage: null,
  communes: [],
  importId: null,
  message: null,
  author: "a@b.fr",
  createdAt: "2026-12-28T10:00:00Z",
  updatedAt: "2026-12-28T10:00:00Z",
  ...extra,
});
const data = (extra: Partial<HousingData> = {}): HousingData => ({
  upload: null,
  imports: [item()],
  canRollback: false,
  ...extra,
});
const REVIEW: HousingImportReview = {
  item: NEW,
  current: item(),
  communes: [
    {
      code: "91326",
      name: "Juvisy-sur-Orge",
      before: { records: 3000, housing: 10400, unknown: 0 },
      after: { records: 3087, housing: 10531, unknown: 686 },
    },
    {
      code: "91027",
      name: "Athis-Mons",
      before: { records: 7000, housing: 17000, unknown: 0 },
      after: null,
    },
  ],
  rejects: [{ reason: "Géométrie absente", count: 3 }],
  lostCorrections: ["1 Rue Haute"],
  alerts: ["Athis-Mons n'est plus dans ces données"],
};
const SOURCES = (["BDNB", "IGN", "ARCEP", "ENEDIS"] as const).map(
  (source): HousingSourceStatus => ({
    source,
    name: source,
    state: "MISSING",
    vintage: null,
    loadedAt: null,
    perimeter: null,
    records: null,
    rejects: null,
    pending: null,
  })
);
const COMMUNES = [
  { code: "91377", name: "Massy", buildings: 9000, selected: false },
  { code: "91326", name: "Juvisy-sur-Orge", buildings: 3087, selected: true },
  ...Array.from({ length: 10 }, (_, i) => ({
    code: `9100${i}`,
    name: `Commune ${i}`,
    buildings: 5,
    selected: false,
  })),
];

const api = (routes: Record<string, unknown>) =>
  mockApi({
    "GET /api/logements/sources": SOURCES,
    [`GET ${URL}/nouveautes`]: [],
    ...routes,
  });
const file = (content = "PK12", name = ZIP) => new File([content], name);
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.restoreAllMocks();
  Object.values(toast).forEach((fn) => vi.mocked(fn).mockClear());
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Données des logements", () => {
  it("envoie le fichier, charge les communes choisies puis active", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let state = data();
    const calls = api({
      [`GET ${URL}`]: () => jsonResponse(state),
      [`POST ${URL}/envois`]: upload(),
      [`PUT ${URL}/envois/e1/contenu`]: upload({ received: 4 }),
      [`GET ${URL}/envois/e1/communes`]: COMMUNES,
      [`POST ${URL}/envois/e1/chargement`]: upload({
        received: 4,
        status: "LOADING",
      }),
      [`GET ${URL}/envois/e1`]: () => {
        state = data({
          upload: upload({ status: "LOADED", importId: "i2" }),
          imports: [NEW, item()],
        });
        return jsonResponse(state.upload);
      },
      [`GET ${URL}/imports/i2`]: REVIEW,
      [`POST ${URL}/imports/i2/activation`]: data({
        imports: [
          { ...NEW, active: true },
          item({ active: false, previous: true }),
        ],
        canRollback: true,
      }),
    });
    render(<HousingDataSection />);

    await user.click(
      await screen.findByRole("button", { name: "Mettre à jour BDNB" })
    );
    expect(screen.getByRole("link", { name: "bdnb.io" })).toBeInTheDocument();
    expect(button("Envoyer")).toBeDisabled();
    await user.upload(screen.getByLabelText("Fichier"), file());
    await user.click(button("Envoyer"));

    // Le millésime vient du nom du fichier, la commune proposée est en tête
    expect(await screen.findByLabelText("Millésime")).toHaveValue("2026-02.b");
    expect((await screen.findAllByRole("checkbox"))[0]).toHaveAccessibleName(
      "Juvisy-sur-Orge"
    );
    await user.type(screen.getByLabelText("Chercher une commune"), "mass");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    await user.click(screen.getByRole("checkbox", { name: "Massy" }));
    expect(screen.getByText("Communes à garder (2)")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Chercher une commune"), "zzz");
    expect(screen.getByText(/Aucune commune de ce nom/)).toBeInTheDocument();
    await user.click(button("Vérifier et charger"));
    expect(
      await screen.findByText(/Vous pouvez quitter cette page/)
    ).toBeInTheDocument();
    const load = calls.mock.calls.find(([url]) => url.endsWith("/chargement"));
    expect(JSON.parse(load![1]!.body as string)).toEqual({
      vintage: "2026-02.b",
      communes: ["91326", "91377"],
    });

    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(
      await screen.findByText("Athis-Mons n'est plus dans ces données")
    ).toBeInTheDocument();
    expect(screen.getByText("(+131)")).toBeInTheDocument();
    expect(
      screen.getByText(/3\s087 bâtiments, dont 686 au nombre inconnu/)
    ).toBeInTheDocument();
    expect(screen.getByText(/Absente \(17\s000 logements/)).toBeInTheDocument();
    expect(screen.getByText("1 Rue Haute")).toBeInTheDocument();
    expect(screen.getByText("Géométrie absente : 3")).toBeInTheDocument();
    await user.click(button("Activer"));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Activer",
      })
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("activées")
      )
    );
    expect(
      screen.queryByText("Comparer avant d'activer")
    ).not.toBeInTheDocument();
    expect(button("Revenir à la version précédente")).toBeInTheDocument();
  });

  it("reprend un envoi interrompu avec le même fichier seulement", async () => {
    const user = userEvent.setup();
    api({
      [`GET ${URL}`]: data({ upload: upload({ received: 2 }) }),
      [`PUT ${URL}/envois/e1/contenu`]: jsonResponse(
        { error: "Fichier refusé" },
        400
      ),
    });
    render(<HousingDataSection />);

    expect(await screen.findByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "50"
    );
    expect(
      await screen.findByRole("button", { name: "Mettre à jour BDNB" })
    ).toBeDisabled();
    const input = screen.getByLabelText(/Le même fichier/);
    await user.upload(input, file("PK"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ce n'est pas le même fichier"
    );
    expect(button("Reprendre l'envoi")).toBeDisabled();
    await user.upload(input, file());
    await user.click(button("Reprendre l'envoi"));
    expect(await screen.findByText("Fichier refusé")).toBeInTheDocument();
  });

  it("met l'envoi en pause et prévient avant de quitter la page", async () => {
    const user = userEvent.setup();
    api({
      [`GET ${URL}`]: data({ upload: upload({ received: 2 }) }),
      [`PUT ${URL}/envois/e1/contenu`]: () => new Promise<Response>(() => {}),
    });
    render(<HousingDataSection />);
    await user.upload(await screen.findByLabelText(/Le même fichier/), file());
    await user.click(button("Reprendre l'envoi"));

    const leave = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);
    expect(button("Mettre en pause")).toBeInTheDocument();
  });

  it("garde le fichier après un échec, et permet de l'abandonner", async () => {
    const user = userEvent.setup();
    let state = data({
      upload: upload({
        received: 4,
        status: "FAILED",
        vintage: "2026-02.b",
        message: "Colonnes absentes",
      }),
    });
    api({
      [`GET ${URL}`]: () => jsonResponse(state),
      [`GET ${URL}/envois/e1/communes`]: COMMUNES.slice(0, 2),
      [`POST ${URL}/envois/e1/chargement`]: jsonResponse(
        { error: "Le chargement est en cours" },
        409
      ),
      [`DELETE ${URL}/envois/e1`]: () => {
        state = data();
        return new Response(null, { status: 204 });
      },
    });
    render(<HousingDataSection />);

    expect(await screen.findByText("Colonnes absentes")).toBeInTheDocument();
    await screen.findAllByRole("checkbox");
    expect(
      screen.queryByLabelText("Chercher une commune")
    ).not.toBeInTheDocument();
    await user.click(button("Vérifier et charger"));
    expect(
      await screen.findByText("Le chargement est en cours")
    ).toBeInTheDocument();
    await user.click(button("Abandonner"));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Abandonner",
      })
    );
    await waitFor(() => expect(button("Mettre à jour BDNB")).toBeEnabled());
    expect(toast.success).toHaveBeenCalledWith("Envoi abandonné");
  });

  it("propose les autres sources une fois la BDNB active", async () => {
    const user = userEvent.setup();
    api({ [`GET ${URL}`]: data() });
    render(<HousingDataSection />);

    await user.click(
      await screen.findByRole("button", { name: "Mettre à jour Arcep" })
    );
    expect(
      screen.getByRole("link", { name: "département 91" })
    ).toHaveAttribute("href", expect.stringContaining("base_imb_91.csv.gz"));
    await user.click(button("Mettre à jour Enedis"));
    expect(
      screen.getByRole("link", { name: /réponse d'Enedis/ })
    ).toHaveAttribute("href", expect.stringContaining("91027,91326"));
    await user.click(button("Mettre à jour IGN"));
    expect(screen.getByText(/README/)).toBeInTheDocument();
    await user.click(button("Annuler"));
    expect(screen.queryByText(/README/)).not.toBeInTheDocument();
  });

  it("télécharge une source, montre l'avancement puis compare", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const arcep = (extra: Partial<HousingUpload>) =>
      upload({ source: "ARCEP", fileName: "arcep.csv.gz", ...extra });
    const steps = [
      arcep({ status: "DOWNLOADING", fileSize: 20e6, received: 5e6 }),
      arcep({ status: "LOADING", fileSize: 20e6, received: 20e6 }),
      arcep({ status: "LOADED", importId: "i2" }),
    ];
    let state = data();
    api({
      [`GET ${URL}`]: () => jsonResponse(state),
      [`GET ${URL}/nouveautes`]: [{ source: "ARCEP", vintage: "2026-T4" }],
      [`POST ${URL}/telechargements/ARCEP`]: arcep({
        status: "DOWNLOADING",
        fileSize: null,
      }),
      [`GET ${URL}/envois/e1`]: () => {
        const next = steps.shift()!;
        state = data({ upload: next, imports: [NEW, item()] });
        return jsonResponse(next);
      },
      [`GET ${URL}/imports/i2`]: REVIEW,
    });
    render(<HousingDataSection />);

    expect(
      await screen.findByText("Nouvelle version : 2026-T4")
    ).toBeInTheDocument();
    await user.click(button("Mettre à jour Arcep"));
    await user.click(button("Télécharger"));
    const progress = await screen.findByRole("progressbar");
    expect(progress).not.toHaveAttribute("aria-valuenow");
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(await screen.findByText(/5 Mo sur environ 20 Mo/)).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "25"
    );
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(
      await screen.findByText(/Vérification et chargement/)
    ).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(
      await screen.findByText("Comparer avant d'activer")
    ).toBeInTheDocument();
  });

  it("explique un téléchargement en échec, à relancer ou à remplacer", async () => {
    const user = userEvent.setup();
    let state = data({
      upload: upload({
        source: "ENEDIS",
        fileSize: null,
        status: "FAILED",
        message: "Le service ne répond pas",
      }),
    });
    api({
      [`GET ${URL}`]: () => jsonResponse(state),
      [`GET ${URL}/nouveautes`]: jsonResponse({ error: "Panne" }, 500),
      [`POST ${URL}/telechargements/ENEDIS`]: jsonResponse(
        { error: "Pas assez de place" },
        409
      ),
      [`DELETE ${URL}/envois/e1`]: () => {
        state = data();
        return new Response(null, { status: 204 });
      },
    });
    render(<HousingDataSection />);

    expect(
      await screen.findByText("Le service ne répond pas")
    ).toBeInTheDocument();
    expect(screen.getByText("Envoyer le fichier vous-même")).toBeVisible();
    await user.click(button("Réessayer"));
    expect(await screen.findByText("Pas assez de place")).toBeInTheDocument();
    expect(button("Réessayer")).toBeEnabled();
    await user.click(button("Abandonner"));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Abandonner",
      })
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Téléchargement abandonné")
    );
  });

  it("commence par la BDNB quand rien n'est chargé", async () => {
    api({ [`GET ${URL}`]: data({ imports: [] }) });
    render(<HousingDataSection />);
    expect(
      await screen.findByText(/commencez par la BDNB/)
    ).toBeInTheDocument();
    // Les sources se chargent à part
    expect(
      await screen.findByRole("button", { name: "Mettre à jour BDNB" })
    ).toBeEnabled();
    expect(button("Mettre à jour IGN")).toBeDisabled();
  });

  it("compare un ancien import, revient en arrière et fait le ménage", async () => {
    const user = userEvent.setup();
    const old = item({
      id: "i0",
      vintage: "2024",
      active: false,
      loadedAt: "2025-01-05T10:00:00Z",
    });
    api({
      [`GET ${URL}`]: data({
        imports: [
          item(),
          item({ id: "ip", vintage: "2025", active: false, previous: true }),
          old,
        ],
        canRollback: true,
      }),
      [`GET ${URL}/imports/i0`]: {
        ...REVIEW,
        item: old,
        current: null,
        alerts: [],
        rejects: [],
        lostCorrections: [],
        communes: [
          {
            code: null,
            name: null,
            before: null,
            after: { records: 1, housing: 1, unknown: 0 },
          },
        ],
      },
      [`POST ${URL}/retour`]: jsonResponse({ error: "Occupé" }, 409),
      [`POST ${URL}/nettoyage`]: data(),
    });
    render(<HousingDataSection />);

    await user.click(
      await screen.findByRole("button", { name: "Comparer BDNB 2024" })
    );
    expect(await screen.findByText("Toutes les communes")).toBeInTheDocument();
    expect(screen.getByText(/Aucune autre donnée/)).toBeInTheDocument();
    await user.click(button("Fermer"));

    await user.click(button("Revenir à la version précédente"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("BDNB 2025");
    await user.click(button("Revenir"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Occupé"));
    await user.click(button("Supprimer les anciens imports"));
    await user.click(button("Supprimer"));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Anciens imports supprimés")
    );
  });

  it("rouvre la comparaison d'un import chargé en l'absence de l'utilisateur", async () => {
    api({
      [`GET ${URL}`]: data({
        upload: upload({ status: "LOADED", importId: "i2" }),
        imports: [NEW, item()],
      }),
      [`GET ${URL}/imports/i2`]: jsonResponse({ error: "Import disparu" }, 404),
    });
    render(<HousingDataSection />);
    expect(await screen.findByText("Import disparu")).toBeInTheDocument();
  });

  it("affiche l'erreur du serveur", async () => {
    api({ [`GET ${URL}`]: jsonResponse({ error: "Panne" }, 500) });
    render(<HousingDataSection />);
    expect(await screen.findByText("Panne")).toBeInTheDocument();
  });
});
