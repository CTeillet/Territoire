import { describe, expect, it } from "vitest";
import { rankTerritories } from "@/lib/housing-balance";
import {
  balanceGeoJson,
  balanceHatch,
  balanceMapStyle,
} from "@/lib/housing-balance-map";
import { territoryBalance } from "../mocks/housing-balance";
import { housingSettings } from "../mocks/housing";
import { mapTerritory } from "../mocks/housing-map";

const partial = { status: "PARTIAL", unknownToCheck: 1 } as const;
const content = balanceGeoJson(
  rankTerritories(
    [
      territoryBalance(100),
      territoryBalance(300, {}, partial),
      territoryBalance(5, {}, { status: "UNKNOWN", housingCount: null }),
      territoryBalance(7),
    ],
    "WIDE",
    "TARGET",
    100,
    housingSettings()
  ),
  ["t100", "t300", "t5", "commerces"].map((id) => mapTerritory({ id }))
);

describe("Carte des écarts", () => {
  it("donne sa catégorie à chaque territoire qui a un contour", () => {
    expect(content.ecarts.features.map(({ properties }) => properties)).toEqual(
      [
        { id: "t100", name: "T-100", category: "BALANCED", minimum: false },
        { id: "t300", name: "T-300", category: "VERY_LARGE", minimum: true },
        { id: "t5", name: "T-5", category: "NONE", minimum: false },
      ]
    );
    expect(content["ecarts-noms"].features[0].geometry.type).toBe("Point");
  });

  it("se dessine aussi sans le plan IGN", () => {
    const style = balanceMapStyle(null, [], content);
    expect(Object.keys(style.sources)).toEqual(["ecarts", "ecarts-noms"]);
    expect(style.glyphs).toBeTruthy();
    const plan = balanceMapStyle(
      {
        version: 8,
        sources: { plan_ign: { type: "vector" } },
        layers: [{ id: "fond", type: "background" }],
      },
      [],
      content
    );
    expect(plan.layers[0].id).toBe("fond");
    expect(plan.layers.at(-1)!.id).toBe("ecarts-noms");
  });

  it("a des hachures en partie transparentes", () => {
    const { width, height, data } = balanceHatch();
    expect(data).toHaveLength(width * height * 4);
    expect(new Set(data.filter((_, i) => i % 4 === 3))).toEqual(
      new Set([0, 210])
    );
  });
});
