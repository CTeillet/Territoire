import { HousingOverview } from "@/models/housing";

/** Provenance et date de calcul d'une estimation. */
export function HousingSource({ overview }: { overview: HousingOverview }) {
  if (!overview.source || !overview.computedAt) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Source : {overview.source.name} {overview.source.vintage} (CSTB, Licence
      Ouverte 2.0) · calculé le{" "}
      {new Date(overview.computedAt).toLocaleString("fr-FR", {
        dateStyle: "short",
        timeStyle: "short",
      })}
    </p>
  );
}
