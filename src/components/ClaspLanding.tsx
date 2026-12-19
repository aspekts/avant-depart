"use client";

import { Dispatcher } from "./ui/DecisionPanel";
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
      <main className="frame landing-showcase" aria-labelledby="clasp-title">
        <section className="landing-hero">
          <div className="intro-copy">
            <h1 id="clasp-title">
              {en ? "Recover repair capacity." : "Libérez des créneaux."}{" "}
              <span>{en ? "Keep your word." : "Tenez parole."}</span>
            </h1>
            <p className="intro-description">{en
              ? "Clasp helps field service teams spot avoidable return visits. Check the repair with the technician before offering that time to another customer."
              : "Avec Clasp, repérez les retours sur site qui pourraient être évités. Vérifiez la réparation avec le technicien avant de proposer le créneau à un autre client."}</p>
            <Link className="demo-link pressable" href={workspaceHref}>
              {last ? (en ? "Resume demo workspace" : "Reprendre la démo")
                : (en ? "Explore the demo workspace" : "Explorer l’espace de démo")}
              <Arrow />
            </Link>
          </div>
          <figure className="landing-flow">
            <figcaption>{en ? "Example · Return visit" : "Exemple · Retour sur site"}</figcaption>
            <ClaspLock />
            <ol>
              <li>
                <h2>{en ? "Technician’s note" : "Note du technicien"}</h2>
                <blockquote>{en ? "“The display case stopped cooling again.”" : "« La vitrine ne refroidit plus. »"}</blockquote>
              </li>
              <li>
                <h2>{en ? "Clasp flags a conflict" : "Clasp signale un écart"}</h2>
                <p>{en ? "The repair slip says “resolved”." : "Le bon indique « panne résolue »."}</p>
              </li>
              <li>
                <h2>{en ? "Dispatcher’s decision" : "Décision du planning"}</h2>
                <p>{en ? "Keep the visit on the schedule." : "Maintenir le rendez-vous."}</p>
              </li>
            </ol>
          </figure>
        </section>

        <section className="landing-sandbox" aria-labelledby="sandbox-title">
          <div>
            <h2 id="sandbox-title">Brévane Sandbox</h2>
            <p>{en ? "Try two cases in a demo account. No customers are contacted and the real schedule stays untouched."
              : "Testez deux dossiers dans un compte de démo. Aucun client contacté, aucun changement sur le planning réel."}</p>
          </div>
          <div className="landing-cases">
            <Link href={{ pathname: "/", query: { ...home.query, lyon: "0006" } }}>
              <Dispatcher pose="review" />
              <div>
                <h3>{en ? "Lyon · AI evidence review" : "Lyon · Lecture du bon par l’IA"}</h3>
                <p>{en ? "Review the original slip. New notes are checked locally." : "Vérifiez le bon d’origine. Les nouvelles notes sont contrôlées localement."}</p>
              </div>
              <Arrow />
            </Link>
            <Link href={{ pathname: "/tableau", query: { case: "0094", view: "tableau", lang: locale, ...session } }}>
              <Dispatcher pose="offered" />
              <div>
                <h3>{en ? "Sushi Kumo · Scheduling" : "Sushi Kumo · Planification"}</h3>
                <p>{en ? "Offer Tuesday while holding Saturday until the customer accepts." : "Proposez mardi et gardez le créneau du samedi jusqu’à l’accord du client."}</p>
              </div>
              <Arrow />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

function Arrow() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M3 12h17m-7-7 7 7-7 7" />
    </svg>
  );
}
