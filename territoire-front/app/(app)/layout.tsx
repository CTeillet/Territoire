import React from "react";
import type { Viewport } from "next";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileTabBar } from "@/components/mobile-nav/mobile-tab-bar";
import { MobileTopBar } from "@/components/mobile-nav/mobile-top-bar";
import { QuickSearch } from "@/components/quick-search";
import { ClientOnly } from "@/components/shared/client-only";
import { WhatsAppStatusBanner } from "@/components/whatsapp-status-banner";

// Bord à bord : dans l'app iOS, la page passe sous la barre d'état et le trait d'accueil, et les barres du haut et
// du bas se décalent des zones sûres (env(safe-area-inset-*)). Sans effet sur ordinateur.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * Layout de l'application de gestion. Ordinateur : barre latérale. Téléphone (app iOS comprise) : barre de
 * navigation en haut et barre d'onglets en bas, comme une app iPhone. Les pages publiques (/m/...) n'en héritent pas.
 */
export default function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <SidebarProvider id={"sidebar"}>
      <AppSidebar />
      <main className="min-w-0 flex-1 bg-canvas pr-[env(safe-area-inset-right)] max-md:pl-[env(safe-area-inset-left)]">
        <SidebarTrigger className="fixed top-0 left-0 z-50 size-7 max-md:hidden" />
        <MobileTopBar />
        <WhatsAppStatusBanner />
        {/* Les pages dépendent de la session, inconnue du serveur : rendues seulement dans le navigateur, sinon
            l'hydratation échoue (ex. onglets des paramètres selon le rôle, pages masquées hors connexion) */}
        <ClientOnly>{children}</ClientOnly>
        <MobileTabBar />
        <QuickSearch />
      </main>
    </SidebarProvider>
  );
}
