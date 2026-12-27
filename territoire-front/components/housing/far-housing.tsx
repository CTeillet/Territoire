"use client";

import { useEffect, useState } from "react";
import { HousingGroupList } from "@/components/housing/housing-group-list";
import { Button } from "@/components/ui/button";
import { fetchFarHousing } from "@/lib/housing-api";
import { HousingFarPage } from "@/models/housing";

/** Bâtiments au-delà de la distance de détection, cherchés et paginés par le serveur : il y en a des milliers. */
export function FarHousing({ search }: { search: string }) {
  const [request, setRequest] = useState({ search, page: 0 });
  const [result, setResult] = useState<HousingFarPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  // La recherche n'est envoyée qu'une fois la saisie posée ; elle ramène à la première page
  useEffect(() => {
    const timer = setTimeout(
      () =>
        setRequest((current) =>
          current.search === search ? current : { search, page: 0 }
        ),
      300
    );
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    fetchFarHousing(request.search, request.page)
      .then((page) => {
        if (cancelled) return;
        setResult(page);
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [request]);

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  }
  if (!result) {
    return <p className="text-sm text-muted-foreground">Chargement...</p>;
  }
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const goTo = (page: number) =>
    setRequest((current) => ({ ...current, page }));
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {result.total.toLocaleString("fr-FR")} bâtiments éloignés,{" "}
        {result.totalHousing.toLocaleString("fr-FR")} logements
      </p>
      <HousingGroupList
        groups={result.groups}
        emptyMessage="Aucun bâtiment éloigné."
      />
      {pages > 1 && (
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={result.page === 0}
            onClick={() => goTo(result.page - 1)}
          >
            Précédent
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {result.page + 1} sur {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={result.page + 1 >= pages}
            onClick={() => goTo(result.page + 1)}
          >
            Suivant
          </Button>
        </div>
      )}
    </div>
  );
}
