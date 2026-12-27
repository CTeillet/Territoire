"use client";

import { ReactNode, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/shared/notice";
import { downloadHousingSource } from "@/lib/housing-data-api";
import { HousingSourceCode } from "@/models/housing";
import { HousingUpload } from "@/models/housing-data";

const ORIGIN: Partial<Record<HousingSourceCode, string>> = {
  IGN: "les bâtiments tels qu'ils sont aujourd'hui à l'IGN",
  ARCEP: "le dernier trimestre publié par l'Arcep",
  ENEDIS: "toutes les années publiées par Enedis",
};

/** Source que TMS va chercher lui-même, pour les communes de la BDNB active. */
export function SourceDownload({
  source,
  again,
  onChange,
  children,
}: {
  source: HousingSourceCode;
  /** Après un échec. */
  again: boolean;
  onChange: (upload: HousingUpload) => void;
  /** Autre bouton, à côté de « Télécharger ». */
  children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      onChange(await downloadHousingSource(source));
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        TMS télécharge {ORIGIN[source]}, pour les mêmes communes que la BDNB,
        puis les charge. Vous comparez avant d&apos;activer.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={start} disabled={starting}>
          <Download aria-hidden="true" />
          {again ? "Réessayer" : "Télécharger"}
        </Button>
        {children}
      </div>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
    </div>
  );
}
