"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ClaspHeader, ClaspLock, useDemoNavigation, type Locale } from "./ui/ClaspBrand";

const LyonReader = dynamic(() => import("./LyonEvidenceCard").then(m => m.LyonEvidenceCard));

export function ClaspLanding({ initialLocale, resume }: { initialLocale?: Locale; resume?: string }) {
  const { locale, switchLanguage, position, search } = useDemoNavigation(initialLocale);
  const last = position?.s ?? resume;
  const en = locale === "en";
  const session = last ? { s: last } : {};
  const home = { pathname: "/", query: { lang: locale, resume: last } };
  const workspaceHref = { pathname: "/tableau", query: { lang: locale, view: "promesses", ...session } };
  const workspace = (
    <Link className="landing-link" href={workspaceHref}>
      {last ? (en ? "Resume demo workspace" : "Reprendre la démo")
        : (en ? "Open demo workspace" : "Ouvrir l’espace de démo")}
    </Link>
  );

  // The workspace case parameter selects scheduling screens, not a Lyon slip.
  // Mount the same read-only reader on its default case without starting a session.
  if (search.get("lyon") === "0006") {
    return (
      <div className="landing">
        <ClaspHeader locale={locale} onChange={switchLanguage} />
        <main className="frame landing-reader">
          <nav>
            <Link className="landing-link" href={home}>{en ? "← Back to Clasp" : "← Retour à Clasp"}</Link>
            {workspace}
          </nav>
          <h1>{en ? "Review a field note" : "Vérifier une note de terrain"}</h1>
          <LyonReader locale={locale} />
        </main>
      </div>
    );
  }

  return (
    <div className="landing">
      <ClaspHeader locale={locale} onChange={switchLanguage} />
      <main className="frame introduction" aria-labelledby="clasp-title">
        <div className="intro-copy">
          <h1 id="clasp-title">
            {en ? "Recover repair capacity." : "Libérez des créneaux."}{" "}
            <span>{en ? "Keep your word." : "Tenez parole."}</span>
          </h1>
          <p className="intro-description">{en
            ? "Clasp helps field service teams spot unnecessary return visits and offer earlier appointments without risking existing bookings."
            : "Avec Clasp, les équipes de maintenance repèrent les déplacements inutiles et proposent des visites plus tôt sans compromettre les rendez-vous confirmés."}</p>
          <Link className="demo-link pressable" href={workspaceHref}>
            {last ? (en ? "Resume demo workspace" : "Reprendre la démo")
              : (en ? "Explore the demo workspace" : "Explorer l’espace de démo")}<span aria-hidden="true">→</span>
          </Link>
        </div>
        <ClaspLock />
        <ol className="landing-flow" aria-label={en ? "How Clasp works" : "Comment fonctionne Clasp"}>
          <li>
            <h2>{en ? "Field update" : "Retour du terrain"}</h2>
            <p>{en ? "A technician reports the fault is back." : "Le technicien signale que la panne est revenue."}</p>
          </li>
          <li>
            <h2>{en ? "Evidence checked" : "Vérification des preuves"}</h2>
            <p>{en ? "Clasp flags a conflict with a slip marked “resolved”." : "Clasp signale un écart avec le bon marqué « résolu »."}</p>
          </li>
          <li>
            <h2>{en ? "Dispatcher decides" : "Le planning décide"}</h2>
            <p>{en ? "Keep the visit until the repair is confirmed." : "La visite reste prévue jusqu’à confirmation de la réparation."}</p>
          </li>
        </ol>
        <section className="landing-sandbox" aria-labelledby="sandbox-title">
          <h2 id="sandbox-title">Brévane Sandbox</h2>
          <p>{en ? "Explore two cases in a sample service account." : "Explorez deux dossiers dans un compte de démonstration."}</p>
          <div>
            <Link href={{ pathname: "/", query: { ...home.query, lyon: "0006" } }}>
              <span>{en ? "Lyon · AI evidence review" : "Lyon · Lecture du bon par l’IA"} <span aria-hidden="true">→</span></span>
              {en ? "Review the source slip. New notes are checked locally." : "Vérifiez le bon source. Les nouvelles notes sont contrôlées localement."}
            </Link>
            <Link href={{ pathname: "/tableau", query: { case: "0094", view: "tableau", lang: locale, ...session } }}>
              <span>{en ? "Sushi Kumo · Scheduling" : "Sushi Kumo · Planification"} <span aria-hidden="true">→</span></span>
              {en ? "Can Tuesday replace Saturday without losing the booking?" : "Peut-on avancer la visite à mardi tout en gardant le créneau du samedi ?"}
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
