"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { tabItems } from "@/components/navigation-items";
import { useAuth } from "@/hooks/use-auth";
import { useIsClient } from "@/hooks/use-is-client";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePendingRequestCount } from "@/hooks/use-pending-request-count";
import { tabOf } from "@/lib/app-routes";
import { canSendAccess } from "@/lib/person-access-api";
import { toneMark } from "@/components/shared/tones";
import { cn } from "@/lib/utils";

/**
 * Barre d'onglets du téléphone, comme sur iPhone : posée en bas de l'écran au-dessus du contenu, toujours visible,
 * elle remplace le menu latéral. Toucher l'onglet de la page affichée remonte en haut de la page ; depuis une fiche,
 * il ramène à la liste de l'onglet.
 */
export function MobileTabBar() {
  const pathname = usePathname();
  const isClient = useIsClient();
  const isMobile = useIsMobile();
  const { isAuthenticated, user } = useAuth();
  const canSeeRequests = isClient && canSendAccess(user?.role);
  // Pastille des demandes en attente : demandée seulement quand la barre est affichée
  const pendingRequests = usePendingRequestCount(
    canSeeRequests && isMobile,
    pathname
  );

  if (!isClient || !isAuthenticated) return null;
  const activeTab = tabOf(pathname);
  const tabs = tabItems.filter(
    (item) => item.url !== "/demandes" || canSeeRequests
  );

  return (
    <>
      {/* Réserve la place de la barre sous le contenu : la fin de la page reste visible */}
      <div aria-hidden="true" className="h-(--bottom-chrome) md:hidden" />
      <nav
        aria-label="Rubriques"
        data-slot="tab-bar"
        className="fixed inset-x-3 bottom-(--tab-bar-bottom) z-40 flex h-(--tab-bar-height) gap-1 rounded-full border border-white/70 bg-background/75 dark:border-white/10 p-1 shadow-lg shadow-black/10 backdrop-blur-xl backdrop-saturate-150 select-none [-webkit-touch-callout:none] md:hidden"
      >
        {tabs.map((item) => {
          const selected = activeTab === item.url;
          return (
            <Link
              key={item.url}
              href={item.url}
              aria-current={selected ? "page" : undefined}
              onClick={(event) => {
                if (pathname !== item.url) return;
                // Déjà sur la page de l'onglet : retour en haut, comme sur iPhone
                event.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={cn(
                "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] leading-tight transition-[background-color,opacity] active:opacity-50",
                selected
                  ? "bg-foreground/[0.07] font-semibold text-foreground"
                  : "font-medium text-muted-foreground"
              )}
            >
              <item.icon
                aria-hidden="true"
                strokeWidth={selected ? 2.4 : 1.8}
                className="size-6 shrink-0"
              />
              <span className="max-w-full truncate px-1">{item.title}</span>
              {item.url === "/demandes" && pendingRequests > 0 && (
                // Pastille rouge à chiffre blanc des onglets iPhone
                <span
                  aria-label={`${pendingRequests} en attente`}
                  className={cn(
                    "absolute top-0.5 left-1/2 ml-1 min-w-[18px] rounded-full px-1 text-center text-[11px] leading-[18px] font-semibold text-white",
                    toneMark.danger
                  )}
                >
                  {pendingRequests}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
