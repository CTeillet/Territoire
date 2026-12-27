"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { Pause, Play, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/shared/notice";
import { toneMark } from "@/components/shared/tones";
import { createHousingUpload } from "@/lib/housing-data-api";
import {
  formatSize,
  isAbort,
  remainingTime,
  sendFile,
} from "@/lib/housing-upload";
import { cn } from "@/lib/utils";
import { HousingSourceCode } from "@/models/housing";
import { HousingUpload } from "@/models/housing-data";
import { SOURCE_ACCEPT } from "@/components/parameters/housing-data/source-help";

/**
 * Choix du fichier et envoi, avec pause et reprise. `upload` est null avant le premier envoi ; après une coupure ou un
 * retour sur la page, choisir de nouveau le même fichier envoie seulement la suite.
 */
export function FileSender({
  source,
  upload,
  onChange,
  children,
}: {
  source: HousingSourceCode;
  upload: HousingUpload | null;
  onChange: (upload: HousingUpload) => void;
  /** Autre bouton, à côté de « Envoyer ». */
  children: ReactNode;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  // Page quittée : l'envoi s'arrête, ce qui est arrivé reste sur le serveur
  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (!sending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sending]);

  const choose = (chosen: File | null) => {
    setError(null);
    if (chosen && upload && chosen.size !== upload.fileSize) {
      setFile(null);
      setError(
        `Ce n'est pas le même fichier : ${upload.fileName} (${formatSize(upload.fileSize)}) est attendu. Pour en envoyer un autre, abandonnez cet envoi.`
      );
      return;
    }
    setFile(chosen);
  };

  const send = async () => {
    if (!file) return;
    const abort = new AbortController();
    controller.current = abort;
    setSending(true);
    setError(null);
    setRemaining(null);
    try {
      const started = upload ?? (await createHousingUpload(source, file));
      onChange(started);
      const from = started.received;
      const since = Date.now();
      await sendFile(started, file, abort.signal, (next) => {
        setRemaining(
          remainingTime(
            next.received - from,
            Date.now() - since,
            file.size - next.received
          )
        );
        onChange(next);
      });
    } catch (e) {
      if (!abort.signal.aborted && !isAbort(e)) setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const percent = upload
    ? Math.floor((100 * upload.received) / upload.fileSize)
    : 0;
  const started = (upload?.received ?? 0) > 0;
  return (
    <div className="space-y-3">
      {upload && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="min-w-0 font-medium break-all">
              {upload.fileName}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {formatSize(upload.received)} sur {formatSize(upload.fileSize)} ·{" "}
              {percent} %
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Envoi du fichier"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn(
                "h-full rounded-full transition-[width]",
                toneMark.info
              )}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}
      {sending ? (
        <>
          <p className="text-sm text-muted-foreground">
            {remaining ? `Temps restant : ${remaining}. ` : "Envoi en cours. "}
            Restez sur cette page jusqu&apos;à la fin de l&apos;envoi.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => controller.current?.abort()}
            >
              <Pause aria-hidden="true" />
              Mettre en pause
            </Button>
            {children}
          </div>
        </>
      ) : (
        <>
          {!(file && started) && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="housing-file">
                {upload ? "Le même fichier, pour envoyer la suite" : "Fichier"}
              </Label>
              <Input
                id="housing-file"
                type="file"
                accept={SOURCE_ACCEPT[source]}
                onChange={(e) => choose(e.target.files?.[0] ?? null)}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={send} disabled={!file}>
              {upload ? (
                <Play aria-hidden="true" />
              ) : (
                <Upload aria-hidden="true" />
              )}
              {upload ? "Reprendre l'envoi" : "Envoyer"}
            </Button>
            {children}
          </div>
        </>
      )}
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
    </div>
  );
}
