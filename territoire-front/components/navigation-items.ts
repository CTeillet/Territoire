import {
  BarChart3,
  Building,
  Building2,
  Calendar,
  ChartBar,
  Clock,
  Contact,
  Ellipsis,
  House,
  Inbox,
  MapPin,
  Printer,
  Settings,
} from "lucide-react";
import { canSendAccess } from "@/lib/person-access-api";
import { canManageSettings, Role } from "@/models/role";

/** Rubriques réservées à certains rôles ; les autres sont visibles de tous. */
export function canSeePage(url: string, role?: Role | null): boolean {
  if (url === "/demandes") return canSendAccess(role);
  if (url === "/territoires/logements") return canManageSettings(role);
  return true;
}

/** Rubriques de l'application de gestion : menu latéral et recherche rapide (Ctrl+K). */
// Menu items.
export const dashboardItems = [
  {
    title: "Tableau de bord",
    url: "/",
    icon: ChartBar,
  },
];

// Territory-related items
export const territoryItems = [
  {
    title: "Territoires",
    url: "/territoires",
    icon: Building,
  },
  {
    title: "Territoires en retard",
    url: "/territoires/retards",
    icon: Clock,
  },
  {
    title: "Territoires non parcourus",
    url: "/territoires/non-parcourus",
    icon: MapPin,
  },
  {
    title: "Impression des cartes",
    url: "/territoires/impression",
    icon: Printer,
  },
  {
    title: "Contrôle des logements",
    url: "/territoires/logements",
    icon: Building2,
  },
];

// Other items
export const otherItems = [
  {
    title: "Personnes",
    url: "/personnes",
    icon: Contact,
  },
  {
    title: "Demandes",
    url: "/demandes",
    icon: Inbox,
  },
  {
    title: "Campagnes",
    url: "/campagnes",
    icon: Calendar,
  },
  {
    title: "Statistiques",
    url: "/statistiques",
    icon: BarChart3,
  },
  {
    title: "Paramètres",
    url: "/parametres",
    icon: Settings,
  },
];

/**
 * Barre d'onglets du téléphone (app iOS comprise), comme sur iPhone : les rubriques principales, cinq au plus et
 * d'un seul mot ; les autres sont rangées sous « Plus ». Demandes n'apparaît qu'aux rôles qui les traitent.
 */
export const tabItems = [
  { title: "Accueil", url: "/", icon: House },
  { title: "Territoires", url: "/territoires", icon: Building },
  { title: "Personnes", url: "/personnes", icon: Contact },
  { title: "Demandes", url: "/demandes", icon: Inbox },
  { title: "Plus", url: "/plus", icon: Ellipsis },
];

const tabUrls = new Set(tabItems.map((item) => item.url));

/** Page « Plus » : les rubriques absentes de la barre d'onglets, groupées comme dans le menu latéral. */
export const moreSections = [
  {
    title: "Territoires",
    items: territoryItems.filter((item) => !tabUrls.has(item.url)),
  },
  {
    title: "Gestion",
    items: otherItems.filter((item) => !tabUrls.has(item.url)),
  },
];
