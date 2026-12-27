"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import {
  HousingStateBadge,
  hypothesisState,
} from "@/components/housing/housing-badges";
import { textLink, toneText } from "@/components/shared/tones";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  distributionText,
  HOUSING_CONDITION,
  HOUSING_ORIGIN,
  HOUSING_RELIABILITY,
  HousingHypothesis,
} from "@/models/housing";

const MAX_PROBLEMS = 3;

function Problems({ problems }: { problems: string[] }) {
  const [all, setAll] = useState(false);
  const hidden = problems.length - MAX_PROBLEMS;
  return (
    <ul className="space-y-0.5 text-muted-foreground">
      {(all ? problems : problems.slice(0, MAX_PROBLEMS)).map((problem) => (
        <li key={problem}>{problem}</li>
      ))}
      {hidden > 0 && (
        <li>
          <button
            type="button"
            className={textLink}
            aria-expanded={all}
            onClick={() => setAll((current) => !current)}
          >
            {all
              ? "Moins de détails"
              : `et ${hidden} ${hidden > 1 ? "autres" : "autre"}`}
          </button>
        </li>
      )}
    </ul>
  );
}

/** Répartition selon une source : ce qu'elle donne, les conditions remplies et ce qui bloque. */
export function HousingHypothesisCard({
  hypothesis,
  onUse,
}: {
  hypothesis: HousingHypothesis;
  onUse: () => void;
}) {
  const { origin, vintage, proposal, conditions } = hypothesis;
  const reliability = HOUSING_RELIABILITY[hypothesis.reliability];
  const missing = conditions.filter(({ problems }) => problems.length > 0);
  return (
    <section
      aria-label={HOUSING_ORIGIN[origin]}
      className="space-y-3 rounded-md border p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">
          {HOUSING_ORIGIN[origin]} {vintage}
        </h3>
        <div className="flex flex-wrap gap-2">
          <HousingStateBadge state={hypothesisState(hypothesis)} />
          {proposal && (
            <Badge variant={reliability.tone}>{reliability.label}</Badge>
          )}
        </div>
      </div>
      <p>{distributionText(hypothesis)}</p>
      <div className="space-y-1">
        <p className="font-medium">
          {proposal
            ? "Toutes les conditions sont remplies."
            : `Pas de proposition automatique : ${missing.length} ${missing.length > 1 ? "conditions non remplies" : "condition non remplie"} sur ${conditions.length}.`}
        </p>
        <ul className="space-y-1">
          {conditions.map(({ condition, problems }) => {
            const met = problems.length === 0;
            const Icon = met ? Check : X;
            return (
              <li key={condition} className="flex gap-2">
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    met ? toneText.success : toneText.danger
                  )}
                />
                <div className="min-w-0 break-words">
                  <span className="sr-only">
                    {met ? "Rempli : " : "Non rempli : "}
                  </span>
                  {HOUSING_CONDITION[condition][met ? "met" : "unmet"]}
                  {!met && <Problems problems={problems} />}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Reprendre dans la correction : ${HOUSING_ORIGIN[origin]}`}
        onClick={onUse}
      >
        Reprendre dans la correction
      </Button>
    </section>
  );
}
