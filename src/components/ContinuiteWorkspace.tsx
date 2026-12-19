"use client";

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
import { DecisionPanel } from "./ui/DecisionPanel";
import { ProofRail } from "./ProofRail";
import { ScreenDPromesses } from "./ScreenDPromesses";
import { TerrainTaskView } from "./TerrainTaskView";
import { ActionButton, StatusCallout } from "./ui/Primitives";

type WorkspaceView = "tableau" | "terrain" | "client" | "promesses";
type Locale = "fr" | "en";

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

export default function ContinuiteWorkspace() {
  const [view, setView] = useState<WorkspaceView>("tableau");
  const [locale, setLocale] = useState<Locale>("fr");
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

  // ?lang=en wins, then localStorage, default fr-FR
  useEffect(() => {
    const urlLang = new URL(window.location.href).searchParams.get("lang");
    if (urlLang === "en" || urlLang === "fr") {
      setLocale(urlLang);
      return;
    }
    try {
      const saved = window.localStorage.getItem("brevane_locale");
      if (saved === "fr" || saved === "en") {
        setLocale(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === "fr" ? "fr-FR" : "en";
    try {
      window.localStorage.setItem("brevane_locale", locale);
    } catch {
      // Ignore storage errors
    }
  }, [locale]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const existing = url.searchParams.get("s");
    if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) {
      setSessionId(existing);
      return;
    }
    const fresh = makeClientSessionId();
    url.searchParams.set("s", fresh);
    window.history.replaceState({}, "", url.toString());
    setSessionId(fresh);
  }, []);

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
    ["tableau", en ? "Board" : "Tableau"],
    ["terrain", en ? "Field" : "Terrain"],
    ["client", en ? "Customer" : "Client"],
    ["promesses", en ? "List" : "Liste"],
  ] as const;
  const main = useRef<HTMLElement>(null);
  function navigate(next: WorkspaceView) {
    setBanner(null);
    setView(next);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
  }
  function switchLanguage(lang: Locale) {
    setLocale(lang);
    const url = new URL(window.location.href);
    url.searchParams.set("lang", lang);
    window.history.replaceState({}, "", url);
  }
  const blocked = busy || !!combinedNetworkError;
  return (
    <div className="workspace">
      <header className="app-bar">
        <div className="frame">
          <nav aria-label={en ? "Views" : "Vues"}>
            {tabs.map(([id, title]) => (
              <button key={id} aria-current={view === id ? "page" : undefined}
                onClick={() => navigate(id)}>{title}</button>
            ))}
          </nav>
          <div className="languages" role="group" aria-label="Langue / Language">
            <span>{en ? "Demo" : "Essai"}</span>
            {(["fr", "en"] as const).map(lang => (
              <button key={lang} aria-pressed={locale === lang}
                onClick={() => switchLanguage(lang)}>{lang.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </header>
      <main ref={main} tabIndex={-1} className="frame" aria-label={tabs.find(([id]) => id === view)?.[1]}>
        {view !== "promesses" && (
          <header className="case-heading">
            <p className="eyebrow">{view === "terrain" ? (en ? "Field · Émilie Breton" : "Terrain · Émilie Breton")
              : view === "client" ? (en ? "Customer · Appointment" : "Client · Rendez-vous")
              : (en ? "Promise verification" : "Vérification des engagements")}</p>
            <h1>{view === "terrain" ? (en ? "Field checks" : "Contrôles terrain") : "Sushi Kumo Nanterre"}</h1>
            <p>{view === "terrain" ? (en ? "Collectivia return · Sushi Kumo part" : "Retour Collectivia · Pièce pour Sushi Kumo")
              : en ? "Brévane  /  Dishwasher down · P1 Premium" : "Brévane  /  Lave-vaisselle à l’arrêt · P1 Premium"}</p>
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
          <div className="pt-6">
            <ScreenDPromesses onOpenSushiKumo={() => navigate("tableau")} locale={locale} />
          </div>
        ) : !data || !decision ? (
          !combinedNetworkError && <p role="status" className="py-8">{en ? "Loading…" : "Chargement…"}</p>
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
                <DecisionPanel pose={decision.pose} owner={decision.owner} question={decision.question}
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
      <footer className="frame demo-note">{en ? "Demo · No customer contacted or live schedule changed" : "Simulation · Aucun client contacté, aucun planning réel modifié"}</footer>
    </div>
  );
}
