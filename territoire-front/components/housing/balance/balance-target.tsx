"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseTarget } from "@/lib/housing-balance";

/** Objectif essayé à l'écran, sans changer celui des réglages. */
export function BalanceTarget({
  id,
  text,
  saved,
  onChange,
}: {
  id: string;
  /** Texte saisi, partagé par les champs de la page. */
  text: string;
  saved: number | null;
  onChange: (text: string) => void;
}) {
  const invalid = text !== "" && parseTarget(text) === null;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Objectif (logements)</Label>
      <Input
        id={id}
        type="number"
        min={1}
        max={10000}
        value={text}
        aria-invalid={invalid}
        aria-describedby={`${id}-help`}
        onChange={(e) => onChange(e.target.value)}
      />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {invalid
          ? "Un nombre entier de 1 à 10 000."
          : saved === null
            ? "Essai, à fixer dans Paramètres > Réglages."
            : `Essai : l'objectif réglé est ${saved}.`}
      </p>
    </div>
  );
}
