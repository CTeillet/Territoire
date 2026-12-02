"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { QuickSearchButton } from "@/components/quick-search";
import { useAuth } from "@/hooks/use-auth";
import { useBackNavigation } from "@/hooks/use-back-navigation";
import { useIsClient } from "@/hooks/use-is-client";
import { defaultTitleOf, parentOf } from "@/lib/app-routes";
import { usePageTitle } from "@/lib/page-titles";
import { cn } from "@/lib/utils";

/**
 * Barre de navigation du téléphone, comme sur iPhone : bouton retour à gauche (vers la page d'où l'on vient), titre
 * de la page au centre une fois son grand titre sorti de l'écran, recherche à droite. Elle passe sous la barre
 * d'état (heure, batterie) de l'app iOS. Ordinateur : rien, la barre latérale suffit.
 */
export function MobileTopBar() {
  const pathname = usePathname();
  const isClient = useIsClient();
  const { isAuthenticated } = useAuth();
  const parent = parentOf(pathname);
  const { target: back, onClick: goBack } = useBackNavigation(
    parent ? { href: parent } : null
  );
  const title = usePageTitle(pathname) ?? defaultTitleOf(pathname);
  const visible = isClient && isAuthenticated;
  const barRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [titleShown, setTitleShown] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const update = () => {
      const bar = barRef.current?.getBoundingClientRect().bottom ?? 0;
      // Grand titre de la page (en-tête commun) : son nom passe dans la barre quand il glisse dessous
      const heading = document.querySelector("main h1");
      setScrolled(window.scrollY > 0);
      setTitleShown(
        heading
          ? heading.getBoundingClientRect().bottom <= bar
          : window.scrollY > 0
      );
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [visible, pathname]);

  if (!visible) return null;

  return (
    <header
      ref={barRef}
      data-slot="top-bar"
      className={cn(
        "sticky top-0 z-40 border-b bg-canvas/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 transition-colors select-none [-webkit-touch-callout:none] md:hidden",
        scrolled ? "border-border" : "border-transparent"
      )}
    >
      <div className="grid h-11 grid-cols-[1fr_auto_1fr] items-center gap-1 px-1">
        <div className="flex min-w-0">
          {back && (
            <Link
              href={back.href}
              replace={!back.inHistory}
              onClick={goBack}
              aria-label={`Retour : ${back.title}`}
              className="flex h-11 min-w-0 items-center pr-2 text-[17px] text-primary transition-opacity active:opacity-40"
            >
              <ChevronLeft
                aria-hidden="true"
                strokeWidth={2.25}
                className="size-7 shrink-0"
              />
              <span className="truncate">{back.title}</span>
            </Link>
          )}
        </div>
        <p
          aria-hidden={!titleShown}
          className={cn(
            "max-w-[50vw] truncate text-center text-[17px] font-semibold transition-opacity duration-200",
            titleShown ? "opacity-100" : "opacity-0"
          )}
        >
          {title}
        </p>
        <div className="flex justify-end">
          <QuickSearchButton />
        </div>
      </div>
    </header>
  );
}
