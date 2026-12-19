import type { Metadata } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { Instrument_Serif, JetBrains_Mono } from "next/font/google";
import { DemoNavigation } from "@/components/ui/ClaspBrand";
import "./globals.css";

const sans = localFont({ src: "./fonts/Switzer-Variable.woff2", weight: "100 900", variable: "--font-ui" });
const serif = Instrument_Serif({ weight: "400", subsets: ["latin"], variable: "--font-case" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-id" });

export const metadata: Metadata = {
  title: "Clasp · Vérification des engagements",
  description: "Vérifiez les stocks, les plannings et les notes de terrain avant de proposer une nouvelle date.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Set by src/middleware.ts from ?lang; the client keeps it in sync on toggle.
  const lang = (await headers()).get("x-clasp-locale") === "en" ? "en" : "fr-FR";
  return (
    <html lang={lang} className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body><DemoNavigation>{children}</DemoNavigation></body>
    </html>
  );
}
