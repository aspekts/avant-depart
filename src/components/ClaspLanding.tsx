"use client";

import Link from "next/link";
import { ClaspHeader, ClaspLock, useDemoNavigation, type Locale } from "./ui/ClaspBrand";

export function ClaspLanding({ initialLocale, resume }: { initialLocale?: Locale; resume?: string }) {
  const { locale, switchLanguage, position } = useDemoNavigation(initialLocale);
  const last = position?.s ?? resume;
  const en = locale === "en";
  const session = last ? { s: last } : {};
  const steps = en ? [
    "A customer is waiting for a part",
    "Clasp finds an earlier slot and a part already in stock",
    "The right person confirms each fact before anyone makes a promise",
  ] : [
    "Un client attend une pièce",
    "Clasp repère un créneau et une pièce déjà disponibles",
    "Chaque fait est confirmé par la bonne personne avant toute promesse",
  ];

  return (
    <div className="landing">
      <ClaspHeader locale={locale} onChange={switchLanguage} />
      <main>
        <section className="frame introduction" aria-labelledby="clasp-title">
          <div className="intro-copy">
            <h1 id="clasp-title">
              {en ? "Arrive sooner." : "Intervenir plus tôt."}{" "}
              <span>{en ? "Keep your word." : "Tenir parole."}</span>
            </h1>
            <ol className="intro-description grid gap-3" role="list">
              {steps.map((step, i) => (
                <li key={i} className="flex items-baseline gap-3">
                  <span aria-hidden="true" className="font-[family-name:var(--font-mono)] text-sm text-[var(--workshop)]">
                    0{i + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <article className="mt-6 flex flex-col gap-4 bg-[var(--workshop-wash)] p-5 xl:flex-row xl:items-center">
              <div>
                <h2 className="text-sm font-semibold text-[var(--workshop)]">
                  {en ? "Case from the demo dataset" : "Cas du jeu de données"}
                </h2>
                <p className="mt-1 text-base leading-snug text-balance">
                  <strong>Sushi Kumo</strong>{en
                    ? " reported a dishwasher breakdown on 26 Nov. The appointment is on Saturday."
                    : ", lave-vaisselle à l’arrêt, panne signalée le 26 nov., rendez-vous samedi"}
                </p>
              </div>
              <Link className="case-link pressable inline-flex min-h-12 shrink-0 items-center justify-center gap-4 rounded-[var(--radius-control)] bg-[var(--workshop)] px-5 font-semibold text-[var(--ink-on-workshop)] hover:bg-[var(--workshop-hover)]"
                href={{ pathname: "/tableau", query: { case: "0094", view: "tableau", lang: locale, ...session } }}>
                {en ? "View case" : "Voir le cas"}<span aria-hidden="true">→</span>
              </Link>
            </article>
            <Link className="demo-link pressable" style={{
              background: "transparent", color: "var(--workshop)", padding: 0, marginTop: 10,
              minHeight: 44, fontSize: 16, textDecoration: "underline", textUnderlineOffset: 4,
            }} href={{ pathname: "/tableau", query: { lang: locale, view: "promesses", ...session } }}>
              {last ? (en ? "Resume demo workspace" : "Reprendre la démo")
                : (en ? "Open demo workspace" : "Ouvrir l’espace de démo")}
            </Link>
          </div>
          <ClaspLock />
        </section>
      </main>
    </div>
  );
}
