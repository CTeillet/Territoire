import { Badge } from "@/components/ui/badge";
import {
  HOUSING_STATUS,
  housingCountLabel,
  TerritoryHousing,
} from "@/models/housing";
import { cn } from "@/lib/utils";

/** Nombre de logements d'un territoire et ce qu'il vaut : « 65 », « ≥ 65 Partiel », « À répartir », « Inconnu ». */
export function HousingCount({
  housing,
  className,
}: {
  housing: TerritoryHousing;
  className?: string;
}) {
  const count = housingCountLabel(housing);
  const status = HOUSING_STATUS[housing.status];
  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1",
        className
      )}
    >
      {count !== null && (
        <span className="whitespace-nowrap tabular-nums">{count}</span>
      )}
      {status && <Badge variant={status.tone}>{status.label}</Badge>}
    </span>
  );
}
