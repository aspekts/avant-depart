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
                  ? "REGUL-VUL-107 is not in van E064. Tuesday cannot be offered; Saturday remains anchored."
                  : "REGUL-VUL-107 n’est pas dans le camion E064. Mardi est coupé ; samedi reste ancré.",
              primaryLabel: locale === "en" ? "Field · Re-check van stock" : "Terrain · Revoir le contrôle pièce",
              primaryAction: () => setView("terrain"),
            }
        : data.state.source0045Status === "review_and_keep" ||
            data.state.source0045Status === "recurrence_keep"
          ? {
              who: locale === "en" ? "Next actor · Émilie Breton (Field E064)" : "Prochain acteur · Émilie Breton (Terrain)",
              prompt:
                locale === "en"
                  ? "Confirm whether the prior Collectivia repair (0045) is still resolved."
                  : "Vérifier si le retour Collectivia (0045) est encore nécessaire.",
              primaryLabel: locale === "en" ? "Émilie · Check prior return" : "Émilie · Vérifier le retour",
              primaryAction: () => setView("terrain"),
            }
          : data.state.partStatus !== "confirmed_in_van"
            ? {
                who: locale === "en" ? "Next actor · Émilie Breton (Field E064)" : "Prochain acteur · Émilie Breton (Terrain)",
                prompt:
                  locale === "en"
                    ? "Physically verify REGUL-VUL-107 inside van E064 (depot stock is 0)."
                    : "Vérifier physiquement REGUL-VUL-107 dans le camion (dépôt = 0).",
                primaryLabel: locale === "en" ? "Émilie · Check part in van" : "Émilie · Vérifier la pièce",
                primaryAction: () => setView("terrain"),
              }
            : !data.state.arrivalFeasible
              ? {
                  who: locale === "en" ? "Next actor · Dispatch" : "Prochain acteur · Planification",
                  prompt:
                    locale === "en"
                      ? "Validate whether Émilie Breton can reach Nanterre on Tuesday 13:30–15:30."
                      : "Valider le trajet vers Nanterre mardi 13 h 30 – 15 h 30.",
                  primaryLabel: locale === "en" ? "Validate Tuesday 13:30 trip" : "Valider trajet mardi 13 h 30",
                  primaryAction: () => void dispatchAction("set_arrival_feasible"),
                }
              : !data.state.accessConfirmed
                ? {
                    who: locale === "en" ? "Next actor · Dispatch" : "Prochain acteur · Planification",
                    prompt:
                      locale === "en"
                        ? "Confirm kitchen access at Sushi Kumo Nanterre for Tuesday 13:30–15:30."
                        : "Confirmer l’accès établissement chez Sushi Kumo mardi 13 h 30 – 15 h 30.",
                    primaryLabel: locale === "en" ? "Confirm site access" : "Confirmer l’accès établissement",
                    primaryAction: () => void dispatchAction("confirm_access"),
                  }
                : data.state.source0045Status !== "released"
                  ? {
                      who: locale === "en" ? "Next actor · Dispatch approval" : "Prochain acteur · Validation planification",
                      prompt:
                        locale === "en"
                          ? "Field checks and arrival/access are confirmed. Release 0045 to unlock Tuesday."
                          : "Terrain, pièce et trajet/accès validés. Libérer 0045 pour proposer mardi.",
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
    `min-h-[40px] px-2.5 py-1.5 text-xs font-semibold transition-colors ${
      active
        ? "border-b-2 border-[var(--masthead-ink)] text-[var(--masthead-ink)]"
        : "text-[var(--masthead-muted)] hover:text-[var(--masthead-ink)]"
    }`;

  return (
    <div className="min-h-screen bg-[var(--paper)] pb-14">
      {/* FULL-BLEED ASYMMETRIC DEEP-GREEN PRINT MASTHEAD (Compact on 390px) */}
      <header className="bg-[var(--masthead)] text-[var(--masthead-ink)]">
        <div className="mx-auto max-w-5xl px-4 py-3 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--masthead-rule)] pb-2">
            <p className="font-[family-name:var(--font-mono)] text-[11px] font-semibold tracking-wider text-[var(--masthead-muted)] uppercase sm:text-xs">
              Brévane · Relève{" "}
              <span className="font-normal normal-case opacity-80">· essai</span>
            </p>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <nav aria-label="Vues" className="flex items-center gap-0.5 sm:gap-1">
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
                  {locale === "en" ? "Queue" : "File"}
                </button>
              </nav>

              <div
                role="group"
                aria-label="Langue / Language"
                className="inline-flex items-center border-l border-[var(--masthead-rule)] pl-2 text-xs sm:pl-3"
              >
                <button
                  type="button"
                  aria-pressed={locale === "fr"}
                  onClick={() => setLocale("fr")}
                  className={`min-h-[36px] px-1 ${
                    locale === "fr"
                      ? "font-bold text-[var(--masthead-ink)] underline underline-offset-4"
                      : "text-[var(--masthead-muted)] hover:text-[var(--masthead-ink)]"
                  }`}
                >
                  FR
                </button>
                <span aria-hidden="true" className="px-0.5 text-[var(--masthead-muted)]">
                  ·
                </span>
                <button
                  type="button"
                  aria-pressed={locale === "en"}
                  onClick={() => setLocale("en")}
                  className={`min-h-[36px] px-1 ${
                    locale === "en"
                      ? "font-bold text-[var(--masthead-ink)] underline underline-offset-4"
                      : "text-[var(--masthead-muted)] hover:text-[var(--masthead-ink)]"
                  }`}
                >
                  EN
                </button>
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex flex-col justify-between gap-1 md:mt-4 md:flex-row md:items-end">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--masthead-ink)] sm:text-4xl">
                Sushi Kumo Nanterre
              </h1>
              <p className="mt-0.5 text-xs text-[var(--masthead-muted)] sm:text-sm">
                {locale === "en"
                  ? "Vulcane hood dishwasher down · CT-IDF-0188 Premium · 1 Dec 09:30"
                  : "Lave-vaisselle à l’arrêt · CT-IDF-0188 Premium · 1er déc. 09 h 30"}
              </p>
            </div>
            <p className="hidden text-xs text-[var(--masthead-muted)] md:block">
              {locale === "en"
                ? "Synthetic sandbox · No real customer contact"
                : "Démonstration · données fictives · aucun client prévenu"}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6">
        {view === "promesses" ? (
          <div className="pt-6">
            <ScreenDPromesses onOpenSushiKumo={() => setView("tableau")} />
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
              busy={busy}
              onAction={(action) => void dispatchAction(action)}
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
          /* TABLEAU DE RELÈVE — DOMINANT PLATE + 3-SEGMENT RAIL + SINGLE ACTION SHELF + RULED LEDGER */
          <div>
            {/* 1. DOMINANT APPOINTMENT PLATE + 3-SEGMENT PROOF RAIL */}
            <ProofRail state={data.state} locale={locale} />

            {/* 2. PROMINENT SINGLE-ACTION SHELF (WHO ACTS NEXT + ONE 56px ACTION) */}
            {nextShelf ? (
              <section
                aria-label={locale === "en" ? "Next action" : "Prochaine action"}
                className="flex flex-col justify-between gap-4 border-b border-[var(--hairline-strong)] bg-[var(--sheet)] px-4 py-5 sm:px-6 md:flex-row md:items-center"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-wide text-[var(--workshop)] uppercase">
                    {nextShelf.who}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--ink)]">
                    {nextShelf.prompt}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <ActionButton
                    tone="primary"
                    size="large"
                    aria-disabled={busy}
                    className="w-full md:w-auto"
                    onClick={nextShelf.primaryAction}
                  >
                    {busy ? "Enregistrement…" : nextShelf.primaryLabel}
                  </ActionButton>
                  {nextShelf.secondaryLabel && nextShelf.secondaryAction ? (
                    <ActionButton
                      tone="secondary"
                      size="large"
                      aria-disabled={busy}
                      className="w-full md:w-auto"
                      onClick={nextShelf.secondaryAction}
                    >
                      {nextShelf.secondaryLabel}
                    </ActionButton>
                  ) : null}
                </div>
              </section>
            ) : null}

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

            {/* 3. COMPACT RULED PROOF LEDGER (TIED TO SEGMENTS I, II, III — ZERO CARD BOXES!) */}
            <section
              aria-labelledby="ledger-heading"
              className="mt-6 border-t-2 border-[var(--ink)]"
            >
              <div className="flex items-baseline justify-between border-b border-[var(--hairline-strong)] py-2.5">
                <h2 id="ledger-heading" className="text-xs font-bold tracking-wider text-[var(--ink)] uppercase">
                  {locale === "en" ? "Proof ledger by segment" : "Preuves par segment du rail"}
                </h2>
                <span className="font-[family-name:var(--font-mono)] text-xs text-[var(--ink-subtle)]">
                  v{data.state.version}
                </span>
              </div>

              <div className="divide-y divide-[var(--hairline)]">
                {/* SEGMENT I */}
                <div className="py-4">
                  <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                    <div className="flex items-baseline gap-3">
                      <span className="w-6 shrink-0 font-[family-name:var(--font-mono)] text-sm font-bold text-[var(--ink)]">
                        I
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[var(--ink)]">
                          Relève Émilie Breton · mardi 13h30
                        </p>
                        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                          {data.state.source0045Status === "released"
                            ? "Libérée par la planification."
                            : data.state.source0045Status === "tech_confirmed_resolved"
                              ? "Résolu confirmé côté terrain — attente validation planification."
                              : data.state.source0045Status === "recurrence_keep"
                                ? "Récidive constatée — créneau maintenu chez Collectivia."
                                : "En attente de confirmation terrain puis validation planification."}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-9 md:pl-0">
                      <ActionButton
                        tone="secondary"
                        aria-disabled={busy}
                        onClick={() => void dispatchAction("recurrence_0045")}
                      >
                        Signaler récidive
                      </ActionButton>
                    </div>
                  </div>
                  <details className="mt-2 pl-9 text-xs text-[var(--ink-subtle)]">
                    <summary className="cursor-pointer font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
                      Source (PLAN-2026-0045 → INT-IDF-2026-17983)
                    </summary>
                    <p className="mt-1.5 leading-relaxed">
                      Revisite Collectivia Paris-15e ({data.evidence.freeingReturn.equipementId}).
                      Résolution {data.evidence.freeingReturn.resolvedId} ({data.evidence.freeingReturn.resolvedDate},
                      tech {data.evidence.freeingReturn.resolvedTechId}) avec{" "}
                      {data.evidence.freeingReturn.expectedPartRef} : «{" "}
                      {data.evidence.freeingReturn.resolvedNoteFr} »
                    </p>
                  </details>
                </div>

                {/* SEGMENT II */}
                <div className="py-4">
                  <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                    <div className="flex items-baseline gap-3">
                      <span className="w-6 shrink-0 font-[family-name:var(--font-mono)] text-sm font-bold text-[var(--ink)]">
                        II
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[var(--ink)]">
                          Pièce REGUL-VUL-107 dans le camion E064
                        </p>
                        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                          {data.state.partStatus === "confirmed_in_van"
                            ? "Confirmée physiquement en main."
                            : data.state.partStatus === "missing_removed"
                              ? "Pièce retirée ou absente du camion — relève coupée."
                              : "Stock théorique = 1 (novembre) · dépôt Gennevilliers = 0."}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-9 md:pl-0">
                      <ActionButton
                        tone="secondary"
                        aria-disabled={busy}
                        onClick={() => void dispatchAction("remove_part_from_van")}
                      >
                        Retirer la pièce
                      </ActionButton>
                    </div>
                  </div>
                  <details className="mt-2 pl-9 text-xs text-[var(--ink-subtle)]">
                    <summary className="cursor-pointer font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
                      Source (stock_magasins / stock_vehicules)
                    </summary>
                    <p className="mt-1.5 leading-relaxed">
                      {data.evidence.target.partRef} — {data.evidence.target.partLibelle}. Dépôt
                      Gennevilliers = {data.evidence.target.warehouseGennevilliersQty}, Vénissieux ={" "}
                      {data.evidence.target.warehouseVenissieuxQty}. Camion E064 ={" "}
                      {data.evidence.freeingReturn.vanStockDeclaredQty} unité déclarée en novembre.
                    </p>
                  </details>
                </div>

                {/* SEGMENT III */}
                <div className="py-4">
                  <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                    <div className="flex items-baseline gap-3">
                      <span className="w-6 shrink-0 font-[family-name:var(--font-mono)] text-sm font-bold text-[var(--ink)]">
                        III
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[var(--ink)]">
                          Trajet et accès établissement (Nanterre · 13h30–15h30)
                        </p>
                        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                          Trajet : {data.state.arrivalFeasible ? "validé" : "à valider"} · Accès
                          établissement : {data.state.accessConfirmed ? "confirmé" : "à vérifier"}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-9 md:pl-0">
                      <ActionButton
                        tone="secondary"
                        aria-disabled={busy}
                        onClick={() => void dispatchAction("set_arrival_infeasible")}
                      >
                        Trajet impossible
                      </ActionButton>
                      <ActionButton
                        tone="secondary"
                        aria-disabled={busy}
                        onClick={() => void dispatchAction("revoke_access")}
                      >
                        Accès bloqué
                      </ActionButton>
                    </div>
                  </div>
                  <details className="mt-2 pl-9 text-xs text-[var(--ink-subtle)]">
                    <summary className="cursor-pointer font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
                      Source &amp; garde-fou chevauchement (PLAN-2026-0064 / 0147)
                    </summary>
                    <p className="mt-1.5 leading-relaxed">
                      Aucun temps de trajet dans les exports : validation explicite de la
                      planification requise. Garde-fou : {data.evidence.collisionGuard.reasonFr}
                    </p>
                  </details>
                </div>
              </div>
            </section>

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
