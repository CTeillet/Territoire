"use client";

import { useEffect } from "react";
import { setPageTitle } from "@/lib/page-titles";

/**
 * Donne le titre de la page affichée (nom d'une personne, d'un territoire...) au bouton retour des pages suivantes
 * et à la barre du haut sur téléphone. Ne rend rien.
 */
export function PageTitle({ title }: { title: string }) {
  // À chaque rendu (sans effet si rien n'a changé) : l'adresse, lue après le rendu, est celle de la nouvelle page
  useEffect(() => {
    setPageTitle(window.location.pathname, title);
  });
  return null;
}
