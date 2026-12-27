import { beforeEach, describe, expect, it } from "vitest";
import {
  balanceQuery,
  balanceStats,
  histogram,
  INITIAL_BALANCE,
  isIncluded,
  parseBalance,
  parseTarget,
  rankTerritories,
  readBalance,
  saveBalance,
  simulateCommunes,
  sumCommunes,
  sumSimulation,
} from "@/lib/housing-balance";
import {
  balanceList,
  territoryList,
} from "@/components/housing/balance/balance-lists";
import { TerritoryType } from "@/models/territory-type";
import { communeBalance, territoryBalance } from "../mocks/housing-balance";
import { housingSettings } from "../mocks/housing";

const limits = housingSettings();
const unknown = { status: "PARTIAL", unknownToCheck: 1 } as const;
const overflow = {
  status: "PARTIAL",
  overflowBuildings: 1,
  overflowHousing: 8,
} as const;
const shared = {
  status: "TO_DISTRIBUTE",
  sharedBuildings: 1,
  sharedHousing: 40,
} as const;
const toTarget = (
  territories: ReturnType<typeof territoryBalance>[],
  target: number | null = 100
) => rankTerritories(territories, "WIDE", "TARGET", target, limits);

describe("Territoires retenus", () => {
  it("n'admet que des nombres inconnus en mode élargi", () => {
    const complete = territoryBalance(10);
    const partial = territoryBalance(10, {}, unknown);
    expect(isIncluded(complete, "STRICT")).toBe(true);
    expect(isIncluded(partial, "STRICT")).toBe(false);
    expect(isIncluded(partial, "WIDE")).toBe(true);
    for (const housing of [
      overflow,
      shared,
      { status: "UNKNOWN", housingCount: null } as const,
    ])
      expect(isIncluded(territoryBalance(10, {}, housing), "WIDE")).toBe(false);
  });
});

describe("Catégories", () => {
  it("suit les bornes validées", () => {
    const expected = [
      [49, "VERY_SMALL"],
      [50, "SMALL"],
      [79, "SMALL"],
      [80, "BALANCED"],
      [120, "BALANCED"],
      [121, "LARGE"],
      [150, "LARGE"],
      [151, "VERY_LARGE"],
    ];
    const ranked = toTarget(expected.map(([n]) => territoryBalance(Number(n))));
    expect(
      ranked.map(({ territory, category }) => [
        territory.housing.housingCount,
        category,
      ])
    ).toEqual(expected);
  });

  it("ne juge jamais petit un territoire incomplet", () => {
    const [small, balanced, large, blocked] = toTarget([
      territoryBalance(10, {}, unknown),
      territoryBalance(100, {}, unknown),
      territoryBalance(200, {}, unknown),
      territoryBalance(10, {}, shared),
    ]);
    expect(small.category).toBe("TO_CONFIRM");
    expect(balanced.category).toBe("BALANCED");
    expect(large.category).toBe("VERY_LARGE");
    expect(blocked).toMatchObject({
      category: null,
      gap: "TO_DISTRIBUTE",
      included: false,
    });
  });

  it("dit pourquoi un territoire n'est pas classé", () => {
    const gaps = rankTerritories(
      [
        territoryBalance(1, {}, overflow),
        territoryBalance(2, {}, unknown),
        territoryBalance(3, {}, { status: "UNKNOWN", housingCount: null }),
        territoryBalance(4),
      ],
      "STRICT",
      "TARGET",
      null,
      limits
    ).map(({ gap }) => gap);
    expect(gaps).toEqual(["OVERFLOW", "UNKNOWN", "NO_DATA", "NO_REFERENCE"]);
  });

  it("compare à la médiane de la commune, puis à celle du type s'il y en a assez", () => {
    const houses = [10, 20, 30, 40, 50].map((n) => territoryBalance(n));
    const towers = [100, 110, 120, 130].map((n) =>
      territoryBalance(n, { type: TerritoryType.BUILDING })
    );
    const elsewhere = territoryBalance(60, { city: "Athis" });
    const all = [...houses, ...towers, elsewhere];
    const city = rankTerritories(all, "STRICT", "CITY", null, limits);
    expect(city[0].reference).toBe(50);
    expect(city[8].reference).toBe(50);
    expect(city[9]).toMatchObject({ included: true, gap: "NO_REFERENCE" });

    const type = rankTerritories(all, "STRICT", "TYPE", null, limits);
    expect(type[0].reference).toBe(30);
    // Quatre immeubles seulement : la médiane de la commune
    expect(type[8].reference).toBe(50);
  });
});

describe("Statistiques", () => {
  it("résume la dispersion", () => {
    expect(balanceStats([])).toBeNull();
    const stats = balanceStats(
      [40, 10, 30, 20, 50].map((n) => territoryBalance(n))
    )!;
    expect(stats).toMatchObject({
      mean: 30,
      median: 30,
      min: 10,
      max: 50,
      firstQuartile: 20,
      thirdQuartile: 40,
    });
    expect(stats.deviation).toBeCloseTo(14.14, 2);
    expect(stats.dispersion).toBeCloseTo(47.14, 2);
    expect(balanceStats([territoryBalance(0)])!.dispersion).toBeNull();
  });

  it("range chaque territoire dans une tranche, les plus grands ensemble", () => {
    const counts = [...Array.from({ length: 60 }, (_, i) => i * 3), 5000];
    const bins = histogram(
      counts.map((n, i) => territoryBalance(n, { id: `t${i}` }))
    );
    expect(bins.length).toBeLessThanOrEqual(11);
    expect(bins[0]).toMatchObject({ from: 0, to: 20 });
    expect(bins.at(-1)!.to).toBeNull();
    expect(bins.at(-1)!.territories.at(-1)!.housing.housingCount).toBe(5000);
    expect(bins.flatMap(({ territories }) => territories)).toHaveLength(61);
    expect(histogram([])).toEqual([]);
    expect(histogram([territoryBalance(0)])).toHaveLength(1);
  });

  it("additionne les communes, pas les territoires", () => {
    const sum = sumCommunes([
      communeBalance(
        "Juvisy",
        {
          ALL: { buildings: 5, housing: 100 },
          ASSIGNED: { buildings: 3, housing: 60 },
          TO_DISTRIBUTE: { buildings: 1, housing: 15 },
        },
        { sourceHousing: 90, unknownInside: 2 }
      ),
      communeBalance("Athis", { ASSIGNED: { buildings: 1, housing: 5 } }),
    ]);
    expect(sum.tally("ASSIGNED")).toEqual({ buildings: 4, housing: 65 });
    expect(sum.sourceHousing).toBe(90);
    expect(sum.unknownInside).toBe(2);
    expect(sum.coverage).toBe(81.25);
    expect(sumCommunes([]).coverage).toBeNull();
  });
});

describe("Simulation", () => {
  const items = {
    ASSIGNED: { buildings: 9, housing: 100 },
    TO_DISTRIBUTE: { buildings: 1, housing: 45 },
    OVERFLOW: { buildings: 1, housing: 7 },
    OUTSIDE: { buildings: 1, housing: 20 },
    BUSINESS: { buildings: 1, housing: 500 },
    EXCLUDED: { buildings: 1, housing: 500 },
    UNKNOWN: { buildings: 2, housing: 0 },
  };
  const communes = [
    communeBalance("Juvisy", items),
    communeBalance("Athis", { ASSIGNED: { buildings: 1, housing: 80 } }),
    communeBalance("Commune 91687", { OUTSIDE: { buildings: 1, housing: 9 } }),
  ];
  const territories = [
    territoryBalance(60),
    territoryBalance(40),
    territoryBalance(80, { city: "Athis" }),
  ];

  it("divise les logements des territoires par l'objectif", () => {
    const rows = simulateCommunes(
      communes,
      territories,
      50,
      "TERRITORIES",
      limits
    );
    // 152 logements : 3,04 territoires de 50, 2,53 de 60, 3,8 de 40
    expect(rows[0]).toEqual({
      name: "Juvisy",
      housing: 152,
      minimum: false,
      current: 2,
      needed: 4,
      low: 3,
      high: 4,
    });
    expect(rows.map(({ name }) => name)).toEqual(["Juvisy", "Athis"]);
    expect(sumSimulation(rows)).toMatchObject({
      housing: 232,
      current: 3,
      needed: 6,
    });
  });

  it("peut compter toute la commune, nombres inconnus signalés", () => {
    const rows = simulateCommunes(communes, territories, 86, "COMMUNE", limits);
    // 172 logements : exactement deux territoires de 86
    expect(rows[0]).toMatchObject({ housing: 172, minimum: true, needed: 2 });
    expect(rows[2]).toMatchObject({ name: "Commune 91687", current: 0 });
  });
});

describe("Listes derrière les chiffres", () => {
  const territories = [30, 10, 200, 100].map((n) => territoryBalance(n));
  const ranked = toTarget([
    ...territories,
    territoryBalance(5, { city: "Paray-Vieille-Poste", type: null }, shared),
    territoryBalance(7, {}, overflow),
  ]);
  const bins = histogram(territories);
  const names = (list: string) =>
    territoryList(list, ranked, bins)?.items.map(
      ({ territory }) => territory.name
    );

  it("retrouve les territoires de chacune", () => {
    expect(names(balanceList.landmark("all"))).toEqual([
      "T-10",
      "T-30",
      "T-100",
      "T-200",
    ]);
    expect(names(balanceList.landmark("min"))).toEqual(["T-10"]);
    expect(names(balanceList.landmark("max"))).toEqual(["T-200"]);
    expect(names(balanceList.landmark("q1"))).toEqual(["T-10"]);
    expect(names(balanceList.landmark("q3"))).toEqual(["T-200"]);
    expect(names(balanceList.category("VERY_SMALL"))).toEqual(["T-10", "T-30"]);
    expect(names(balanceList.category("VERY_LARGE"))).toEqual(["T-200"]);
    expect(names(balanceList.category("NONE"))).toEqual(["T-5", "T-7"]);
    expect(names(balanceList.coverage)).toEqual(["T-5", "T-7"]);
    expect(names(balanceList.bin(bins[0].from))).toEqual(["T-10"]);
    expect(
      names(balanceList.group("Juvisy", TerritoryType.HOUSE))
    ).toHaveLength(4);
    expect(names(balanceList.group("Juvisy", null))).toHaveLength(4);
    expect(
      territoryList(
        balanceList.group("Paray-Vieille-Poste", null),
        ranked,
        bins
      )?.title
    ).toBe("Paray-Vieille-Poste");
  });

  it("donne tous les territoires d'une commune, même filtrés", () => {
    const shown = ranked.filter(({ territory }) => territory.name === "T-10");
    const list = balanceList.city("Juvisy");
    expect(territoryList(list, shown, bins, ranked)?.items).toHaveLength(5);
  });

  it("ignore un nom inconnu", () => {
    for (const list of ["autre", "categorie-X", "tranche-7", "repere-x"])
      expect(territoryList(list, ranked, bins)).toBeNull();
  });
});

describe("Adresse du bilan", () => {
  beforeEach(() => sessionStorage.clear());

  it("rouvre le bilan tel quel", () => {
    const state = {
      city: "Paray & Orly",
      type: TerritoryType.BUILDING,
      mode: "STRICT",
      reference: "TARGET",
      target: 80,
      perimeter: "COMMUNE",
      selected: "t1",
      list: "poste-OUTSIDE",
      search: "rue",
      page: 2,
    } as const;
    expect(parseBalance(new URLSearchParams(balanceQuery(state)))).toEqual(
      state
    );
    expect(balanceQuery(INITIAL_BALANCE)).toBe("vue=bilan");
    saveBalance(state);
    expect(window.location.search).toContain("vue=bilan");
    expect(readBalance(new URLSearchParams())).toEqual(state);
    expect(readBalance(new URLSearchParams("vue=bilan"))).toEqual(
      INITIAL_BALANCE
    );
  });

  it("ignore les valeurs inconnues", () => {
    expect(
      parseBalance(
        new URLSearchParams("type=X&mode=X&reference=X&objectif=-1&page=-3")
      )
    ).toEqual(INITIAL_BALANCE);
    expect(parseTarget("")).toBeNull();
    expect(parseTarget("1.5")).toBeNull();
    expect(parseTarget("80")).toBe(80);
  });
});
