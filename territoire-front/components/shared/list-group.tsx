import React from "react";
import Link from "next/link";
import { ChevronRight, LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Liste groupée, comme les Réglages de l'iPhone : un titre de section, puis des lignes d'au moins 44 px séparées
 * par un filet, dans un bloc aux coins arrondis.
 */
export function ListGroup({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-1.5">
      {title && (
        <h2 className="px-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {title}
        </h2>
      )}
      <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
        {children}
      </ul>
    </section>
  );
}

interface ListRowContentProps {
  icon?: LucideIcon;
  label: React.ReactNode;
  /** Ligne d'action destructive (se déconnecter...) : en rouge, sans chevron. */
  destructive?: boolean;
  /** Chevron à droite : la ligne ouvre une page. */
  chevron?: boolean;
}

const rowClassName =
  "flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/60 active:bg-muted";

function RowContent({
  icon: Icon,
  label,
  destructive,
  chevron,
}: ListRowContentProps) {
  return (
    <>
      {Icon && (
        <Icon
          aria-hidden="true"
          className={cn(
            "size-5 shrink-0",
            destructive ? "text-destructive" : "text-muted-foreground"
          )}
        />
      )}
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          destructive && "text-destructive"
        )}
      >
        {label}
      </span>
      {chevron && (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      )}
    </>
  );
}

/** Ligne qui ouvre une page de l'application. */
export function ListLinkRow({
  href,
  ...content
}: Omit<ListRowContentProps, "chevron"> & { href: string }) {
  return (
    <li>
      <Link href={href} className={rowClassName}>
        <RowContent {...content} chevron />
      </Link>
    </li>
  );
}

/** Ligne qui lance une action (ouvrir un réglage, se déconnecter...). */
export function ListButtonRow({
  onClick,
  ...content
}: ListRowContentProps & { onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className={rowClassName}>
        <RowContent {...content} />
      </button>
    </li>
  );
}
