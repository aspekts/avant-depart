"use client";

import Image from "next/image";
import Link from "next/link";
import { LanguagePicker, useDemoNavigation, Wordmark, type Locale } from "./ui/ClaspBrand";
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
      actor: en ? "Field" : "Terrain",
      text: en ? "Émilie checks the previous repair and the part in her van."
        : "Émilie vérifie la réparation précédente et la pièce dans son véhicule.",
    },
    {
      pose: "route",
      actor: en ? "Planning" : "Planification",
      text: en ? "The planner checks travel and site access before releasing Tuesday."
        : "Le planning valide le trajet et l’accès avant de libérer mardi.",
    },
    {
      pose: "offered",
      actor: en ? "Customer" : "Client",
      text: en ? "Sushi Kumo decides whether to replace Saturday with Tuesday."
        : "Sushi Kumo décide de remplacer ou non samedi par mardi.",
    },
  ] as const;

  return (
    <div className="landing">
      <header className="app-bar">
        <div className="frame">
          <Wordmark locale={locale} />
          <LanguagePicker locale={locale} onChange={switchLanguage} />
        </div>
      </header>
      <main>
        <section className="frame introduction" aria-labelledby="clasp-title">
          <div className="intro-copy">
            <p className="eyebrow">{en ? "Appointment scheduling" : "Planification des interventions"}</p>
            <h1 id="clasp-title">
              {en ? "Arrive sooner." : "Intervenir plus tôt."}
              <span>{en ? "Keep your word." : "Tenir parole."}</span>
            </h1>
            <p className="intro-description">
              {en ? "Clasp helps your team check that an earlier visit is possible. The original appointment stays booked until the customer agrees."
                : "Avec Clasp, vos équipes vérifient qu’une intervention peut être avancée. Le rendez-vous initial reste réservé jusqu’à l’accord du client."}
            </p>
            <Link className="demo-link pressable" href={{
              pathname: "/tableau", query: { lang: locale, ...last },
            }}>
              {last ? (en ? "Resume demo" : "Reprendre la démo")
                : (en ? "Try the Brévane demo" : "Essayer la démo Brévane")}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
          <Image src="/clasp/clasp-hero.png" className="clasp-hero" alt="" unoptimized priority
            width={2048} height={2048} />
        </section>
        <section className="scenario" aria-labelledby="scenario-title">
          <div className="frame">
            <h2 id="scenario-title">
              {en ? "Can Brévane visit Sushi Kumo on Tuesday instead of Saturday?"
                : "Brévane peut-elle intervenir chez Sushi Kumo mardi au lieu de samedi ?"}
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
