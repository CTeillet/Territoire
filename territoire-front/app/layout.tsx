import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import React from "react";
import { ReduxProvider } from "@/store/provider";
import ServiceWorker from "@/components/service-worker";
import { Toaster } from "@/components/ui/sonner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Ajout du manifest.json dans les metadata pour la PWA
// Le referrer surcharge l'en-tête « Referrer-Policy: same-origin » posé par le nginx du VPS : sans Referer,
// les serveurs de tuiles OpenStreetMap renvoient leur tuile « Access blocked » sur toutes les cartes.
export const metadata: Metadata = {
  title: "TMS",
  description: "Outils de gestion des territoires",
  icons: ["/images/logo.svg"],
  manifest: "/manifest.json", // Ajout du fichier manifest
  referrer: "strict-origin-when-cross-origin",
};

// Mode sombre selon le réglage du système (cf. globals.css) : annoncé avant le CSS, le navigateur peint déjà un fond
// sombre au chargement, sans éclair blanc.
export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <ReduxProvider>
          {children}
          {/* Au-dessus de la barre d'onglets du téléphone et du trait d'accueil de l'iPhone */}
          <Toaster
            position="bottom-center"
            offset={{ bottom: "calc(var(--bottom-chrome) + 1.5rem)" }}
            mobileOffset={{ bottom: "calc(var(--bottom-chrome) + 1rem)" }}
          />
          <ServiceWorker />
        </ReduxProvider>
      </body>
    </html>
  );
}
