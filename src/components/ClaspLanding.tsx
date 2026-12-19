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
  const workspace = (
    <Link className="landing-link" href={{ pathname: "/tableau", query: { lang: locale, view: "promesses", ...session } }}>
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
            {en ? "Arrive sooner." : "Intervenir plus tôt."}{" "}
            <span>{en ? "Keep your word." : "Tenir parole."}</span>
          </h1>
          <p className="intro-description">{en
            ? "Clasp flags conflicting repair notes so dispatchers can check before offering an earlier visit."
            : "Clasp signale les contradictions entre les notes de terrain et les bons d’intervention. Le planning vérifie avant de proposer un rendez-vous plus tôt."}</p>
          <Link className="demo-link pressable" href={{ pathname: "/", query: { ...home.query, lyon: "0006" } }}>
            {en ? "Review Lyon case 0006" : "Vérifier le dossier Lyon 0006"}<span aria-hidden="true">→</span>
          </Link>
          <Link className="landing-link" href={{ pathname: "/tableau", query: { case: "0094", view: "tableau", lang: locale, ...session } }}>
            {en ? "Sushi Kumo · Can Tuesday replace Saturday?" : "Sushi Kumo · Avancer la visite de samedi à mardi ?"}
          </Link>
        </div>

        <figure className="landing-example">
          <figcaption>
            <span>{en ? "Illustrated example" : "Exemple illustré"}</span>
            <span>Lyon · 0006</span>
          </figcaption>
          <ol>
            <li>
              <h2>{en ? "Technician’s note" : "Note du technicien"}</h2>
              <blockquote>{en ? "“The display case still isn’t cooling.”" : "« La vitrine ne refroidit toujours pas. »"}</blockquote>
            </li>
            <li>
              <h2>{en ? "AI reads the source slip" : "L’IA lit le bon source"}</h2>
              <p><code>LY26-5516</code> · {en ? "Resolved" : "Résolu"}</p>
              <blockquote lang="fr">« Changé (FLUID-UNI-149). RAS. »</blockquote>
              <strong>{en ? "Conflict detected · Local note check" : "Contradiction détectée · Contrôle local de la note"}</strong>
            </li>
            <li>
              <h2>{en ? "Dispatcher decides" : "Le planning décide"}</h2>
              <p>{en ? "Keep the 4 Dec visit and check with the technician." : "Maintenir la visite du 4 déc. et vérifier avec le technicien."}</p>
            </li>
          </ol>
        </figure>
        <ClaspLock />
        <footer>{workspace}</footer>
      </main>
    </div>
  );
}
