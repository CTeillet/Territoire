"use client";

import { ReactNode, useCallback, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/shared/notice";
import {
  ParameterGroup,
  ParameterItem,
} from "@/components/parameters/other-parameter/parameter-group";
import { HousingSources } from "@/components/parameters/other-parameter/housing-sources";
import { ConfirmButton } from "@/components/parameters/housing-data/confirm-button";
import { FileSender } from "@/components/parameters/housing-data/file-sender";
import { ImportHistory } from "@/components/parameters/housing-data/import-history";
import { ImportReview } from "@/components/parameters/housing-data/import-review";
import { LoadForm } from "@/components/parameters/housing-data/load-form";
import { SourceDownload } from "@/components/parameters/housing-data/source-download";
import { TransferProgress } from "@/components/parameters/housing-data/transfer-progress";
import { SourceHelp } from "@/components/parameters/housing-data/source-help";
import {
  activateHousingImport,
  cancelHousingUpload,
  fetchHousingData,
  fetchHousingUpload,
  fetchHousingVersions,
  purgeHousingData,
  rollbackHousingData,
} from "@/lib/housing-data-api";
import { HousingSourceCode } from "@/models/housing";
import {
  HousingData,
  HousingUpload,
  HousingVersion,
} from "@/models/housing-data";

const POLL_DELAY = 2000;
const SOURCE_NAME: Record<HousingSourceCode, string> = {
  BDNB: "BDNB",
  IGN: "IGN",
  ARCEP: "Arcep",
  ENEDIS: "Enedis",
};

/** Import des données de logements : envoi, chargement, comparaison, activation (administrateurs). */
export function HousingDataSection() {
  const [data, setData] = useState<HousingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Source à mettre à jour, avant que son envoi commence. */
  const [source, setSource] = useState<HousingSourceCode | null>(null);
  /** Import à comparer. */
  const [reviewed, setReviewed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Changé quand les sources sont à relire. */
  const [version, setVersion] = useState(0);
  const [versions, setVersions] = useState<HousingVersion[]>([]);

  const show = useCallback((next: HousingData) => {
    setData(next);
    setError(null);
    setVersion((count) => count + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchHousingData()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        // Chargé pendant une absence : la comparaison attend
        const { upload, imports } = result;
        const last = imports.find((item) => item.id === upload?.importId);
        if (last && !last.active && last === imports[0]) setReviewed(last.id);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setUpload = useCallback(
    (upload: HousingUpload) =>
      setData((previous) => previous && { ...previous, upload }),
    []
  );

  const upload = data?.upload?.status === "LOADED" ? null : data?.upload;
  /** Le serveur travaille seul : il suffit de suivre. */
  const running =
    upload?.status === "LOADING" || upload?.status === "DOWNLOADING"
      ? upload.id
      : null;
  useEffect(() => {
    if (!running) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await fetchHousingUpload(running);
        if (cancelled) return;
        if (next.status === "LOADED") {
          const result = await fetchHousingData();
          if (cancelled) return;
          show(result);
          setReviewed(next.importId);
          setSource(null);
          return;
        }
        setUpload(next);
        if (next.status !== "LOADING" && next.status !== "DOWNLOADING") return;
      } catch {
        // Serveur injoignable un instant : l'essai suivant le dira
      }
      if (!cancelled) timer = setTimeout(poll, POLL_DELAY);
    };
    timer = setTimeout(poll, POLL_DELAY);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [running, setUpload, show]);

  const bdnb = data?.imports.find(
    (item) => item.active && item.source === "BDNB"
  );
  const complementary = !!bdnb;
  useEffect(() => {
    if (!complementary) return;
    let cancelled = false;
    fetchHousingVersions()
      .then((result) => {
        if (!cancelled) setVersions(result);
      })
      // Un signalement seulement : sans lui, tout reste possible
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [complementary, version]);

  /** Action qui rend l'état à jour des données. */
  const run = async (action: () => Promise<HousingData>, success: string) => {
    setBusy(true);
    try {
      show(await action());
      setReviewed(null);
      toast.success(success);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = (id: string, success: string) => {
    setSource(null);
    return run(async () => {
      await cancelHousingUpload(id);
      return fetchHousingData();
    }, success);
  };

  if (!data) {
    return (
      <ParameterGroup title="Données des logements">
        {error ? (
          <Notice tone="warning">{error}</Notice>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Chargement des données des logements...
          </p>
        )}
      </ParameterGroup>
    );
  }

  const current = upload?.source ?? source;
  const downloading = upload?.status === "DOWNLOADING";
  /** Téléchargement en échec : il n'a pas laissé de fichier. */
  const failed = !!upload && !downloading && upload.fileSize === null;
  /** Fichier envoyé, en entier ou non. */
  const sent = failed || !upload ? null : upload;
  const complete = sent && sent.received >= (sent.fileSize ?? 0);
  const quit = upload ? (
    <ConfirmButton
      label="Abandonner"
      title={
        downloading || failed
          ? "Abandonner ce téléchargement ?"
          : "Abandonner cet envoi ?"
      }
      action="Abandonner"
      variant="destructive-outline"
      disabled={busy}
      onConfirm={() =>
        cancel(
          upload.id,
          downloading || failed ? "Téléchargement abandonné" : "Envoi abandonné"
        )
      }
    >
      {!failed && "Ce qui est reçu est effacé du serveur. "}
      Les données utilisées ne changent pas.
    </ConfirmButton>
  ) : (
    <Button variant="outline" onClick={() => setSource(null)}>
      Annuler
    </Button>
  );
  const manual = (other: ReactNode) =>
    current && (
      <>
        <SourceHelp source={current} communes={bdnb?.communes ?? []} />
        <FileSender
          key={current}
          source={current}
          upload={sent}
          onChange={setUpload}
        >
          {other}
        </FileSender>
      </>
    );
  return (
    <ParameterGroup title="Données des logements">
      <ParameterItem title="Sources">
        <HousingSources
          version={version}
          action={(code) => {
            const newer = versions.find((item) => item.source === code);
            return (
              <>
                {newer && (
                  <Badge variant="info">
                    Nouvelle version : {newer.vintage}
                  </Badge>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!!upload || busy || (code !== "BDNB" && !bdnb)}
                  aria-label={`Mettre à jour ${SOURCE_NAME[code]}`}
                  onClick={() => {
                    setReviewed(null);
                    setSource(code);
                  }}
                >
                  Mettre à jour
                </Button>
              </>
            );
          }}
        />
        <p className="text-sm text-muted-foreground">
          Seule la BDNB est indispensable ; les autres sources aident à répartir
          un bâtiment entre plusieurs territoires
          {bdnb ? "." : " et se chargent après elle."}
        </p>
      </ParameterItem>

      {current && (
        <ParameterItem title={`Mise à jour : ${SOURCE_NAME[current]}`}>
          {!running && upload?.message && (
            <Notice tone="warning">{upload.message}</Notice>
          )}
          {downloading ? (
            <div className="space-y-3">
              <TransferProgress
                label="Téléchargement"
                name={`Téléchargement : ${SOURCE_NAME[current]}`}
                received={upload.received}
                total={upload.fileSize}
                estimated
              />
              <p role="status" className="text-sm text-muted-foreground">
                TMS télécharge puis charge les données. Vous pouvez quitter
                cette page.
              </p>
              {quit}
            </div>
          ) : running ? (
            <p role="status" className="flex items-center gap-2 text-sm">
              <LoaderCircle
                aria-hidden="true"
                className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
              />
              Vérification et chargement, moins d&apos;une minute le plus
              souvent. Vous pouvez quitter cette page.
            </p>
          ) : complete ? (
            <LoadForm key={sent.id} upload={sent} onChange={setUpload}>
              {quit}
            </LoadForm>
          ) : current === "BDNB" || sent ? (
            manual(quit)
          ) : (
            <>
              <SourceDownload
                key={`${current}-${upload?.id}`}
                source={current}
                again={failed}
                onChange={setUpload}
              >
                {quit}
              </SourceDownload>
              <details className="rounded-md border p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  Envoyer le fichier vous-même
                </summary>
                <div className="mt-3 space-y-3">{manual(null)}</div>
              </details>
            </>
          )}
        </ParameterItem>
      )}

      {reviewed && (
        <ParameterItem title="Comparer avant d'activer">
          <ImportReview
            key={reviewed}
            importId={reviewed}
            busy={busy}
            onActivate={() =>
              run(
                () => activateHousingImport(reviewed),
                "Données activées : les logements sont recalculés"
              )
            }
            onClose={() => setReviewed(null)}
          />
        </ParameterItem>
      )}

      <ParameterItem title="Historique">
        <ImportHistory
          data={data}
          busy={busy}
          onReview={setReviewed}
          onRollback={() =>
            run(rollbackHousingData, "Version précédente remise")
          }
          onPurge={() => run(purgeHousingData, "Anciens imports supprimés")}
        />
      </ParameterItem>
    </ParameterGroup>
  );
}
