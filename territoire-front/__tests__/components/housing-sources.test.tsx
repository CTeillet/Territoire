import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { HousingSources } from "@/components/parameters/other-parameter/housing-sources";
import { HousingSourceStatus } from "@/models/housing";
import { jsonResponse, mockApi } from "../test-utils";

const status = (
  extra: Partial<HousingSourceStatus> = {}
): HousingSourceStatus => ({
  source: "IGN",
  name: "IGN",
  state: "ACTIVE",
  vintage: "2026-12",
  loadedAt: "2026-12-27T10:00:00Z",
  perimeter: "91027,91326",
  records: 68611,
  rejects: 0,
  pending: null,
  ...extra,
});

describe("Sources des logements", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("montre le millésime, la date, le nombre et l'état de chaque source", async () => {
    mockApi({
      "GET /api/logements/sources": [
        status({ source: "BDNB", name: "BDNB", state: "OUTDATED", rejects: 1 }),
        status({ pending: "2027-03" }),
        status({ source: "ARCEP", name: "Arcep", state: "LOADED", records: 1 }),
        status({
          source: "ENEDIS",
          name: "Enedis",
          state: "MISSING",
          vintage: null,
          loadedAt: null,
          perimeter: null,
          records: null,
          rejects: null,
        }),
      ],
    });
    render(<HousingSources />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByText("À recharger")).toBeInTheDocument();
    expect(screen.getByText(/recharger le même fichier/)).toBeInTheDocument();
    expect(screen.getByText(/1 ligne écartée/)).toBeInTheDocument();
    expect(screen.getByText("Disponible")).toBeInTheDocument();
    expect(
      screen.getAllByText(/68\s611 enregistrements · .*91027, 91326/)
    ).not.toHaveLength(0);
    expect(screen.getByText(/\(2027-03\) attend/)).toBeInTheDocument();
    expect(screen.getByText("Non activée")).toBeInTheDocument();
    expect(screen.getByText("Non chargée")).toBeInTheDocument();
  });

  it("affiche l'erreur du serveur", async () => {
    mockApi({
      "GET /api/logements/sources": jsonResponse({ error: "Panne" }, 500),
    });
    render(<HousingSources />);
    expect(await screen.findByText("Panne")).toBeInTheDocument();
  });
});
