"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type {
  ContinuiteAction,
  ContinuiteState,
  OfferEligibility,
} from "@/lib/continuite-engine";
import type { ContinuiteEventRecord } from "@/lib/continuite-store";
import { CustomerAppointmentCard } from "./CustomerAppointmentCard";
import { decisionFor } from "@/lib/decision-view";
import { ClaspHeader, useDemoNavigation, type Locale } from "./ui/ClaspBrand";
import { DecisionPanel } from "./ui/DecisionPanel";
import { ProofRail } from "./ProofRail";
import { ScreenDPromesses } from "./ScreenDPromesses";
import { TerrainTaskView } from "./TerrainTaskView";
import { ActionButton, StatusCallout } from "./ui/Primitives";

type WorkspaceView = "tableau" | "terrain" | "client" | "promesses";

const viewIcons: Record<WorkspaceView, string> = {
  promesses: "M3 6h2m4 0h12M3 12h2m4 0h12M3 18h2m4 0h12",
  tableau: "M3 5h18v15H3zM3 10h18M8 3v4m8-4v4M8 15h3",
  terrain: "M19 10c0 5.4-7 11-7 11S5 15.4 5 10a7 7 0 1 1 14 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  client: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0",
};

interface ContinuiteApiResponse {
  storageMode: "neon_postgres" | "memory_sandbox";
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  events: ContinuiteEventRecord[];
}

function cleanJournalNote(raw: string): string {
  return raw.replace(/^\[[a-z0-9_]+\]\s*/i, "");
}

function makeClientSessionId(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export default function ContinuiteWorkspace({ initialLocale }: { initialLocale?: Locale }) {
  const { locale, switchLanguage, setPosition, home, search } = useDemoNavigation(initialLocale);
  const selected = search.get("view");
  const currentCase = search.get("case") || "sushi-kumo";
  // The second Paris record is export evidence only, even if the link requests a booking view.
  const exportPlan = currentCase === "0047" || currentCase === "PLAN-2026-0047"
    ? "PLAN-2026-0047" : undefined;
  const view: WorkspaceView = exportPlan ? "promesses"
    : selected === "terrain" || selected === "client" || selected === "promesses" ? selected : "tableau";
  const [sessionId, setSessionId] = useState<string>("");
  const [data, setData] = useState<ContinuiteApiResponse | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{
    tone: "verified" | "refusal" | "caution";
    title: string;
    text: string;
  } | null>(null);
  const [actionError, setActionError] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const pollFailuresRef = useRef<number>(0);
  const latestVersionRef = useRef<number>(0);

  useEffect(() => {
    const url = new URL(window.location.href);
    const existing = url.searchParams.get("s");
    if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) {
      setSessionId(existing);
      return;
    }
    setSessionId(makeClientSessionId());
  }, []);

  // On a direct visit, Next installs its history adapter after child mount effects.
  // Wait for the session render so replaceState keeps the router's Back/Forward metadata.
  useEffect(() => {
    if (!sessionId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("s") === sessionId) return;
    url.searchParams.set("s", sessionId);
    window.history.replaceState(null, "", url);
  }, [sessionId]);

  useEffect(() => {
    if (sessionId) setPosition({ s: sessionId, view, case: currentCase });
  }, [sessionId, view, currentCase, setPosition]);

  const loadSession = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/continuite?sessionId=${encodeURIComponent(sid)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        pollFailuresRef.current += 1;
        setPollError((prev) => prev ?? "Synchronisation temporairement indisponible.");
        return;
      }
      const json = (await res.json()) as ContinuiteApiResponse;
      pollFailuresRef.current = 0;
      if (json.state.version < latestVersionRef.current) {
        return;
      }
      latestVersionRef.current = json.state.version;
      setData(json);
      setPollError(null);
    } catch {
      pollFailuresRef.current += 1;
      setPollError((prev) => prev ?? "Réseau indisponible.");
    }
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    void loadSession(sessionId);
  }, [sessionId, loadSession]);

  useEffect(() => {
    if (!sessionId || data?.storageMode !== "neon_postgres") return;
    let cancelled = false;
    let timerId: number;
    const schedule = () => {
      const delay = pollFailuresRef.current > 0 ? 5000 : 1500;
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        await loadSession(sessionId);
        if (!cancelled) schedule();
      }, delay);
    };
    schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [sessionId, data?.storageMode, loadSession]);

  const dispatchAction = async (action: ContinuiteAction, note?: string) => {
    if (!sessionId || !data || busy) return;
    setBusy(true);
    setBanner(null);
    setActionError(false);
    try {
      const res = await fetch("/api/continuite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          action,
          expectedVersion: data.state.version,
          note,
        }),
      });
      let json: {
        ok?: boolean;
        reasonFr?: string;
        state?: ContinuiteState;
      } | null = null;
      try {
        json = (await res.json()) as {
          ok?: boolean;
          reasonFr?: string;
          state?: ContinuiteState;
        };
      } catch {
        setActionError(true);
        return;
      }

      if (!res.ok || !json?.ok) {
        setBanner({
          tone: "refusal",
          title: locale === "en" ? "Action refused" : "Action refusée",
          text: view === "client" || locale === "en"
            ? locale === "en" ? "The appointment could not be changed. Check its current status." : "Le rendez-vous n’a pas pu être modifié. Vérifiez son état actuel."
            : json?.reasonFr || "Action refusée.",
        });
      }
      await loadSession(sessionId);
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setBanner(null);
    setActionError(false);
    try {
      const res = await fetch("/api/continuite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          reset: true,
          expectedVersion: data?.state.version,
        }),
      });
      if (!res.ok) {
        setActionError(true);
        return;
      }
      const json = (await res.json()) as ContinuiteApiResponse;
      latestVersionRef.current = json.state.version;
      setData(json);
      setPollError(null);
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setBanner({tone: "caution", title: locale === "en" ? "Copy failed" : "Copie impossible",
        text: locale === "en" ? "Copy the address in your browser." : "Copiez l’adresse dans votre navigateur."});
    }
  };

  const combinedNetworkError = actionError || !!pollError;

  const en = locale === "en";
  const decision = data && decisionFor(data.state, locale);
  const tabs = [
    ["promesses", en ? "Cases" : "Dossiers"],
    ["tableau", en ? "Board" : "Tableau"],
    ["terrain", en ? "Field" : "Terrain"],
    ["client", en ? "Customer" : "Client"],
  ] as const;
  const main = useRef<HTMLElement>(null);
  function navigate(next: WorkspaceView) {
    if (view === next) return;
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    url.searchParams.set("case", exportPlan ? "0094" : currentCase);
    window.history.pushState(null, "", url);
  }
  useEffect(() => {
    setBanner(null);
    window.scrollTo(0, 0);
    const frame = requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [view]);
  const blocked = busy || !!combinedNetworkError;
  return (
    <div className="workspace">
      <ClaspHeader locale={locale} onChange={switchLanguage} home={home}>
        <nav aria-label={en ? "Views" : "Vues"}>
          {tabs.map(([id, title]) => (
            <button key={id} aria-current={view === id ? "page" : undefined}
              onClick={() => navigate(id)}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d={viewIcons[id]} />
              </svg>
              {title}
            </button>
          ))}
        </nav>
      </ClaspHeader>
      <main ref={main} tabIndex={-1} className="frame" aria-label={tabs.find(([id]) => id === view)?.[1]}>
        {view === "promesses" ? (
          <Link href={home} className="view-back" prefetch={false}>
            <span aria-hidden="true">←</span>{en ? "Back to home" : "Retour à l’accueil"}
          </Link>
        ) : (
          <button type="button" className="view-back"
            onClick={() => navigate(view === "tableau" ? "promesses" : "tableau")}>
            <span aria-hidden="true">←</span>
            {view === "tableau" ? (en ? "Back to cases" : "Retour aux dossiers")
              : (en ? "Back to board" : "Retour au tableau")}
          </button>
        )}
        {view !== "promesses" && (
          <header className="case-heading">
            <h1>{view === "terrain" ? (en ? "Technician checks" : "Contrôles terrain")
              : view === "client" ? (en ? "Customer view" : "Vue client")
              : (en ? "Dispatch board" : "Tableau de planification")}</h1>
            <p>{view === "terrain"
              ? (en ? "Repair and van stock · Émilie Breton" : "Technicienne · Émilie Breton · Réparation et stock à bord")
              : <>Sushi Kumo Nanterre · {en ? "Dishwasher down" : "Lave-vaisselle à l’arrêt"} · P1 Premium</>}</p>
            {view === "tableau" && <time dateTime="2026-12-01T09:30">{en ? "1 Dec 09:30" : "1er déc. 09h30"}</time>}
          </header>
        )}
        {view !== "promesses" && combinedNetworkError && (
          <div className="network-error" role="alert">
            <p>{en ? "Status uncertain. Refresh before continuing." : "Statut incertain. Actualisez avant de continuer."}</p>
            <ActionButton disabled={busy} onClick={async () => {
              setBusy(true);
              await loadSession(sessionId);
              setActionError(false);
              setBusy(false);
            }}>{en ? "Refresh" : "Actualiser"}</ActionButton>
          </div>
        )}
        {banner && view !== "promesses" && (
          <StatusCallout tone={banner.tone} title={banner.title} role="alert">{banner.text}</StatusCallout>
        )}
        {view === "promesses" ? (
          <div className="pt-1">
            <ScreenDPromesses exportPlan={exportPlan} onOpenSushiKumo={() => navigate("tableau")} locale={locale}
              decision={combinedNetworkError ? null : decision} offline={combinedNetworkError} />
          </div>
        ) : !data || !decision ? (
          !combinedNetworkError && (
            <div role="status" className="loading-skeleton">
              <span className="sr-only">{en ? "Loading…" : "Chargement…"}</span>
              <span aria-hidden="true" className="skeleton-block skeleton-block--title" />
              <span aria-hidden="true" className="skeleton-block" />
              <span aria-hidden="true" className="skeleton-block skeleton-block--short" />
              <span aria-hidden="true" className="skeleton-block skeleton-block--panel" />
            </div>
          )
        ) : view === "terrain" ? (
          <TerrainTaskView evidence={data.evidence} state={data.state} locale={locale}
            busy={blocked} onAction={dispatchAction} onBoard={() => navigate("tableau")} />
        ) : view === "client" ? (
          <div className="customer-view">
            <CustomerAppointmentCard evidence={data.evidence} state={data.state}
              eligibility={data.eligibility} locale={locale} busy={blocked}
              networkError={combinedNetworkError} onAcceptTuesday={() => void dispatchAction("accept_tuesday_offer")} />
            <ActionButton tone="quiet" onClick={() => navigate("tableau")}>
              ← {en ? "Back to board" : "Retour au tableau"}
            </ActionButton>
          </div>
        ) : (
          <div className="board">
            <ProofRail state={data.state} evidence={data.evidence} locale={locale} busy={blocked}
              onAction={dispatchAction}
              actionShelf={
                <DecisionPanel pose={decision.pose} question={decision.question}
                  owner={decision.next === "terrain" ? (en ? "Technician" : "Technicienne") : decision.owner}
                  technician={decision.next === "terrain" ? data.evidence.freeingReturn.techNom : undefined}
                  title={decision.pose === "confirmed" ? (en ? "Appointment confirmed" : "Rendez-vous confirmé")
                    : decision.pose === "incident" ? (en ? "Action required" : "Intervention requise")
                    : en ? "Next action" : "Prochaine action"}>
                  <ActionButton tone="primary" size="large" disabled={blocked}
                    onClick={() => {
                      const next = decision.next;
                      if (next === "terrain" || next === "client") navigate(next);
                      else void dispatchAction(next);
                    }}>
                    {busy ? (en ? "Saving…" : "Enregistrement…") : decision.label}
                  </ActionButton>
                </DecisionPanel>
              }
            />
            <details className="border-t border-[var(--hairline)] pt-3 text-xs text-[var(--ink-subtle)]">
              <summary className="cursor-pointer font-medium hover:text-[var(--ink)]">
                {en ? "Demo tools & history" : "Outils de démo & journal"} · v{data.state.version}
              </summary>
              <div className="mt-3 space-y-3 pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton tone="secondary" onClick={copyLink}>
                    {copied ? (en ? "Copied" : "Lien copié") : (en ? "Copy session link" : "Copier le lien")}
                  </ActionButton>
                  <ActionButton
                    tone="secondary"
                    disabled={blocked}
                    onClick={() => void handleReset()}
                  >
                    {en ? "Reset demo" : "Réinitialiser"}
                  </ActionButton>
                </div>
                {data.events.length > 0 ? (
                  <ul className="space-y-1">
                    {data.events.slice(0, 6).map((ev) => (
                      <li key={ev.eventId} className="tabular-nums">
                        <strong className="text-[var(--ink)]">v{ev.version}</strong> ·{" "}
                        {cleanJournalNote(ev.noteFr)}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </details>
          </div>
        )}
      </main>
      <footer className="frame demo-note">
        <p>{en ? "Brévane demo workspace · Preloaded data. No customer is contacted and no live schedule changes."
          : "Espace de démonstration Brévane · Données préchargées. Aucun client contacté, aucun planning réel modifié."}</p>
        <details>
          <summary>{en ? "What would another data source require?" : "Comment préparer une autre source de données ?"}</summary>
          <p>{en
            ? "A dispatcher would first map the new export’s visits, service slips and equipment, then check the matches before testing any scheduling rules."
            : "L’équipe de planification devrait d’abord relier les visites, les bons et les équipements du nouvel export, puis vérifier les correspondances avant de tester les règles de planning."}</p>
        </details>
      </footer>
    </div>
  );
}
