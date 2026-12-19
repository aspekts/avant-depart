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
import { ScreenDPromesses } from "./ScreenDPromesses";
import { TerrainTaskView } from "./TerrainTaskView";
import { ActionButton, StatusCallout } from "./ui/Primitives";
import { VentMasthead } from "./ui/VentMasthead";

type WorkspaceView = "landing" | "dossier" | "terrain" | "client" | "promesses";
type Locale = "fr" | "en";

interface ContinuiteApiResponse {
  storageMode: "neon_postgres" | "memory_sandbox";
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  events: ContinuiteEventRecord[];
}

const ACTOR_LABELS: Record<Locale, Record<string, string>> = {
  fr: {
    technicien: "Technicien",
    dispatch: "Planification",
    client: "Client",
    systeme: "Système",
  },
  en: {
    technicien: "Technician",
    dispatch: "Dispatch",
    client: "Customer",
    systeme: "System",
  },
};

const COPY = {
  fr: {
    brand: "Brévane Continuité",
    brandSub: "Paris & Lyon · Bac à sable synthétique (1er déc. 2026, 09h30)",
    navPlanif: "Planification",
    navTerrain: "Terrain",
    navClient: "Client",
    navQueue: "File",
    langGroupLabel: "Choix de la langue",
    landingKicker: "Cas vérifié · Contrat Premium CT-IDF-0188",
    landingH1: "Tenir la promesse Premium avec les équipes et pièces déjà en tournée.",
    landingLead:
      "Chez Sushi Kumo Nanterre, le lave-vaisselle à capot est bloqué jusqu’au samedi 5 décembre faute de régulateur au dépôt. Vérifier une revisite déjà résolue et la pièce dans le camion d’Émilie Breton peut ouvrir une proposition conditionnelle dès mardi après-midi — sans jamais toucher au rendez-vous de samedi avant confirmation.",
    landingCta: "Lancer le cas Sushi Kumo",
    landingSecondary: "Promesses à rattraper",
    landingFoot:
      "Données synthétiques · Aucune écriture sur les outils Brévane · Aucun message client réel · Sans garantie de réparation immédiate.",
    problemLine:
      "Lave-vaisselle à capot Vulcane à l’arrêt · bloqué jusqu’à samedi faute de REGUL-VUL-107 au dépôt.",
    currentApptLabel: "Rendez-vous actuel",
    currentApptKept: "Maintenu jusqu’à confirmation d’un remplacement",
    currentApptReplaced: "Remplacé en simulation par mardi 1er décembre",
    earlierApptLabel: "Passage anticipé envisagé (conditionnel)",
    earlierWaiting: "Vérifications humaines requises avant proposition",
    earlierOffered: "Prêt à proposer au client — samedi reste maintenu",
    earlierConfirmed: "Confirmé en simulation · sans garantie de réparation le jour même",
    earlierInvalidated: "Proposition mardi retirée — samedi reste maintenu",
    earlierIncident: "Incident · planification requise (aucune annulation silencieuse)",
    checkpointsHeading: "Trois vérifications avant toute proposition",
    row1Title: "1. Créneau Émilie Breton (mardi 13h30)",
    row2Title: "2. Pièce REGUL-VUL-107 dans le camion",
    row3Title: "3. Trajet et accès Nanterre (13h30–15h30)",
    sourceLabel: "Source",
    sourceGuardLabel: "Source & garde-fou 0064",
    toolsSummary: "Outils de démo, journal et session",
    shareBtn: "Partager la session",
    shareCopied: "Lien copié",
    resetBtn: "Réinitialiser la démo",
    backToPlanif: "Retour au dossier planification",
    loading: "Chargement du dossier Sushi Kumo Nanterre…",
  },
  en: {
    brand: "Brévane Continuité",
    brandSub: "Paris & Lyon · Synthetic sandbox (1 Dec 2026, 09:30 CET)",
    navPlanif: "Dispatch",
    navTerrain: "Field",
    navClient: "Customer",
    navQueue: "Queue",
    langGroupLabel: "Language selection",
    landingKicker: "Verified case · Premium contract CT-IDF-0188",
    landingH1: "Keep the Premium response promise with existing staff, vans, and parts.",
    landingLead:
      "At Sushi Kumo Nanterre, the hood dishwasher is stuck until Saturday 5 December with zero depot stock. Confirming a resolved prior return and physically checking REGUL-VUL-107 in Émilie Breton’s van can unlock a conditional Tuesday afternoon offer — without touching Saturday until confirmed.",
    landingCta: "Lancer le cas Sushi Kumo",
    landingSecondary: "Promesses à rattraper",
    landingFoot:
      "Synthetic sandbox · No writes to live Brévane tools · No real customer messages · No guaranteed same-day fix.",
    problemLine:
      "Vulcane hood dishwasher down · stuck until Saturday with zero REGUL-VUL-107 in depot stock.",
    currentApptLabel: "Current appointment",
    currentApptKept: "Preserved until a replacement is confirmed",
    currentApptReplaced: "Replaced in sandbox by Tuesday 1 December",
    earlierApptLabel: "Potential earlier visit (conditional)",
    earlierWaiting: "Human checks required before offering Tuesday",
    earlierOffered: "Ready to offer customer — Saturday stays preserved",
    earlierConfirmed: "Confirmed in sandbox · same-day repair not guaranteed",
    earlierInvalidated: "Tuesday offer withdrawn — Saturday stays preserved",
    earlierIncident: "Incident · dispatch handling required (no silent cancellation)",
    checkpointsHeading: "Three human checks before any earlier offer",
    row1Title: "1. Émilie Breton’s Tuesday 13:30 slot",
    row2Title: "2. REGUL-VUL-107 physical van stock",
    row3Title: "3. Nanterre arrival & site access (13:30–15:30)",
    sourceLabel: "Source",
    sourceGuardLabel: "Source & 0064 guard",
    toolsSummary: "Demo controls, audit log & session",
    shareBtn: "Share session",
    shareCopied: "Link copied",
    resetBtn: "Reset demo",
    backToPlanif: "Back to dispatch dossier",
    loading: "Loading Sushi Kumo Nanterre case…",
  },
} as const;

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
  const [view, setView] = useState<WorkspaceView>("landing");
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

  // Persist locale and sync document.documentElement.lang (French fr-FR default on first visit)
  useEffect(() => {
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
      // Ignore stale out-of-order poll responses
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
          title: "Action refusée",
          text: json?.reasonFr || "Action refusée par le moteur de décision.",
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
            ? "Incident · planification requise (aucune annulation silencieuse)"
            : invalidated
              ? "Proposition mardi retirée — samedi reste maintenu"
              : isBlocker
                ? "Condition bloquée — samedi reste maintenu"
                : "Décision enregistrée",
          text: json.reasonFr || "Mise à jour enregistrée.",
        });
      }
      await loadSession(sessionId, false);
    } catch {
      setActionError(
        action === "accept_tuesday_offer"
          ? "Confirmation à vérifier : réponse réseau perdue, rechargez avant de réessayer."
          : "Échec réseau lors de l'enregistrement.",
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
        setActionError("Impossible de réinitialiser la session (erreur serveur).");
        return;
      }
      const json = (await res.json()) as ContinuiteApiResponse;
      latestVersionRef.current = json.state.version;
      setData(json);
      setPollError(null);
      setBanner({
        tone: "verified",
        title: "Session réinitialisée",
        text: "Retour à l’état initial : samedi 5 décembre est maintenu.",
      });
    } catch {
      setActionError("Impossible de réinitialiser (erreur réseau).");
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

  const t = COPY[locale];
  const combinedNetworkError = actionError ?? pollError;

  // Single obvious next action for the Dossier header bar
  const primaryNextAction: {
    label: string;
    onClick: () => void;
    tone: "primary" | "secondary";
  } | null = !data
    ? null
    : data.state.tuesdayOfferStatus === "incident_dispatch_required"
      ? null
      : data.state.source0045Status === "review_and_keep" ||
          data.state.source0045Status === "recurrence_keep"
        ? {
            label:
              locale === "fr"
                ? "Confirmer 0045 résolu (terrain E064)"
                : "Confirm 0045 resolved (field E064)",
            onClick: () => void dispatchAction("confirm_0045_resolved"),
            tone: "primary",
          }
        : data.state.source0045Status === "tech_confirmed_resolved"
          ? {
              label:
                locale === "fr"
                  ? "Libérer Émilie Breton mardi 13h30"
                  : "Release Émilie Breton for Tue 13:30",
              onClick: () => void dispatchAction("release_0045"),
              tone: "primary",
            }
          : data.state.partStatus !== "confirmed_in_van"
            ? {
                label:
                  locale === "fr"
                    ? "Confirmer REGUL-VUL-107 en camion"
                    : "Confirm REGUL-VUL-107 in van",
                onClick: () => void dispatchAction("confirm_part_in_van"),
                tone: "primary",
              }
            : !data.state.arrivalFeasible
              ? {
                  label:
                    locale === "fr"
                      ? "Valider le trajet mardi 13h30"
                      : "Validate Tue 13:30 arrival",
                  onClick: () => void dispatchAction("set_arrival_feasible"),
                  tone: "primary",
                }
              : !data.state.accessConfirmed
                ? {
                    label:
                      locale === "fr"
                        ? "Confirmer l’accès établissement"
                        : "Confirm site access",
                    onClick: () => void dispatchAction("confirm_access"),
                    tone: "primary",
                  }
                : data.state.tuesdayOfferStatus === "offered"
                  ? {
                      label:
                        locale === "fr"
                          ? "Ouvrir la carte client Sushi Kumo"
                          : "Open Sushi Kumo customer card",
                      onClick: () => setView("client"),
                      tone: "primary",
                    }
                  : null;

  const navTabClass = (active: boolean) =>
    `min-h-[36px] rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs font-semibold transition-colors ${
      active
        ? "bg-[var(--workshop)] text-[var(--ink-on-workshop)]"
        : "text-[var(--ink-muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]"
    }`;

  return (
    <div className="min-h-screen bg-[var(--paper)] pb-14">
      <VentMasthead
        title={t.brand}
        subtitle={t.brandSub}
        navSlot={
          <div className="flex flex-wrap items-center gap-2">
            {view !== "landing" ? (
              <div className="flex items-center gap-1 border-r border-[var(--hairline)] pr-2">
                <button
                  type="button"
                  onClick={() => setView("dossier")}
                  aria-current={view === "dossier" ? "page" : undefined}
                  className={navTabClass(view === "dossier")}
                >
                  {t.navPlanif}
                </button>
                <button
                  type="button"
                  onClick={() => setView("terrain")}
                  aria-current={view === "terrain" ? "page" : undefined}
                  className={navTabClass(view === "terrain")}
                >
                  {t.navTerrain}
                </button>
                <button
                  type="button"
                  onClick={() => setView("client")}
                  aria-current={view === "client" ? "page" : undefined}
                  className={navTabClass(view === "client")}
                >
                  {t.navClient}
                </button>
                <button
                  type="button"
                  onClick={() => setView("promesses")}
                  aria-current={view === "promesses" ? "page" : undefined}
                  className={navTabClass(view === "promesses")}
                >
                  {t.navQueue}
                </button>
              </div>
            ) : null}

            {/* Quiet persistent FR / EN text control (no flags, keyboard accessible) */}
            <div
              role="group"
              aria-label={t.langGroupLabel}
              className="inline-flex items-center rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--paper)] p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={locale === "fr"}
                onClick={() => setLocale("fr")}
                className={`rounded-[2px] px-2 py-1 font-semibold transition-colors ${
                  locale === "fr"
                    ? "bg-[var(--sheet)] text-[var(--ink)]"
                    : "text-[var(--ink-subtle)] hover:text-[var(--ink)]"
                }`}
              >
                FR
              </button>
              <span aria-hidden="true" className="text-[var(--hairline-strong)]">
                /
              </span>
              <button
                type="button"
                aria-pressed={locale === "en"}
                onClick={() => setLocale("en")}
                className={`rounded-[2px] px-2 py-1 font-semibold transition-colors ${
                  locale === "en"
                    ? "bg-[var(--sheet)] text-[var(--ink)]"
                    : "text-[var(--ink-subtle)] hover:text-[var(--ink)]"
                }`}
              >
                EN
              </button>
            </div>
          </div>
        }
      />

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        {/* LANDING VIEW — Commanding Full-Width Editorial Opening */}
        {view === "landing" ? (
          <section
            aria-labelledby="landing-heading"
            className="border-t-2 border-[var(--workshop)] bg-[var(--sheet)] px-5 py-8 sm:px-10 sm:py-12"
          >
            <p className="text-sm font-semibold text-[var(--workshop)]">{t.landingKicker}</p>
            <h1
              id="landing-heading"
              className="mt-3 max-w-3xl text-3xl font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl"
            >
              {t.landingH1}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--ink-muted)]">
              {t.landingLead}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <ActionButton
                tone="primary"
                size="large"
                onClick={() => setView("dossier")}
              >
                {t.landingCta}
              </ActionButton>
              <ActionButton
                tone="secondary"
                size="large"
                onClick={() => setView("promesses")}
              >
                {t.landingSecondary}
              </ActionButton>
            </div>
            <p className="mt-6 border-t border-[var(--hairline)] pt-4 text-xs leading-relaxed text-[var(--ink-subtle)]">
              {t.landingFoot}
            </p>
          </section>
        ) : view === "promesses" ? (
          <ScreenDPromesses onOpenSushiKumo={() => setView("dossier")} />
        ) : !data ? (
          <p className="py-10 text-sm text-[var(--ink-muted)]">{t.loading}</p>
        ) : view === "terrain" ? (
          /* FOCUSED TECHNICIAN VIEW (E064) — 56px controls, single column */
          <div className="mx-auto max-w-[460px] space-y-4">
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
              <ActionButton tone="quiet" onClick={() => setView("dossier")}>
                ← {t.backToPlanif}
              </ActionButton>
            </div>
          </div>
        ) : view === "client" ? (
          /* FOCUSED CUSTOMER APPOINTMENT CARD — 56px primary button, single column */
          <div className="mx-auto max-w-[440px] space-y-4">
            <div aria-live="polite" aria-atomic="true" className={banner ? "" : "sr-only"}>
              {banner ? (
                <StatusCallout tone={banner.tone} title={banner.title}>
                  {banner.text}
                </StatusCallout>
              ) : null}
            </div>
            <CustomerAppointmentCard
              evidence={data.evidence}
              state={data.state}
              eligibility={data.eligibility}
              busy={busy}
              networkError={combinedNetworkError}
              onAcceptTuesday={() => void dispatchAction("accept_tuesday_offer")}
            />
            <div className="pt-1">
              <ActionButton tone="quiet" onClick={() => setView("dossier")}>
                ← {t.backToPlanif}
              </ActionButton>
            </div>
          </div>
        ) : (
          /* INDUSTRIAL FRENCH FIELD-SERVICE DOSSIER (PLANIFICATION) */
          <div className="space-y-6">
            {/* Persistent live announcement region */}
            <div aria-live="polite" aria-atomic="true" className={banner ? "" : "sr-only"}>
              {banner ? (
                <StatusCallout tone={banner.tone} title={banner.title}>
                  {banner.text}
                </StatusCallout>
              ) : null}
            </div>

            {combinedNetworkError ? (
              <StatusCallout tone="refusal" title="Connexion interrompue" role="alert">
                {combinedNetworkError}
              </StatusCallout>
            ) : null}

            {/* FIRST VIEWPORT TOP BAND: Problem + ONE Obvious 56px Next Action */}
            <section
              aria-labelledby="case-title"
              className="border-t-2 border-[var(--workshop)] border-b border-b-[var(--hairline-strong)] bg-[var(--sheet)] px-5 py-6 sm:px-7"
            >
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--workshop)]">
                    {data.evidence.target.contratId} · {data.evidence.target.contratFormule} ·{" "}
                    {data.evidence.target.adresse}
                  </p>
                  <h1
                    id="case-title"
                    className="mt-1 text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl"
                  >
                    {data.evidence.target.clientNom}
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-muted)]">
                    {t.problemLine}
                  </p>
                </div>

                {primaryNextAction ? (
                  <div className="shrink-0">
                    <ActionButton
                      tone={primaryNextAction.tone}
                      size="large"
                      aria-disabled={busy}
                      className="w-full md:w-auto"
                      onClick={primaryNextAction.onClick}
                    >
                      {busy ? "Enregistrement…" : primaryNextAction.label}
                    </ActionButton>
                  </div>
                ) : null}
              </div>

              {/* SIDE-BY-SIDE APPOINTMENT COMPARISON (Desktop 2-col ruled ledger) */}
              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[var(--hairline)] pt-5 md:grid-cols-2 md:gap-0 md:divide-x md:divide-[var(--hairline)]">
                {/* Present Appointment (Saturday) */}
                <div className="md:pr-6">
                  <p className="text-xs font-semibold text-[var(--ink-subtle)]">
                    {t.currentApptLabel}
                  </p>
                  <p
                    className={`mt-1 text-lg font-bold tabular-nums ${
                      data.state.saturdayStatus === "replaced_by_confirmed_tuesday"
                        ? "text-[var(--ink-subtle)] line-through"
                        : "text-[var(--ink)]"
                    }`}
                  >
                    {data.evidence.target.saturdayDateLabelFr} · {data.evidence.target.saturdaySlotFr}
                  </p>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    {data.state.saturdayStatus === "preserved"
                      ? t.currentApptKept
                      : t.currentApptReplaced}
                  </p>
                </div>

                {/* Potential Earlier Response (Tuesday) */}
                <div className="border-t border-[var(--hairline)] pt-4 md:border-t-0 md:pl-6 md:pt-0">
                  <p className="text-xs font-semibold text-[var(--workshop)]">
                    {t.earlierApptLabel}
                  </p>
                  <p className="mt-1 text-lg font-bold text-[var(--ink)] tabular-nums">
                    {data.evidence.freeingReturn.dateLabelFr} · {data.evidence.freeingReturn.slotFr}
                  </p>
                  <p
                    className={`mt-1 text-sm font-medium ${
                      data.state.tuesdayOfferStatus === "incident_dispatch_required"
                        ? "text-[var(--refusal-ink)]"
                        : data.state.tuesdayOfferStatus === "invalidated"
                          ? "text-[var(--caution-ink)]"
                          : data.state.tuesdayOfferStatus === "offered" ||
                              data.state.tuesdayOfferStatus === "confirmed"
                            ? "text-[var(--workshop)]"
                            : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {data.state.tuesdayOfferStatus === "incident_dispatch_required"
                      ? t.earlierIncident
                      : data.state.tuesdayOfferStatus === "confirmed"
                        ? t.earlierConfirmed
                        : data.state.tuesdayOfferStatus === "offered"
                          ? t.earlierOffered
                          : data.state.tuesdayOfferStatus === "invalidated"
                            ? t.earlierInvalidated
                            : t.earlierWaiting}
                  </p>
                </div>
              </div>
            </section>

            {/* THREE COMPACT EVIDENCE ROWS — Ruled Checklist, Source on Demand */}
            <section
              aria-labelledby="checkpoints-heading"
              className="border border-[var(--hairline)] bg-[var(--sheet)]"
            >
              <div className="border-b border-[var(--hairline)] px-5 py-3">
                <h2
                  id="checkpoints-heading"
                  className="text-sm font-bold text-[var(--ink)]"
                >
                  {t.checkpointsHeading}
                </h2>
              </div>

              <div className="divide-y divide-[var(--hairline)]">
                {/* ROW 1: PLAN-2026-0045 (Tech confirm -> Planification release / Recurrence) */}
                <div className="px-5 py-4">
                  <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--ink)]">{t.row1Title}</p>
                      <p
                        className={`mt-0.5 text-sm ${
                          data.state.source0045Status === "released"
                            ? "font-medium text-[var(--workshop)]"
                            : data.state.source0045Status === "recurrence_keep"
                              ? "font-medium text-[var(--refusal-ink)]"
                              : "text-[var(--ink-muted)]"
                        }`}
                      >
                        {data.state.source0045Status === "released"
                          ? "Libéré par la planification (E064 disponible mardi 13h30)"
                          : data.state.source0045Status === "tech_confirmed_resolved"
                            ? "Résolu confirmé côté terrain — attente libération planification"
                            : data.state.source0045Status === "recurrence_keep"
                              ? "Récidive signalée — créneau maintenu chez Collectivia"
                              : "En attente de confirmation terrain puis libération planification"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {data.state.source0045Status !== "tech_confirmed_resolved" &&
                      data.state.source0045Status !== "released" ? (
                        <ActionButton
                          tone="secondary"
                          aria-disabled={busy}
                          onClick={() => void dispatchAction("confirm_0045_resolved")}
                        >
                          Confirmer résolu
                        </ActionButton>
                      ) : null}
                      {data.state.source0045Status !== "released" ? (
                        <ActionButton
                          tone="secondary"
                          aria-disabled={busy}
                          onClick={() => void dispatchAction("release_0045")}
                        >
                          Libérer mardi
                        </ActionButton>
                      ) : null}
                      <ActionButton
                        tone="danger"
                        aria-disabled={busy}
                        onClick={() => void dispatchAction("recurrence_0045")}
                      >
                        Récidive
                      </ActionButton>
                    </div>
                  </div>
                  <details className="mt-2.5 text-xs text-[var(--ink-subtle)]">
                    <summary className="cursor-pointer font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
                      {t.sourceLabel}
                    </summary>
                    <p className="mt-1.5 leading-relaxed">
                      Revisite{" "}
                      <span className="font-[family-name:var(--font-mono)]">
                        {data.evidence.freeingReturn.planifId}
                      </span>{" "}
                      ({data.evidence.freeingReturn.clientNom}, {data.evidence.freeingReturn.equipementId}).
                      Résolution préalable{" "}
                      <span className="font-[family-name:var(--font-mono)]">
                        {data.evidence.freeingReturn.resolvedId}
                      </span>{" "}
                      le {data.evidence.freeingReturn.resolvedDate} par {data.evidence.freeingReturn.resolvedTechId} avec{" "}
                      <span className="font-[family-name:var(--font-mono)]">
                        {data.evidence.freeingReturn.expectedPartRef}
                      </span>{" "}
                      : « {data.evidence.freeingReturn.resolvedNoteFr} »
                    </p>
                  </details>
                </div>

                {/* ROW 2: REGUL-VUL-107 Physical Stock */}
                <div className="px-5 py-4">
                  <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--ink)]">{t.row2Title}</p>
                      <p
                        className={`mt-0.5 text-sm ${
                          data.state.partStatus === "confirmed_in_van"
                            ? "font-medium text-[var(--workshop)]"
                            : data.state.partStatus === "missing_removed"
                              ? "font-medium text-[var(--refusal-ink)]"
                              : "text-[var(--ink-muted)]"
                        }`}
                      >
                        {data.state.partStatus === "confirmed_in_van"
                          ? "Pièce confirmée physiquement dans le camion E064"
                          : data.state.partStatus === "missing_removed"
                            ? "Pièce retirée ou absente — offre mardi impossible"
                            : "Stock théorique = 1 (novembre) — vérification physique requise"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {data.state.partStatus !== "confirmed_in_van" ? (
                        <ActionButton
                          tone="secondary"
                          aria-disabled={busy}
                          onClick={() => void dispatchAction("confirm_part_in_van")}
                        >
                          Confirmer en main
                        </ActionButton>
                      ) : null}
                      <ActionButton
                        tone="danger"
                        aria-disabled={busy}
                        onClick={() => void dispatchAction("remove_part_from_van")}
                      >
                        Retirer la pièce
                      </ActionButton>
                    </div>
                  </div>
                  <details className="mt-2.5 text-xs text-[var(--ink-subtle)]">
                    <summary className="cursor-pointer font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
                      {t.sourceLabel}
                    </summary>
                    <p className="mt-1.5 leading-relaxed">
                      Pièce{" "}
                      <span className="font-[family-name:var(--font-mono)]">
                        {data.evidence.target.partRef}
                      </span>{" "}
                      ({data.evidence.target.partLibelle}). Stock dépôts Gennevilliers ={" "}
                      {data.evidence.target.warehouseGennevilliersQty}, Vénissieux ={" "}
                      {data.evidence.target.warehouseVenissieuxQty}. Inventaire camion{" "}
                      {data.evidence.freeingReturn.techId} (nov. 2026) :{" "}
                      {data.evidence.freeingReturn.vanStockDeclaredQty} unité déclarée.
                    </p>
                  </details>
                </div>

                {/* ROW 3: Arrival & Access + 0064 Collision Guard */}
                <div className="px-5 py-4">
                  <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--ink)]">{t.row3Title}</p>
                      <p
                        className={`mt-0.5 text-sm ${
                          data.state.arrivalFeasible && data.state.accessConfirmed
                            ? "font-medium text-[var(--workshop)]"
                            : "text-[var(--ink-muted)]"
                        }`}
                      >
                        Trajet : {data.state.arrivalFeasible ? "validé" : "à valider"} · Accès
                        établissement : {data.state.accessConfirmed ? "confirmé" : "à vérifier"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!data.state.arrivalFeasible ? (
                        <ActionButton
                          tone="secondary"
                          aria-disabled={busy}
                          onClick={() => void dispatchAction("set_arrival_feasible")}
                        >
                          Valider trajet
                        </ActionButton>
                      ) : (
                        <ActionButton
                          tone="danger"
                          aria-disabled={busy}
                          onClick={() => void dispatchAction("set_arrival_infeasible")}
                        >
                          Trajet impossible
                        </ActionButton>
                      )}
                      {!data.state.accessConfirmed ? (
                        <ActionButton
                          tone="secondary"
                          aria-disabled={busy}
                          onClick={() => void dispatchAction("confirm_access")}
                        >
                          Confirmer accès
                        </ActionButton>
                      ) : (
                        <ActionButton
                          tone="danger"
                          aria-disabled={busy}
                          onClick={() => void dispatchAction("revoke_access")}
                        >
                          Révoquer accès
                        </ActionButton>
                      )}
                    </div>
                  </div>
                  <details className="mt-2.5 text-xs text-[var(--ink-subtle)]">
                    <summary className="cursor-pointer font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
                      {t.sourceGuardLabel}
                    </summary>
                    <p className="mt-1.5 leading-relaxed">
                      Validation planification requise (aucun temps de trajet dans les exports).
                      Garde-fou chevauchement vérifié :{" "}
                      <span className="font-[family-name:var(--font-mono)]">
                        {data.evidence.collisionGuard.planifId}
                      </span>{" "}
                      /{" "}
                      <span className="font-[family-name:var(--font-mono)]">
                        {data.evidence.collisionGuard.overlapPlanifId}
                      </span>{" "}
                      — {data.evidence.collisionGuard.reasonFr}
                    </p>
                  </details>
                </div>
              </div>
            </section>

            {/* TUCKED DEMO CONTROLS, TECHNICAL METADATA & AUDIT LOG */}
            <details className="border border-[var(--hairline)] bg-[var(--paper)] px-5 py-3 text-xs text-[var(--ink-muted)]">
              <summary className="cursor-pointer font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]">
                {t.toolsSummary} (v{data.state.version} · {data.events.length} événements)
              </summary>
              <div className="mt-4 space-y-4 border-t border-[var(--hairline)] pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton tone="secondary" onClick={copyLink}>
                    {copied ? t.shareCopied : t.shareBtn}
                  </ActionButton>
                  <ActionButton
                    tone="secondary"
                    aria-disabled={busy}
                    onClick={() => void handleReset()}
                  >
                    {t.resetBtn}
                  </ActionButton>
                  <span className="text-xs text-[var(--ink-subtle)]">
                    {data.storageMode === "neon_postgres"
                      ? "Persistance Neon Postgres (sync 1,5 s)"
                      : "Mode mémoire locale"}
                  </span>
                </div>

                {data.events.length > 0 ? (
                  <ul className="space-y-1.5">
                    {data.events.slice(0, 6).map((ev) => (
                      <li
                        key={ev.eventId}
                        className="border-l-2 border-[var(--hairline-strong)] pl-3 py-0.5"
                      >
                        <span className="font-semibold text-[var(--ink)] tabular-nums">
                          {ACTOR_LABELS[locale][ev.actor] ?? ev.actor} · v{ev.version}
                        </span>
                        <span className="ml-2 text-[var(--ink-muted)]">
                          {cleanJournalNote(ev.noteFr)}
                        </span>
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
