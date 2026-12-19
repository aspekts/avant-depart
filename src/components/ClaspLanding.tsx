"use client";

import Link from "next/link";
import { ClaspHeader, ClaspLock, useDemoNavigation, type Locale } from "./ui/ClaspBrand";
import { Dispatcher } from "./ui/DecisionPanel";

export function ClaspLanding({ initialLocale, resume }: { initialLocale?: Locale; resume?: string }) {
  const { locale, switchLanguage, position, search } = useDemoNavigation(initialLocale);
  const last = position ?? (resume ? {
    s: resume,
    view: search.get("view") || "tableau",
    case: search.get("resumeCase") || undefined,
  } : undefined);
  const en = locale === "en";
  const steps = [
    {
      pose: "inventory",
      actor: en ? "Check resources" : "Vérifier les ressources",
      text: en ? "Confirm that the stock on record is actually available."
        : "Vérifiez que le stock annoncé est bien disponible.",
    },
    {
      pose: "route",
      actor: en ? "Check the schedule" : "Valider le créneau",
      text: en ? "Check capacity, travel time and access before offering a new date."
        : "Confirmez les disponibilités, le trajet et l’accès avant de proposer une date.",
    },
    {
      pose: "offered",
      actor: en ? "Get approval" : "Obtenir l’accord",
      text: en ? "Keep the original date until the customer accepts the new one."
        : "Gardez la date initiale jusqu’à ce que le client accepte la nouvelle.",
    },
  ] as const;

  return (
    <div className="landing">
      <ClaspHeader locale={locale} onChange={switchLanguage} />
      <main>
        <section className="frame introduction" aria-labelledby="clasp-title">
          <div className="intro-copy">
            <h1 id="clasp-title">
              {en ? "Offer an earlier date." : "Avancer la date."}
              <span>{en ? "Keep your word." : "Tenir parole."}</span>
            </h1>
            <p className="intro-description">
              {en ? "Clasp helps your team check stock, schedules and job notes before promising a customer an earlier date."
                : "Avec Clasp, votre équipe vérifie les stocks, les plannings et les notes de terrain avant de promettre une date plus proche à un client."}
            </p>
            <Link className="demo-link pressable" href={{
              pathname: "/tableau", query: { lang: locale, view: "promesses", ...last },
            }}>
              {last ? (en ? "Resume demo workspace" : "Reprendre la démo")
                : (en ? "Open demo workspace" : "Ouvrir l’espace de démo")}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
          <ClaspLock />
        </section>
        <section className="scenario" aria-labelledby="scenario-title">
          <div className="frame">
            <h2 id="scenario-title">
              {en ? "Before you change a commitment" : "Avant de modifier un engagement"}
            </h2>
            <ol>
              {steps.map(({ pose, actor, text }) => (
                <li key={pose}>
                  <Dispatcher pose={pose} />
                  <div><h3>{actor}</h3><p>{text}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
    </div>
  );
}
