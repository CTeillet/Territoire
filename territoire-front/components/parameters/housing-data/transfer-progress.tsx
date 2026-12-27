import { toneMark } from "@/components/shared/tones";
import { formatSize } from "@/lib/housing-upload";
import { cn } from "@/lib/utils";

/** Avancement d'un envoi ou d'un téléchargement ; `total` est null tant qu'il n'est pas connu. */
export function TransferProgress({
  label,
  name,
  received,
  total,
  estimated,
}: {
  label: string;
  name: string;
  received: number;
  total: number | null;
  /** Total approché : l'avancement ne finit qu'avec le téléchargement. */
  estimated?: boolean;
}) {
  const percent = total
    ? Math.min(estimated ? 99 : 100, Math.floor((100 * received) / total))
    : null;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="min-w-0 font-medium break-all">{name}</span>
        <span className="text-muted-foreground tabular-nums">
          {total !== null &&
            `${formatSize(received)} sur ${estimated ? "environ " : ""}${formatSize(total)} · ${percent} %`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width]",
            toneMark.info
          )}
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
    </div>
  );
}
