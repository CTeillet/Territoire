import { ReactNode } from "react";
import { heightLabel } from "@/lib/housing-map";
import { HousingBreakdown as Breakdown } from "@/models/housing";

const summary = "cursor-pointer text-sm font-medium";
const count = (value: number | null) =>
  value === null ? "inconnu" : value.toLocaleString("fr-FR");

function Line({
  title,
  values,
  place,
  notes,
  children,
}: {
  title: string;
  values: string;
  place: string | null;
  notes: string[];
  children?: ReactNode;
}) {
  return (
    <li className="space-y-1 py-2">
      <div className="flex flex-wrap justify-between gap-x-4">
        <span className="min-w-0 break-words">{title}</span>
        <span className="tabular-nums">{values}</span>
      </div>
      <p className="text-muted-foreground">
        {[place ?? "Non situé", ...notes].join(" · ")}
      </p>
      {children}
    </li>
  );
}

/** Une construction : adresses, hauteur, logements d'après l'IGN et territoire. */
export function HousingConstructionLine({
  item,
}: {
  item: Breakdown["constructions"][number];
}) {
  return (
    <Line
      title={item.addresses.join(", ") || "Sans adresse"}
      values={`IGN : ${count(item.housingCount)}`}
      place={item.place}
      notes={[heightLabel([item]), ...item.notes]}
    >
      <p className="text-xs break-all text-muted-foreground">{item.id}</p>
    </Line>
  );
}

/** Détail par construction (IGN) et par adresse (Arcep, Enedis), replié : une grande résidence en a des dizaines. */
export function HousingBreakdown({ breakdown }: { breakdown: Breakdown }) {
  const { constructions, addresses } = breakdown;
  if (constructions.length + addresses.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Aucun détail par construction ni par adresse.
      </p>
    );
  }
  return (
    <>
      {constructions.length > 0 && (
        <details className="rounded-md border p-3">
          <summary className={summary}>
            Détail par construction ({constructions.length})
          </summary>
          <ul className="mt-2 divide-y text-sm">
            {constructions.map((item) => (
              <HousingConstructionLine key={item.id} item={item} />
            ))}
          </ul>
        </details>
      )}
      {addresses.length > 0 && (
        <details className="rounded-md border p-3">
          <summary className={summary}>
            Détail par adresse ({addresses.length})
          </summary>
          <ul className="mt-2 divide-y text-sm">
            {addresses.map((item, index) => (
              <Line
                key={index}
                title={item.label}
                values={`Arcep : ${count(item.arcep)} · Enedis : ${count(item.enedis)}`}
                place={item.place}
                notes={item.notes}
              >
                {item.history.length > 0 && (
                  <p className="text-muted-foreground">
                    Enedis par année :{" "}
                    {item.history
                      .map(
                        ({ year, housingCount }) => `${year} : ${housingCount}`
                      )
                      .join(", ")}
                  </p>
                )}
              </Line>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
