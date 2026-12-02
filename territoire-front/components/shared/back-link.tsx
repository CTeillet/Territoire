"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBackNavigation } from "@/hooks/use-back-navigation";

/**
 * Retour à la page d'où l'on vient (une personne, les territoires en retard...), au même endroit sur toutes les
 * fiches ; à défaut d'historique, à la liste `href`. Sur téléphone, la barre du haut porte ce bouton.
 */
export function BackLink({ href, label }: { href: string; label: string }) {
  const { target, onClick } = useBackNavigation({ href, title: label });
  if (!target) return null;
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2.5 max-md:hidden">
      <Link
        href={target.href}
        replace={!target.inHistory}
        onClick={onClick}
        aria-label={target.inHistory ? `Retour : ${target.title}` : undefined}
      >
        <ArrowLeft aria-hidden="true" />
        <span className="max-w-[60vw] truncate">{target.title}</span>
      </Link>
    </Button>
  );
}
