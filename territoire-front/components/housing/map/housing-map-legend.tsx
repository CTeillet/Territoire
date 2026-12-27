"use client";

import { ReactNode, useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { textLink } from "@/components/shared/tones";
import {
  HOUSING_MAP_BACKGROUNDS,
  HOUSING_MAP_CATEGORIES,
  HOUSING_MAP_LAYERS,
  HousingMapBackground,
  HousingMapCategory,
  HousingMapData,
  HousingMapLayer,
} from "@/models/housing-map";

/** Même dessin que sur la carte : couleur, hachures, trait épais et lettre. */
export function CategorySwatch({ category }: { category: HousingMapCategory }) {
  const { color, letter } = HOUSING_MAP_CATEGORIES[category];
  return (
    <span
      aria-hidden="true"
      className="flex size-5 shrink-0 items-center justify-center rounded-xs text-xs font-bold text-gray-900"
      style={{
        border: `${category === "CORRECTED" ? 3 : 1.5}px solid ${color}`,
        background:
          category === "UNKNOWN"
            ? "repeating-linear-gradient(135deg, #4b5563 0 1.5px, #e5e7eb 1.5px 5px)"
            : `linear-gradient(${color}99, ${color}99), #fff`,
      }}
    >
      {letter}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}

function Choice({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      <Label htmlFor={id} className="flex-1 font-normal">
        {children}
      </Label>
    </div>
  );
}

const toggle = <T,>(items: readonly T[], item: T, on: boolean) =>
  on ? [...items, item] : items.filter((current) => current !== item);

/** Légende qui sert aussi à choisir ce que la carte montre. */
export function HousingMapLegend({
  counts,
  background,
  planAvailable,
  onBackground,
  layers,
  onLayers,
  categories,
  onCategories,
  relief,
}: {
  counts: HousingMapData["counts"];
  background: HousingMapBackground;
  planAvailable: boolean;
  onBackground: (background: HousingMapBackground) => void;
  layers: readonly HousingMapLayer[];
  onLayers: (layers: HousingMapLayer[]) => void;
  categories: readonly HousingMapCategory[];
  onCategories: (categories: HousingMapCategory[]) => void;
  /** Vue en relief. */
  relief: boolean;
}) {
  const id = useId();
  const all = Object.keys(HOUSING_MAP_CATEGORIES) as HousingMapCategory[];
  const complete = categories.length === all.length;
  return (
    <div className="space-y-4 text-sm">
      <Section title="Fond de carte">
        <RadioGroup
          value={background}
          onValueChange={(value) => onBackground(value as HousingMapBackground)}
          className="gap-2"
        >
          {(Object.keys(HOUSING_MAP_BACKGROUNDS) as HousingMapBackground[]).map(
            (value) => (
              <div key={value} className="flex items-center gap-2">
                <RadioGroupItem
                  id={`${id}-${value}`}
                  value={value}
                  disabled={value === "PLAN" && !planAvailable}
                />
                <Label htmlFor={`${id}-${value}`} className="font-normal">
                  {HOUSING_MAP_BACKGROUNDS[value]}
                </Label>
              </div>
            )
          )}
        </RadioGroup>
      </Section>
      <Section title="Afficher">
        {(Object.keys(HOUSING_MAP_LAYERS) as HousingMapLayer[]).map((layer) => (
          <Choice
            key={layer}
            checked={layers.includes(layer)}
            onChange={(on) => onLayers(toggle(layers, layer, on))}
          >
            {HOUSING_MAP_LAYERS[layer]}
          </Choice>
        ))}
      </Section>
      <Section title="État des bâtiments">
        {all.map((category) => (
          <Choice
            key={category}
            checked={categories.includes(category)}
            onChange={(on) => onCategories(toggle(categories, category, on))}
          >
            <CategorySwatch category={category} />
            <span className="flex-1">
              {HOUSING_MAP_CATEGORIES[category].label}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {(counts[category] ?? 0).toLocaleString("fr-FR")}
            </span>
          </Choice>
        ))}
        <button
          type="button"
          className={textLink}
          onClick={() => onCategories(complete ? [] : all)}
        >
          {complete ? "Tout masquer" : "Tout afficher"}
        </button>
      </Section>
      {relief && (
        <Section title="Relief">
          <p className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-5 shrink-0 rounded-xs border border-green-600"
              style={{
                background:
                  "repeating-linear-gradient(180deg, #16a34a 0 2.5px, #fff 2.5px 5px)",
              }}
            />
            Rayé : hauteur supposée, faute de mesure
          </p>
          <p className="text-xs text-muted-foreground">
            À plat : hauteur inconnue. Tournez et inclinez la carte à deux
            doigts ou avec le bouton droit de la souris.
          </p>
        </Section>
      )}
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>
          Couleur pleine et trait continu : estimation fiable. Couleur pâle et
          pointillés : à vérifier. Trait épais : corrigé à la main.
        </p>
        <p>
          Nombres de bâtiments dans les territoires ou tout près. En vue large,
          les territoires orange ont des bâtiments à traiter.
        </p>
      </div>
    </div>
  );
}
