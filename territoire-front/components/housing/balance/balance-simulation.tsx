"use client";

import { ReactNode } from "react";
import { balanceList } from "@/components/housing/balance/balance-lists";
import { textLink } from "@/components/shared/tones";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BalancePerimeter,
  BalanceThresholds,
  SimulatedCommune,
  simulateCommunes,
  sumSimulation,
} from "@/lib/housing-balance";
import { cn } from "@/lib/utils";
import { CommuneBalance, TerritoryBalance } from "@/models/housing-balance";

export const BALANCE_PERIMETER: Record<BalancePerimeter, string> = {
  TERRITORIES: "Territoires actuels",
  COMMUNE: "Toute la commune",
};

const number = (value: number) => value.toLocaleString("fr-FR");
/** « +34 », « −16 » ou « 0 ». */
const signed = (value: number) =>
  value > 0 ? `+${number(value)}` : number(value).replace("-", "−");

/** Une ligne de tableau sur ordinateur, une fiche sur téléphone. */
const rowClass = "grid grid-cols-2 py-2 md:table-row md:py-0";

function Cell({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <TableCell
      className={cn("py-1 tabular-nums md:py-2 md:text-right", className)}
    >
      <span className="block text-xs font-normal text-muted-foreground md:hidden">
        {label}
      </span>
      {children}
    </TableCell>
  );
}

function SimulationRow({
  row,
  name,
}: {
  row: SimulatedCommune;
  name: ReactNode;
}) {
  const least = row.minimum ? "≥ " : "";
  return (
    <TableRow className={rowClass}>
      <TableHead
        scope="row"
        className="col-span-2 h-auto bg-transparent py-1 md:py-2"
      >
        {name}
      </TableHead>
      <Cell label="Logements">
        {least}
        {number(row.housing)}
      </Cell>
      <Cell label="Territoires actuels">{number(row.current)}</Cell>
      <Cell label="Territoires théoriques" className="font-semibold">
        {least}
        {number(row.needed)}
      </Cell>
      <Cell label="Fourchette équilibrée">
        {number(row.low)} à {number(row.high)}
      </Cell>
      <Cell label="Écart">
        {least}
        {signed(row.needed - row.current)}
      </Cell>
    </TableRow>
  );
}

/** Combien de territoires il faudrait dans chaque commune pour l'objectif. */
export function BalanceSimulation({
  communes,
  territories,
  target,
  targetInput,
  perimeter,
  limits,
  onPerimeter,
  onOpen,
}: {
  communes: CommuneBalance[];
  /** Tous, quel que soit leur type : les logements d'une commune ne se séparent pas par type. */
  territories: TerritoryBalance[];
  target: number | null;
  targetInput: ReactNode;
  perimeter: BalancePerimeter;
  limits: BalanceThresholds;
  onPerimeter: (perimeter: BalancePerimeter) => void;
  onOpen: (list: string) => void;
}) {
  const rows = target
    ? simulateCommunes(communes, territories, target, perimeter, limits)
    : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Simulation : combien de territoires ?</CardTitle>
        <CardDescription>
          Nombre théorique pour que chacun ait autant de logements que
          l&apos;objectif. Une aide à la décision : aucun territoire n&apos;est
          modifié.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {targetInput}
          <div className="flex flex-col gap-2">
            <Label htmlFor="balance-perimeter">Logements retenus</Label>
            <NativeSelect
              id="balance-perimeter"
              value={perimeter}
              onChange={(e) => onPerimeter(e.target.value as BalancePerimeter)}
            >
              {Object.entries(BALANCE_PERIMETER).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        {!target ? (
          <p className="text-sm text-muted-foreground">
            Indiquez un objectif pour lancer la simulation.
          </p>
        ) : (
          <>
            <Table className="block md:table">
              <TableHeader className="hidden md:table-header-group">
                <TableRow>
                  <TableHead>Commune</TableHead>
                  <TableHead className="text-right">Logements</TableHead>
                  <TableHead className="text-right">Actuels</TableHead>
                  <TableHead className="text-right">
                    Théoriques pour {number(target)}
                  </TableHead>
                  <TableHead className="text-right">
                    De {limits.largePercent} à {limits.smallPercent} %
                  </TableHead>
                  <TableHead className="text-right">Écart</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="block md:table-row-group">
                {rows.map((row) => (
                  <SimulationRow
                    key={row.name}
                    row={row}
                    name={
                      row.current > 0 ? (
                        <button
                          type="button"
                          className={cn(textLink, "cursor-pointer")}
                          aria-label={`Voir les territoires de ${row.name}`}
                          onClick={() => onOpen(balanceList.city(row.name))}
                        >
                          {row.name}
                        </button>
                      ) : (
                        row.name
                      )
                    }
                  />
                ))}
              </TableBody>
              {rows.length > 1 && (
                <TableFooter className="block md:table-footer-group">
                  <SimulationRow row={sumSimulation(rows)} name="Total" />
                </TableFooter>
              )}
            </Table>
            <p className="text-xs text-muted-foreground">
              De {limits.largePercent} à {limits.smallPercent} % : territoires
              nécessaires s&apos;ils ont tous le plus grand, puis le plus petit
              nombre de logements encore équilibré. « ≥ » : des bâtiments ont un
              nombre inconnu. Les zones d&apos;activités et les bâtiments exclus
              ne comptent pas.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
