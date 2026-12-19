import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Avant Départ — Vérification terrain & arbitrage dispatch (Brévane 2.0)",
  description:
    "Vérification pré-départ français-d'abord pour Brévane Froid & Cuisine : revue stricte avant revisite, contrôle humain dispatch, zéro contact réel.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
