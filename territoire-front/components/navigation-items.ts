import {
  BarChart3,
  Building,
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
