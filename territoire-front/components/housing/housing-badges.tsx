import {
  CircleCheck,
  CircleHelp,
  CircleSlash,
  LucideIcon,
  MapPinOff,
  PencilLine,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { HousingGroup, HousingHypothesis } from "@/models/housing";

/** Mêmes repères partout : couleur, icône et texte, jamais la couleur seule. */
const STATES = {
  PROPOSAL: { label: "Proposition", variant: "info", icon: CircleCheck },
  HYPOTHESIS: { label: "Hypothèse", variant: "neutral", icon: CircleHelp },
  CONTRADICTION: {
    label: "Contradiction",
    variant: "danger",
    icon: TriangleAlert,
  },
  UNLOCATED: { label: "Non situé", variant: "outline", icon: MapPinOff },
  NO_DATA: { label: "Sans données", variant: "outline", icon: CircleSlash },
  CORRECTED: { label: "Corrigé", variant: "success", icon: PencilLine },
  EXCLUDED: { label: "Exclu", variant: "neutral", icon: PencilLine },
  REVIEW: { label: "À revoir", variant: "warning", icon: RotateCcw },
} as const satisfies Record<
  string,
  { label: string; variant: string; icon: LucideIcon }
>;

export type HousingState = keyof typeof STATES;

export function HousingStateBadge({ state }: { state: HousingState }) {
  const { label, variant, icon: Icon } = STATES[state];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}

/** Une hypothèse contredite est signalée comme telle, une proposition ne l'est jamais. */
export const hypothesisState = ({
  proposal,
  conditions,
}: HousingHypothesis): HousingState => {
  if (proposal) return "PROPOSAL";
  return conditions.some(
    ({ condition, problems }) =>
      condition === "AGREEMENT" && problems.length > 0
  )
    ? "CONTRADICTION"
    : "HYPOTHESIS";
};

/** Correction d'un bâtiment et, s'il reste des logements à répartir, ce qu'apportent les sources. */
export function groupStates({
  correction,
  insights,
}: HousingGroup): HousingState[] {
  const states: HousingState[] = [];
  if (correction) {
    if (correction.reviews.length > 0) states.push("REVIEW");
    else
      states.push(correction.kind === "EXCLUSION" ? "EXCLUDED" : "CORRECTED");
    if (!correction.remainder) return states;
  }
  const strong = insights.filter(
    (insight) => insight === "PROPOSAL" || insight === "CONTRADICTION"
  );
  return [...states, ...(strong.length > 0 ? strong : insights)];
}
