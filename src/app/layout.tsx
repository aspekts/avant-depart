import type { Metadata } from "next";
import localFont from "next/font/local";
import { Instrument_Serif, JetBrains_Mono } from "next/font/google";
import { DemoNavigation } from "@/components/ui/ClaspBrand";
import "./globals.css";

const sans = localFont({ src: "./fonts/Switzer-Variable.woff2", weight: "100 900", variable: "--font-ui" });
const serif = Instrument_Serif({ weight: "400", subsets: ["latin"], variable: "--font-case" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-id" });

export const metadata: Metadata = {
  title: "Clasp · Planification des interventions",
  description: "Avancez une intervention tout en préservant le rendez-vous initial jusqu’à l’accord du client.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr-FR" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body><DemoNavigation>{children}</DemoNavigation></body>
    </html>
  );
}
