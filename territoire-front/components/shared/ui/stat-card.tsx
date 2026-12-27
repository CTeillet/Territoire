import React from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Tone, toneText } from "@/components/shared/tones";

interface StatCardProps {
  title: string;
  value: number | string;
  /** Ton du chiffre, ex. « success » pour un résultat positif (couleur du thème sinon). */
  tone?: Tone;
  /** Précision sous le chiffre. */
  hint?: string;
  /** Ouvre ce qu'il y a derrière le chiffre : toute la carte devient un bouton. */
  onClick?: () => void;
}

/** Chiffre clé (tableau de bord, statistiques d'une campagne) : la même carte partout. */
export function StatCard({ title, value, tone, hint, onClick }: StatCardProps) {
  return (
    <Card
      className={cn(
        "gap-1 p-4",
        onClick &&
          "relative transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-muted/50"
      )}
    >
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      <p
        className={cn(
          "text-2xl font-bold tabular-nums",
          tone && toneText[tone]
        )}
      >
        {value}
      </p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {onClick && (
        <button
          type="button"
          aria-label={`Voir le détail : ${title}`}
          className="absolute inset-0 cursor-pointer rounded-xl outline-none"
          onClick={onClick}
        />
      )}
    </Card>
  );
}
