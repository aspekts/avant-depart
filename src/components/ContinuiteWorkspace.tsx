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
  const [actionError, setActionError] = useState<string | null>(null);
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

  const loadSession = useCallback(async (sid: string, isPoll = false) => {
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
      if (isPoll && json.state.version < latestVersionRef.current) {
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
    void loadSession(sessionId, false);
  }, [sessionId, loadSession]);

  useEffect(() => {
    if (!sessionId || data?.storageMode !== "neon_postgres") return;
    let cancelled = false;
    let timerId: number;
    const schedule = () => {
      const delay = pollFailuresRef.current > 0 ? 5000 : 1500;
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        await loadSession(sessionId, true);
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
    setActionError(null);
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
        setActionError("Le serveur a renvoyé une réponse inattendue.");
        return;
      }

      if (!res.ok || !json?.ok) {
        setBanner({
          tone: "refusal",
          title: locale === "en" ? "Action refused" : "Action refusée",
          text: json?.reasonFr || "Action refusée.",
        });
      } else {
        const nextStatus = json.state?.tuesdayOfferStatus;
        const isIncident = nextStatus === "incident_dispatch_required";
        const invalidated = nextStatus === "invalidated";
        const isBlocker =
          action === "remove_part_from_van" ||
          action === "recurrence_0045" ||
          action === "set_arrival_infeasible" ||
          action === "revoke_access";

        setBanner({
          tone: isIncident ? "refusal" : invalidated || isBlocker ? "caution" : "verified",
          title: isIncident
            ? "Incident · intervention planification requise"
            : invalidated
              ? "Relève mardi coupée — samedi reste ancré"
              : isBlocker
                ? "Segment bloqué — samedi reste ancré"
                : "Enregistré",
          text: json.reasonFr || "Mise à jour enregistrée.",
        });
      }
      await loadSession(sessionId, false);
    } catch {
      setActionError(
        action === "accept_tuesday_offer"
          ? "Confirmation à vérifier : réponse réseau perdue, rechargez avant de réessayer."
          : "Échec réseau lors de l’enregistrement.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setBanner(null);
    setActionError(null);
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
        setActionError("Impossible de réinitialiser la session.");
        return;
      }
      const json = (await res.json()) as ContinuiteApiResponse;
      latestVersionRef.current = json.state.version;
      setData(json);
      setPollError(null);
      setBanner({
        tone: "verified",
        title: "Tableau réinitialisé",
        text: "Samedi 5 décembre (15h30–17h30) est ancré.",
      });
    } catch {
      setActionError("Erreur réseau lors de la réinitialisation.");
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
      // Clipboard unavailable
    }
  };

  const combinedNetworkError = actionError ?? pollError;

  // Single Action Shelf: WHO acts next + ONE 56px primary decision
  const nextShelf: {
    who: string;
    prompt: string;
    primaryLabel: string;
    primaryAction: () => void;
    secondaryLabel?: string;
    secondaryAction?: () => void;
  } | null = !data
    ? null
    : data.state.tuesdayOfferStatus === "incident_dispatch_required"
      ? {
          who: locale === "en" ? "Dispatch · Human intervention required" : "Planification · Intervention humaine requise",
          prompt:
            locale === "en"
              ? "Tuesday stays booked; a condition changed after confirmation. Call Sushi Kumo directly — no silent cancellation."
              : "Mardi reste retenu après un changement de condition. La planification doit contacter Sushi Kumo — aucune annulation silencieuse.",
          primaryLabel: locale === "en" ? "View customer card" : "Voir la carte client",
          primaryAction: () => setView("client"),
        }
      : data.state.tuesdayOfferStatus === "confirmed"
        ? {
            who: locale === "en" ? "Confirmed in sandbox" : "Relève confirmée en simulation",
            prompt:
              locale === "en"
                ? "Tuesday 13:30–15:30 accepted. Test a post-commit incident by removing the part below."
                : "Mardi 13h30–15h30 accepté. Testez un incident post-réservation en retirant la pièce ci-dessous.",
            primaryLabel: locale === "en" ? "Open customer card" : "Ouvrir la carte client",
            primaryAction: () => setView("client"),
          }
        : data.state.partStatus === "missing_removed"
          ? {
              who: locale === "en" ? "Saturday kept · Part missing" : "Samedi maintenu · Pièce absente",
              prompt:
                locale === "en"
                  ? "The required part is not in Émilie's van. Tuesday cannot be offered; Saturday remains anchored."
                  : "La pièce requise n’est pas dans le camion d’Émilie. Mardi est coupé ; samedi reste ancré.",
              primaryLabel: locale === "en" ? "Field · Re-check van stock" : "Terrain · Revoir le contrôle pièce",
              primaryAction: () => setView("terrain"),
            }
        : data.state.source0045Status === "review_and_keep" ||
            data.state.source0045Status === "recurrence_keep"
          ? {
              who: locale === "en" ? "Next actor · Émilie Breton (Field)" : "Prochain acteur · Émilie Breton (Terrain)",
              prompt:
                locale === "en"
                  ? "Confirm whether the prior Collectivia revisit is still necessary."
                  : "Vérifier si le retour chez Collectivia Paris-15e est encore nécessaire.",
              primaryLabel: locale === "en" ? "Émilie · Check prior return" : "Émilie · Vérifier le retour",
              primaryAction: () => setView("terrain"),
            }
          : data.state.partStatus !== "confirmed_in_van"
            ? {
                who: locale === "en" ? "Next actor · Émilie Breton (Field)" : "Prochain acteur · Émilie Breton (Terrain)",
                prompt:
                  locale === "en"
                    ? "Physically verify the part inside Émilie's van (depot stock is 0)."
                    : "Vérifier physiquement la pièce dans le camion d’Émilie (dépôt à 0).",
                primaryLabel: locale === "en" ? "Émilie · Check part in van" : "Émilie · Vérifier la pièce",
                primaryAction: () => setView("terrain"),
              }
            : !data.state.arrivalFeasible
              ? {
                  who: locale === "en" ? "Next actor · Planning" : "Prochain acteur · Planification",
                  prompt:
                    locale === "en"
                      ? "Validate whether Émilie Breton can reach Nanterre on Tuesday 13:30–15:30."
                      : "Valider le trajet vers Nanterre mardi 13 h 30 – 15 h 30.",
                  primaryLabel: locale === "en" ? "Validate Tuesday 13:30 trip" : "Valider trajet mardi 13 h 30",
                  primaryAction: () => void dispatchAction("set_arrival_feasible"),
                }
              : !data.state.accessConfirmed
                ? {
                    who: locale === "en" ? "Next actor · Planning" : "Prochain acteur · Planification",
                    prompt:
                      locale === "en"
                        ? "Confirm kitchen access at Sushi Kumo Nanterre for Tuesday 13:30–15:30."
                        : "Confirmer l’accès établissement chez Sushi Kumo mardi 13 h 30 – 15 h 30.",
                    primaryLabel: locale === "en" ? "Confirm site access" : "Confirmer l’accès établissement",
                    primaryAction: () => void dispatchAction("confirm_access"),
                  }
                : data.state.source0045Status !== "released"
                  ? {
                      who: locale === "en" ? "Next actor · Planning approval" : "Prochain acteur · Validation planification",
                      prompt:
                        locale === "en"
                          ? "Field checks and travel/access are confirmed. Release the prior revisit to unlock Tuesday."
                          : "Terrain, pièce et trajet/accès validés. Libérer l’ancien retour pour proposer mardi.",
                      primaryLabel: locale === "en" ? "Release Tuesday 13:30 slot" : "Libérer le créneau mardi 13 h 30",
                      primaryAction: () => void dispatchAction("release_0045"),
                    }
                  : {
                      who: locale === "en" ? "Next actor · Sushi Kumo Nanterre (Customer)" : "Prochain acteur · Sushi Kumo (Client)",
                      prompt:
                        locale === "en"
                          ? "All 3 segments verified. Present the conditional Tuesday offer — Saturday stays anchored."
                          : "3 segments vérifiés. Présenter la proposition mardi — samedi reste ancré.",
                      primaryLabel: locale === "en" ? "Customer · View proposal" : "Client · Voir la proposition",
                      primaryAction: () => setView("client"),
                    };

  const navBtn = (active: boolean) =>
    `min-h-[34px] rounded-[5px] px-2.5 py-1 text-xs font-medium ${
      active
        ? "bg-[var(--sheet)] font-semibold text-[var(--ink)] shadow-[0_1px_2px_rgba(18,22,20,0.08)]"
        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
    }`;

  return (
    <div className="min-h-screen border-t-[3px] border-[var(--workshop)] bg-[var(--paper)] pb-14">
      {/* LINEAR / NOTION SLIM TOP BAR + DOCUMENT HEADER */}
      <header className="border-b border-[var(--hairline)] bg-[var(--paper)]">
        <div className="mx-auto max-w-3xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)]">
              <span className="font-display font-bold tracking-tight text-[var(--workshop)]">
                Brévane
              </span>
              <span aria-hidden="true" className="text-[var(--hairline-strong)]">
                /
              </span>
              <span>{locale === "en" ? "Continuity" : "Continuité"}</span>
              <span className="rounded bg-[var(--inset)] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[10px] text-[var(--ink-subtle)]">
                essai
              </span>
            </p>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Langue / Language"
                className="inline-flex items-center text-xs"
              >
                <button
                  type="button"
                  aria-pressed={locale === "fr"}
                  onClick={() => setLocale("fr")}
                  className={`min-h-[32px] px-1 ${
                    locale === "fr"
                      ? "font-semibold text-[var(--ink)] underline underline-offset-4"
                      : "text-[var(--ink-subtle)] hover:text-[var(--ink)]"
                  }`}
                >
                  FR
                </button>
                <span aria-hidden="true" className="px-0.5 text-[var(--hairline-strong)]">
                  ·
                </span>
                <button
                  type="button"
                  aria-pressed={locale === "en"}
                  onClick={() => setLocale("en")}
                  className={`min-h-[32px] px-1 ${
                    locale === "en"
                      ? "font-semibold text-[var(--ink)] underline underline-offset-4"
                      : "text-[var(--ink-subtle)] hover:text-[var(--ink)]"
                  }`}
                >
                  EN
                </button>
              </div>
            </div>
          </div>

          {/* NOTION-STYLE SEGMENTED VIEW SWITCH */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <nav
              aria-label="Vues"
              className="inline-flex items-center gap-0.5 rounded-[7px] bg-[var(--inset)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setView("tableau")}
                aria-current={view === "tableau" ? "page" : undefined}
                className={navBtn(view === "tableau")}
              >
                {locale === "en" ? "Board" : "Tableau"}
              </button>
              <button
                type="button"
                onClick={() => setView("terrain")}
                aria-current={view === "terrain" ? "page" : undefined}
                className={navBtn(view === "terrain")}
              >
                {locale === "en" ? "Field" : "Terrain"}
              </button>
              <button
                type="button"
                onClick={() => setView("client")}
                aria-current={view === "client" ? "page" : undefined}
                className={navBtn(view === "client")}
              >
                {locale === "en" ? "Customer" : "Client"}
              </button>
              <button
                type="button"
                onClick={() => setView("promesses")}
                aria-current={view === "promesses" ? "page" : undefined}
                className={navBtn(view === "promesses")}
              >
                {locale === "en" ? "List" : "Liste"}
              </button>
            </nav>

            <p className="hidden text-[11px] text-[var(--ink-subtle)] sm:block">
              {locale === "en"
                ? "Sandbox · synthetic data · no real messages"
                : "Démonstration · données fictives · aucun client prévenu"}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 sm:px-6">
        {/* CLEAN COMPACT CASE TITLE */}
        {view !== "promesses" ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 pt-4 pb-3 sm:pt-5 sm:pb-4">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
              Sushi Kumo Nanterre
            </h1>
            <p className="text-xs font-medium text-[var(--ink-muted)] sm:text-sm">
              {locale === "en"
                ? "Dishwasher down · P1 Premium · 1 Dec 09:30"
                : "Lave-vaisselle à l’arrêt · P1 Premium · 1er déc. 09h30"}
            </p>
          </div>
        ) : null}
        {view === "promesses" ? (
          <div className="pt-6">
            <ScreenDPromesses onOpenSushiKumo={() => setView("tableau")} locale={locale} />
          </div>
        ) : !data ? (
          <p className="py-10 text-sm text-[var(--ink-muted)]">
            {locale === "en" ? "Loading relay board…" : "Chargement du tableau de relève…"}
          </p>
        ) : view === "terrain" ? (
          /* DEDICATED FIELD HANDOFF VIEW (56px controls, same visual grammar) */
          <div className="mx-auto max-w-[460px] space-y-4 pt-6">
            <div aria-live="polite" aria-atomic="true" className={banner ? "" : "sr-only"}>
              {banner ? (
                <StatusCallout tone={banner.tone} title={banner.title}>
                  {banner.text}
                </StatusCallout>
              ) : null}
            </div>
            <TerrainTaskView
              evidence={data.evidence}
              state={data.state}
              locale={locale}
              busy={busy}
              onAction={(action) => void dispatchAction(action)}
              onOpenList={() => setView("promesses")}
            />
            <div className="pt-1">
              <ActionButton tone="quiet" onClick={() => setView("tableau")}>
                ← {locale === "en" ? "Back to relay board" : "Retour au tableau de relève"}
              </ActionButton>
            </div>
          </div>
        ) : view === "client" ? (
          /* DEDICATED CUSTOMER HANDOFF VIEW (zero operational banner noise!) */
          <div className="mx-auto max-w-[440px] space-y-4 pt-6">
            <CustomerAppointmentCard
              evidence={data.evidence}
              state={data.state}
              eligibility={data.eligibility}
              locale={locale}
              busy={busy}
              networkError={combinedNetworkError}
              onAcceptTuesday={() => void dispatchAction("accept_tuesday_offer")}
            />
            <div className="pt-1">
              <ActionButton tone="quiet" onClick={() => setView("tableau")}>
                ← {locale === "en" ? "Back to relay board" : "Retour au tableau de relève"}
              </ActionButton>
            </div>
          </div>
        ) : (
          /* LINEAR / NOTION FLOWING CASE WORKSPACE */
          <div>
            <ProofRail
              state={data.state}
              evidence={data.evidence}
              locale={locale}
              busy={busy}
              onAction={(action) => void dispatchAction(action)}
              actionShelf={
                nextShelf ? (
                  <section
                    aria-label={locale === "en" ? "Next action" : "Prochaine action"}
                    className="flex flex-col justify-between gap-3 rounded-[6px] border border-[var(--hairline)] bg-[var(--sheet)] px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold tracking-wide text-[var(--workshop)] uppercase">
                        {nextShelf.who}
                      </p>
                      <p className="mt-0.5 text-sm leading-snug text-[var(--ink)]">
                        {nextShelf.prompt}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <ActionButton
                        tone="primary"
                        size="large"
                        aria-disabled={busy}
                        className="w-full sm:w-auto"
                        onClick={nextShelf.primaryAction}
                      >
                        {busy ? "Enregistrement…" : nextShelf.primaryLabel}
                      </ActionButton>
                    </div>
                  </section>
                ) : null
              }
            />

            {/* Live feedback / error strip */}
            <div aria-live="polite" aria-atomic="true" className={banner ? "mt-4" : "sr-only"}>
              {banner ? (
                <StatusCallout tone={banner.tone} title={banner.title}>
                  {banner.text}
                </StatusCallout>
              ) : null}
            </div>
            {combinedNetworkError ? (
              <div className="mt-4">
                <StatusCallout tone="refusal" title="Connexion interrompue" role="alert">
                  {combinedNetworkError}
                </StatusCallout>
              </div>
            ) : null}

            {/* 4. QUIET TUCKED DEMO TOOLS & AUDIT LOG */}
            <details className="mt-6 border-t border-[var(--hairline)] pt-3 text-xs text-[var(--ink-subtle)]">
              <summary className="cursor-pointer font-medium hover:text-[var(--ink)]">
                Outils de démo &amp; journal ({data.events.length} entrées · v{data.state.version})
              </summary>
              <div className="mt-3 space-y-3 pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton tone="secondary" onClick={copyLink}>
                    {copied ? "Lien copié" : "Partager la session"}
                  </ActionButton>
                  <ActionButton
                    tone="secondary"
                    aria-disabled={busy}
                    onClick={() => void handleReset()}
                  >
                    Réinitialiser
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
    </div>
  );
}
