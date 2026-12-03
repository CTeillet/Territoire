"use client";
import { Building, ChevronDown, ChevronRight, Search } from "lucide-react";
import {
  dashboardItems,
  otherItems,
  territoryItems,
} from "@/components/navigation-items";
import {
  openQuickSearch,
  useQuickSearchShortcut,
} from "@/components/quick-search";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import NavUser from "@/components/nav-user";
import { useIsClient } from "@/hooks/use-is-client";
import { useSelector } from "react-redux";
import { RootState } from "@/store/store";
import React, { useState } from "react";
import { canSendAccess } from "@/lib/person-access-api";
import { usePendingRequestCount } from "@/hooks/use-pending-request-count";
import { toneMark } from "@/components/shared/tones";
import { cn } from "@/lib/utils";

export function AppSidebar() {
  const pathname = usePathname();
  const user = useSelector((state: RootState) => state.auth.user);
  const [territoryExpanded, setTerritoryExpanded] = useState(true);
  // La session n'est connue que du navigateur (cookies) : rien qui en dépende au rendu serveur ni à l'hydratation
  const isClient = useIsClient();
  const canSeeRequests = isClient && canSendAccess(user?.role);
  // Sur téléphone, le menu recouvre la page : il se referme une fois la page choisie. La barre d'onglets y
  // affiche déjà le nombre de demandes : il n'est demandé qu'une fois.
  const { setOpenMobile, isMobile } = useSidebar();
  const pendingRequests = usePendingRequestCount(
    canSeeRequests && !isMobile,
    pathname
  );
  const shortcut = useQuickSearchShortcut();

  // Check if any territory page is active
  const isTerritoryActive = pathname.startsWith("/territoires");

  // Helper function to check if a menu item is active
  const isItemActive = (itemUrl: string) => {
    // For root path, exact match; for others, check if it's the most specific match
    const allItems = [...dashboardItems, ...territoryItems, ...otherItems];
    return itemUrl === "/"
      ? pathname === "/"
      : pathname.startsWith(itemUrl) &&
          // Make sure no other more specific item matches this path
          !allItems.some(
            (otherItem) =>
              otherItem.url !== itemUrl &&
              pathname.startsWith(otherItem.url) &&
              otherItem.url.startsWith(itemUrl)
          );
  };

  // Render a menu item
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderMenuItem = (item: { title: string; url: string; icon: any }) => (
    <SidebarMenuItem key={item.title} className="mb-4">
      <SidebarMenuButton asChild>
        <Link
          href={item.url}
          onClick={() => setOpenMobile(false)}
          className={`flex items-center space-x-3 p-3 rounded-lg transition-colors duration-200
                        ${isItemActive(item.url) ? "bg-sidebar-active text-primary font-bold shadow-sm" : "hover:bg-sidebar-accent"}`}
        >
          <item.icon className="h-5 w-5" />
          <span className="text-base">{item.title}</span>
          {item.url === "/demandes" && pendingRequests > 0 && (
            <span
              className={cn(
                "ml-auto rounded-full px-2 text-xs font-semibold text-white",
                toneMark.info
              )}
              aria-label={`${pendingRequests} en attente`}
            >
              {pendingRequests}
            </span>
          )}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );

  return (
    // iPhone à l'horizontale dans Safari : le menu ne passe pas sous l'encoche (page bord à bord)
    <Sidebar className="bg-sidebar pl-[env(safe-area-inset-left)]">
      {/* Utilisation de flex pour positionner NavUser en bas */}
      <SidebarContent className="bg-sidebar flex flex-col h-full justify-between">
        <SidebarGroup className="mt-8">
          <SidebarGroupLabel className="flex justify-center mb-6">
            <Image
              src="/images/logo-complet.svg"
              alt="Logo de l'application"
              width={100}
              height={100}
              className="w-28 h-auto block mx-auto dark:hidden"
            />
            {/* Mode sombre : même logo, lettres claires (le bleu nuit ne se lit pas sur fond sombre) */}
            <Image
              src="/images/logo-complet-sombre.svg"
              alt="Logo de l'application"
              width={100}
              height={100}
              className="w-28 h-auto hidden mx-auto dark:block"
            />
          </SidebarGroupLabel>
          <SidebarGroupContent className="mt-12">
            <SidebarMenu>
              {isClient && user && (
                <SidebarMenuItem className="mb-4">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMobile(false);
                      openQuickSearch();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg border border-sidebar-border bg-sidebar-accent p-3 text-left text-foreground transition-colors duration-200 hover:bg-muted"
                  >
                    <Search aria-hidden="true" className="h-5 w-5" />
                    <span className="text-base">Rechercher</span>
                    <kbd className="ml-auto rounded border border-sidebar-border bg-background px-1.5 font-sans text-xs text-muted-foreground">
                      {shortcut}
                    </kbd>
                  </button>
                </SidebarMenuItem>
              )}

              {/* Dashboard item */}
              {dashboardItems.map(renderMenuItem)}

              {/* Territoire collapsible group */}
              <SidebarMenuItem className="mb-4">
                <button
                  onClick={() => setTerritoryExpanded(!territoryExpanded)}
                  className={`flex items-center justify-between w-full p-3 rounded-lg transition-colors duration-200
                                        ${isTerritoryActive ? "bg-sidebar-active text-primary font-bold shadow-sm" : "hover:bg-sidebar-accent"}`}
                >
                  <div className="flex items-center space-x-3">
                    <Building className="h-5 w-5" />
                    <span className="text-base">Territoire</span>
                  </div>
                  {territoryExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
              </SidebarMenuItem>

              {/* Territory sub-items */}
              {territoryExpanded && (
                <div className="ml-6 border-l-2 border-sidebar-border pl-2">
                  {territoryItems.map(renderMenuItem)}
                </div>
              )}

              {/* Other items */}
              {otherItems
                .filter((item) => item.url !== "/demandes" || canSeeRequests)
                .map(renderMenuItem)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Afficher le footer uniquement si l'utilisateur est connecté */}
        {isClient && user && (
          <SidebarFooter className="p-3 bg-sidebar-accent border-t">
            <NavUser />
          </SidebarFooter>
        )}
      </SidebarContent>
    </Sidebar>
  );
}
