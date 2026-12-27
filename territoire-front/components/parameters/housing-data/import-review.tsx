"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/shared/notice";
import { ConfirmButton } from "@/components/parameters/housing-data/confirm-button";
import { fetchImportReview } from "@/lib/housing-data-api";
import {
  HousingImportCounts,
  HousingImportReview,
} from "@/models/housing-data";

const number = (value: number) => value.toLocaleString("fr-FR");
const plural = (count: number, singular: string, many: string) =>
  `${number(count)} ${count > 1 ? many : singular}`;
const signed = (value: number) =>
  value === 0
    ? "sans changement"
    : `${value > 0 ? "+" : "−"}${number(Math.abs(value))}`;

function Counts({
  before,
  after,
  records,
}: {
  before: HousingImportCounts | null;
  after: HousingImportCounts | null;
  /** Nom d'un enregistrement, au singulier et au pluriel. */
  records: [string, string];
}) {
  if (!after) {
    return (
      <span className="text-muted-foreground">
        Absente ({number(before?.housing ?? 0)} logements aujourd&apos;hui)
      </span>
    );
  }
  return (
    <>
      <span className="tabular-nums">
        {plural(after.housing, "logement", "logements")}
        {before && (
          <span className="text-muted-foreground">
            {" "}
            ({signed(after.housing - before.housing)})
          </span>
        )}
      </span>
      <span className="text-muted-foreground tabular-nums">
        {plural(after.records, ...records)}
        {after.unknown > 0 &&
          `, dont ${number(after.unknown)} au nombre inconnu`}
      </span>
    </>
  );
}

/** Ce qu'un import changerait, puis son activation. */
export function ImportReview({
  importId,
  busy,
  onActivate,
  onClose,
}: {
  importId: string;
  busy: boolean;
  onActivate: () => void;
  onClose: () => void;
}) {
  const [review, setReview] = useState<HousingImportReview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchImportReview(importId)
      .then((result) => {
        if (!cancelled) setReview(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [importId]);

  if (error) return <Notice tone="warning">{error}</Notice>;
  if (!review) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Comparaison avec les données actuelles...
      </p>
    );
  }
  const { item, current, communes, rejects, lostCorrections, alerts } = review;
  const name = `${item.name} ${item.vintage}`;
  const records: [string, string] =
    item.source === "BDNB" ? ["bâtiment", "bâtiments"] : ["ligne", "lignes"];
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {current
          ? `Comparé à ${current.name} ${current.vintage}, utilisée aujourd'hui.`
          : "Aucune autre donnée de cette source n'est utilisée aujourd'hui."}
      </p>
      {alerts.length > 0 && (
        <Notice tone="warning">
          <p className="font-medium">À vérifier avant d&apos;activer</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {alerts.map((alert) => (
              <li key={alert}>{alert}</li>
            ))}
          </ul>
        </Notice>
      )}
      <ul className="divide-y rounded-md border text-sm">
        {communes.map(({ code, name: commune, before, after }) => (
          <li
            key={code ?? ""}
            className="grid gap-x-4 gap-y-0.5 p-3 sm:grid-cols-[2fr_2fr_3fr]"
          >
            <span className="font-medium">
              {commune ?? code ?? "Toutes les communes"}
            </span>
            <Counts before={before} after={after} records={records} />
          </li>
        ))}
      </ul>
      {lostCorrections.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            Corrections à rattacher ({number(lostCorrections.length)})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {lostCorrections.map((label, index) => (
              <li key={index}>{label}</li>
            ))}
          </ul>
        </details>
      )}
      {rejects.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            Lignes mises de côté ({number(item.rejects)})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {rejects.map(({ reason, count }) => (
              <li key={reason}>
                {reason} : {number(count)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        <ConfirmButton
          label="Activer"
          title={`Activer ${name} ?`}
          action="Activer"
          variant="default"
          disabled={busy}
          onConfirm={onActivate}
        >
          Tous les utilisateurs verront les nombres de logements calculés avec
          ces données. Vous pourrez revenir à la version précédente.
        </ConfirmButton>
        <Button variant="outline" onClick={onClose}>
          Fermer
        </Button>
      </div>
    </div>
  );
}
