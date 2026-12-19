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
  const lyonHref = { pathname: "/", query: { ...home.query, lyon: "0006" } };
  const parisHref = { pathname: "/tableau", query: { case: "0094", view: "tableau", lang: locale, ...session } };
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
          <LyonReader locale={locale} layout="route" />
          <aside className="landing-next" aria-labelledby="landing-next-title">
            <h2 id="landing-next-title">{en ? "Next · A separate Paris case" : "Étape suivante · Un autre dossier, à Paris"}</h2>
            <p>{en
              ? "Once the technician, the part and the access are checked, dispatch can offer an earlier slot. Saturday stays booked until the customer accepts. This Lyon review does not free any Paris capacity."
              : "Une fois le technicien, la pièce et l’accès vérifiés, le planning peut proposer un créneau plus tôt. Le samedi reste réservé jusqu’à l’accord du client. Cette revue lyonnaise ne libère aucun créneau à Paris."}</p>
            <Link className="landing-link" href={parisHref}>
              {en ? "See what a verified slot can do" : "Voir ce que permet un créneau vérifié"} →
            </Link>
          </aside>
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
              {en ? "Which revisits are still needed?" : "Quels retours sur site restent nécessaires ?"}{" "}
              <span>{en ? "Keep your word." : "Tenez parole."}</span>
            </h1>
            <p className="intro-description">{en
              ? "Clasp helps dispatchers decide which revisits are still needed. It reads the archived repair slip, quotes what it found, and a person makes the call. Nothing moves on the schedule by itself."
              : "Clasp aide le planning à décider quels retours sur site restent nécessaires. Il lit le bon de réparation archivé, cite ce qu’il y trouve, et une personne décide. Rien ne bouge seul sur le planning."}</p>
            <Link className="demo-link pressable" href={lyonHref}>
              {en ? "Read an archived repair slip" : "Lire un bon de réparation archivé"}
              <Arrow />
            </Link>
            <p className="intro-sandbox">
              {en ? "Sandbox: Brévane, a fictional company · " : "Bac à sable : Brévane, entreprise fictive · "}
              {workspace}
            </p>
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
            <h2 id="sandbox-title">{en ? "Brévane Sandbox · fictional company" : "Bac à sable Brévane · entreprise fictive"}</h2>
            <p>{en ? "Try two cases in a demo account. No customers are contacted and the real schedule stays untouched."
              : "Testez deux dossiers dans un compte de démo. Aucun client contacté, aucun changement sur le planning réel."}</p>
          </div>
          <div className="landing-cases">
            <Link href={lyonHref}>
              <Dispatcher pose="review" />
              <div>
                <h3>{en ? "Lyon · AI evidence review" : "Lyon · Lecture du bon par l’IA"}</h3>
                <p>{en ? "Review the original slip. New notes are checked locally." : "Vérifiez le bon d’origine. Les nouvelles notes sont contrôlées localement."}</p>
              </div>
              <Arrow />
            </Link>
            <Link href={parisHref}>
              <Dispatcher pose="offered" />
              <div>
                <h3>{en ? "Paris · Sushi Kumo · What a verified slot can do" : "Paris · Sushi Kumo · Ce que permet un créneau vérifié"}</h3>
                <p>{en ? "A separate case: after technician, part and access checks, offer Tuesday; Saturday stays booked until the customer accepts." : "Un dossier distinct : après vérification du technicien, de la pièce et de l’accès, proposez mardi ; le samedi reste réservé jusqu’à l’accord du client."}</p>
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
