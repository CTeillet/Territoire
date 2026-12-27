"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { moveHousingCorrection } from "@/lib/housing-api";
import {
  correctionText,
  housingLabel,
  HousingSuspended,
} from "@/models/housing";

/** Corrections dont le bâtiment a disparu de la source : gardées sans effet, à rattacher à un bâtiment actuel. */
export function HousingSuspendedList({
  items,
  onMoved,
}: {
  items: HousingSuspended[];
  onMoved: () => void;
}) {
  const [moving, setMoving] = useState(false);

  const move = async (correctionId: string, groupId: string) => {
    setMoving(true);
    try {
      await moveHousingCorrection(correctionId, groupId);
      toast.success("Correction rattachée");
      onMoved();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setMoving(false);
    }
  };

  return (
    <section className="space-y-3 border-t pt-4">
      <h2 className="font-semibold">Bâtiments absents des données actuelles</h2>
      <p className="text-sm text-muted-foreground">
        Leur correction est gardée, mais sans effet tant qu&apos;elle n&apos;est
        pas rattachée à un bâtiment actuel.
      </p>
      <ul className="divide-y">
        {items.map(({ groupId, label, correction, candidates }) => (
          <li key={correction.id} className="space-y-2 py-3 text-sm">
            <p>{label ?? groupId}</p>
            <p>{correctionText(correction)}</p>
            <p className="text-muted-foreground">Motif : {correction.reason}</p>
            {candidates.length === 0 && (
              <p>Aucun bâtiment ressemblant dans les données actuelles.</p>
            )}
            {candidates.map((candidate) => {
              const name = candidate.addresses[0] ?? candidate.id;
              return (
                <div
                  key={candidate.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted p-2"
                >
                  <span>
                    {name} ·{" "}
                    {candidate.housingCount === null
                      ? "nombre inconnu"
                      : housingLabel(candidate.housingCount)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={moving || candidate.correction !== null}
                    aria-label={`Rattacher à ${name}`}
                    onClick={() => move(correction.id, candidate.id)}
                  >
                    {candidate.correction ? "Déjà corrigé" : "Rattacher"}
                  </Button>
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}
