import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toneText } from "@/components/shared/tones";
import { cn } from "@/lib/utils";
import {
  HousingCorrection,
  HousingPart,
  HousingSourceValue,
} from "@/models/housing";

const NONE = "–";
const number = (count: number) => count.toLocaleString("fr-FR");
const signed = (gap: number) =>
  gap === 0 ? "0" : `${gap > 0 ? "+" : "−"}${number(Math.abs(gap))}`;

/** Comparaison des sources : total, écart avec la BDNB et répartition, territoire par territoire. */
export function HousingSourcesTable({
  sources,
  correction,
}: {
  sources: HousingSourceValue[];
  correction: HousingCorrection | null;
}) {
  const reference =
    sources.find(({ source }) => source === "BDNB")?.housingCount ?? null;
  const kept = correction?.kind === "DISTRIBUTION" ? correction : null;
  const territories = new Map<string, string>();
  const collect = (parts: HousingPart[]) =>
    parts.forEach((part) =>
      territories.set(part.territoryId, part.territoryName)
    );
  sources.forEach(({ reading }) => collect(reading?.parts ?? []));
  collect(kept?.parts ?? []);

  const rows: {
    label: string;
    value: (source: HousingSourceValue) => number | null | undefined;
    kept?: number | null;
  }[] = [...territories]
    .sort(([, a], [, b]) => a.localeCompare(b, "fr", { numeric: true }))
    .map(([id, label]) => ({
      label,
      value: ({ reading }) =>
        reading?.parts.find((part) => part.territoryId === id)?.housingCount,
      kept: kept?.parts.find((part) => part.territoryId === id)?.housingCount,
    }));
  if (sources.some(({ reading }) => reading?.outside) || kept?.outside)
    rows.push({
      label: "Hors territoire",
      value: ({ reading }) => reading?.outside || null,
      kept: kept?.outside || null,
    });
  if (sources.some(({ reading }) => reading?.unassigned) || kept?.remainder)
    rows.push({
      label: "Non situés",
      value: ({ reading }) => reading?.unassigned || null,
      kept: kept?.remainder || null,
    });

  const cell = "px-1 text-right tabular-nums sm:px-2";
  // Téléphone : les quatre sources tiennent sans défiler
  const label = "px-1 whitespace-normal sm:px-2";
  return (
    <Table aria-label="Comparaison des sources">
      <TableHeader>
        <TableRow>
          <TableHead className={label}>Logements</TableHead>
          {sources.map(({ source, name, vintage }) => (
            <TableHead
              key={source}
              className="h-auto px-1 py-2 text-right sm:px-2"
            >
              {name}
              <span className="block text-xs font-normal text-muted-foreground">
                {vintage ?? "Non chargée"}
              </span>
            </TableHead>
          ))}
          {kept && (
            <TableHead className="h-auto px-1 py-2 text-right sm:px-2">
              Retenu
              <span className="block text-xs font-normal text-muted-foreground">
                À la main
              </span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow className="font-medium">
          <TableCell className={label}>Total</TableCell>
          {sources.map(({ source, vintage, housingCount }) => (
            <TableCell key={source} className={cell}>
              {housingCount !== null
                ? number(housingCount)
                : vintage
                  ? "Inconnu"
                  : NONE}
            </TableCell>
          ))}
          {kept && (
            <TableCell className={cell}>{number(kept.total ?? 0)}</TableCell>
          )}
        </TableRow>
        <TableRow>
          <TableCell className={label}>Écart avec la BDNB</TableCell>
          {sources.map(({ source, housingCount }) => {
            const gap =
              source === "BDNB" || housingCount === null || reference === null
                ? null
                : housingCount - reference;
            return (
              <TableCell
                key={source}
                className={cn(cell, gap && toneText.warning)}
              >
                {gap === null ? NONE : signed(gap)}
              </TableCell>
            );
          })}
          {kept && (
            <TableCell className={cell}>
              {reference === null
                ? NONE
                : signed((kept.total ?? 0) - reference)}
            </TableCell>
          )}
        </TableRow>
        {rows.map((row) => (
          <TableRow key={row.label}>
            <TableCell className={label}>{row.label}</TableCell>
            {sources.map((source) => {
              const value = row.value(source);
              return (
                <TableCell key={source.source} className={cell}>
                  {value == null ? NONE : number(value)}
                </TableCell>
              );
            })}
            {kept && (
              <TableCell className={cell}>
                {row.kept == null ? NONE : number(row.kept)}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
