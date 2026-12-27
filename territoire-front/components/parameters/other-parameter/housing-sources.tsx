"use client";

import { ReactNode, useEffect, useState } from "react";
import { Notice } from "@/components/shared/notice";
import { Badge } from "@/components/ui/badge";
import { fetchHousingSources } from "@/lib/housing-api";
import {
  HOUSING_SOURCE_STATE,
  HousingSourceCode,
  HousingSourceStatus,
} from "@/models/housing";

const HELP = {
  OUTDATED:
    "Chargée par une ancienne version : recharger le même fichier et l'activer pour avoir le détail et la hauteur des constructions.",
  LOADED: "Chargée mais pas activée : ses données ne sont pas utilisées.",
};

const plural = (count: number, singular: string, many: string) =>
  `${count.toLocaleString("fr-FR")} ${count > 1 ? many : singular}`;

/** Sources de données sur les logements : ce qui est chargé, de quand, et ce qui manque. */
export function HousingSources({
  version,
  action,
}: {
  /** À changer pour relire les sources. */
  version?: number;
  /** Bouton de chaque source ; sans lui, la liste dit où les mettre à jour. */
  action?: (source: HousingSourceCode) => ReactNode;
}) {
  const [sources, setSources] = useState<HousingSourceStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchHousingSources()
      .then((result) => {
        if (!cancelled) setSources(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (error) return <Notice tone="warning">{error}</Notice>;
  if (!sources)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Chargement des sources...
      </p>
    );
  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-md border">
        {sources.map((source) => {
          const state = HOUSING_SOURCE_STATE[source.state];
          return (
            <li key={source.source} className="space-y-1 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {source.name} {source.vintage}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant={state.tone}>{state.label}</Badge>
                  {action?.(source.source)}
                </span>
              </div>
              {source.loadedAt && (
                <p className="text-muted-foreground">
                  {[
                    `Importée le ${new Date(source.loadedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`,
                    plural(
                      source.records ?? 0,
                      "enregistrement",
                      "enregistrements"
                    ),
                    source.rejects &&
                      plural(
                        source.rejects,
                        "ligne écartée",
                        "lignes écartées"
                      ),
                    `communes ${source.perimeter?.split(",").join(", ")}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {(source.state === "OUTDATED" || source.state === "LOADED") && (
                <p>{HELP[source.state]}</p>
              )}
              {source.pending && (
                <p>
                  Un import plus récent ({source.pending}) attend d&apos;être
                  activé.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {!action && (
        <p className="text-sm text-muted-foreground">
          Les administrateurs les mettent à jour dans Paramètres &gt; Données.
          Seule la BDNB est indispensable.
        </p>
      )}
    </div>
  );
}
