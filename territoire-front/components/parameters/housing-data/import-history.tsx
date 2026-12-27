"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/parameters/housing-data/confirm-button";
import { HousingData } from "@/models/housing-data";

const plural = (count: number, singular: string, many: string) =>
  `${count.toLocaleString("fr-FR")} ${count > 1 ? many : singular}`;

/** Imports gardés, retour à la version précédente et suppression de ceux qui ne servent plus. */
export function ImportHistory({
  data: { imports, canRollback },
  busy,
  onReview,
  onRollback,
  onPurge,
}: {
  data: HousingData;
  busy: boolean;
  onReview: (importId: string) => void;
  onRollback: () => void;
  onPurge: () => void;
}) {
  if (imports.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Aucune donnée chargée : commencez par la BDNB, la seule indispensable.
      </p>
    );
  }
  // Le serveur garde les imports arrivés depuis la dernière activation
  const lastActive = Math.max(
    0,
    ...imports
      .filter((item) => item.active)
      .map((item) => Date.parse(item.loadedAt))
  );
  const removable = imports.some(
    (item) =>
      !item.active && !item.previous && Date.parse(item.loadedAt) < lastActive
  );
  const previous = imports
    .filter((item) => item.previous)
    .map((item) => `${item.name} ${item.vintage}`)
    .join(", ");
  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-md border text-sm">
        {imports.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 p-3"
          >
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {item.name} {item.vintage}
                {item.active && <Badge variant="success">Utilisée</Badge>}
                {!item.active && item.previous && (
                  <Badge variant="neutral">Précédente</Badge>
                )}
              </p>
              <p className="text-muted-foreground">
                {[
                  `Chargée le ${new Date(item.loadedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`,
                  plural(item.communes.length, "commune", "communes"),
                  item.source === "BDNB"
                    ? plural(item.records, "bâtiment", "bâtiments")
                    : plural(item.records, "ligne", "lignes"),
                ].join(" · ")}
              </p>
            </div>
            {!item.active && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={`Comparer ${item.name} ${item.vintage}`}
                onClick={() => onReview(item.id)}
              >
                Comparer
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {canRollback && (
          <ConfirmButton
            label="Revenir à la version précédente"
            title="Revenir à la version précédente ?"
            action="Revenir"
            disabled={busy}
            onConfirm={onRollback}
          >
            TMS utilisera de nouveau : {previous}. Les corrections manuelles
            sont gardées.
          </ConfirmButton>
        )}
        {removable && (
          <ConfirmButton
            label="Supprimer les anciens imports"
            title="Supprimer les anciens imports ?"
            action="Supprimer"
            variant="destructive-outline"
            disabled={busy}
            onConfirm={onPurge}
          >
            Sont gardés : la version utilisée, la précédente et les imports
            chargés depuis la dernière activation. Les autres sont supprimés
            définitivement ; il faudrait renvoyer leur fichier.
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}
