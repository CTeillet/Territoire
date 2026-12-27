"use client";

import { ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/shared/notice";
import { SearchInput } from "@/components/shared/search-input";
import { fetchUploadCommunes, loadHousingUpload } from "@/lib/housing-data-api";
import { vintageOf } from "@/lib/housing-upload";
import { filterBySearch } from "@/lib/search";
import { HousingCommune, HousingUpload } from "@/models/housing-data";
import { VINTAGE_EXAMPLE } from "@/components/parameters/housing-data/source-help";

const SEARCH_FROM = 10;

/** Fichier arrivé en entier : millésime et communes à garder, puis chargement. */
export function LoadForm({
  upload,
  onChange,
  children,
}: {
  upload: HousingUpload;
  onChange: (upload: HousingUpload) => void;
  /** Autre bouton, à côté de « Vérifier et charger ». */
  children: ReactNode;
}) {
  const [communes, setCommunes] = useState<HousingCommune[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [vintage, setVintage] = useState(
    upload.vintage ?? vintageOf(upload.fileName)
  );
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const { id } = upload;

  useEffect(() => {
    let cancelled = false;
    fetchUploadCommunes(id)
      .then((result) => {
        if (cancelled) return;
        // Les communes proposées d'abord : elles sont une poignée parmi celles du département
        setCommunes(
          result.toSorted((a, b) => Number(b.selected) - Number(a.selected))
        );
        setChosen(
          new Set(result.filter((c) => c.selected).map(({ code }) => code))
        );
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const toggle = (code: string) =>
    setChosen((previous) => {
      const next = new Set(previous);
      if (!next.delete(code)) next.add(code);
      return next;
    });

  const load = async (event: React.FormEvent) => {
    event.preventDefault();
    setStarting(true);
    setError(null);
    try {
      onChange(await loadHousingUpload(id, vintage.trim(), [...chosen]));
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  };

  const shown = filterBySearch(communes ?? [], search, (c) => [c.name, c.code]);
  return (
    <form onSubmit={load} className="space-y-4">
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <div className="flex flex-col gap-2 sm:max-w-xs">
        <Label htmlFor="housing-vintage">Millésime</Label>
        <Input
          id="housing-vintage"
          value={vintage}
          maxLength={64}
          required
          placeholder={`ex. ${VINTAGE_EXAMPLE[upload.source]}`}
          onChange={(e) => setVintage(e.target.value)}
        />
      </div>
      {communes ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">
            Communes à garder ({chosen.size})
          </legend>
          {communes.length > SEARCH_FROM && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Nom ou code INSEE"
              label="Chercher une commune"
            />
          )}
          <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
            {shown.map(({ code, name, buildings }) => (
              <li key={code}>
                <Label className="min-h-11 cursor-pointer gap-3 px-3 py-2 font-normal hover:bg-muted/60">
                  <Checkbox
                    checked={chosen.has(code)}
                    onCheckedChange={() => toggle(code)}
                    aria-label={name ?? code}
                  />
                  <span className="min-w-0 flex-1">
                    {name}{" "}
                    <span className="text-muted-foreground tabular-nums">
                      {code}
                    </span>
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {buildings.toLocaleString("fr-FR")} bât.
                  </span>
                </Label>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="p-3 text-sm text-muted-foreground">
                Aucune commune de ce nom dans le fichier.
              </li>
            )}
          </ul>
        </fieldset>
      ) : (
        !error && (
          <p role="status" className="text-sm text-muted-foreground">
            Lecture des communes du fichier...
          </p>
        )
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={
            starting || !communes || chosen.size === 0 || !vintage.trim()
          }
        >
          Vérifier et charger
        </Button>
        {children}
      </div>
      <p className="text-sm text-muted-foreground">
        TMS continue d&apos;utiliser les données actuelles : vous pourrez
        comparer avant d&apos;activer.
      </p>
    </form>
  );
}
