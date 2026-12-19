import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Brévane Continuité — Arbitrage pré-départ & créneau client",
  description:
    "Espace de travail français pour vérifier les revisites Brévane avant départ, confirmer la pièce en camion et proposer un créneau anticipé sans jamais perdre le rendez-vous initial.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body className="min-h-screen bg-[var(--paper)] font-[family-name:var(--font-sans)] text-[var(--ink)] antialiased">
        {children}
      </body>
    </html>
  );
}
