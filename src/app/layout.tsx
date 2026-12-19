import type { Metadata } from "next";
import localFont from "next/font/local";
import { Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const sans = localFont({ src: "./fonts/Switzer-Variable.woff2", weight: "100 900", variable: "--font-ui" });
const serif = Instrument_Serif({ weight: "400", subsets: ["latin"], variable: "--font-case" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-id" });

export const metadata: Metadata = {
  title: "Vérification des engagements · Brévane",
  description: "Vérifier les conditions d’une intervention anticipée avant de la proposer au client.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr-FR" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
