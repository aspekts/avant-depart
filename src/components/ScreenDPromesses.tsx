"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  SUSHI_KUMO_PLAN_ID,
  isDeliverablePromise,
  isP1,
  isParisOrLyon,
  isPremium,
  loadMetrics,
  sortPromessesCases,
  type MetricsLoadResult,
  type MetricsPayload,
  type PromesseCase,
} from "@/lib/metrics-adapter";
import { LyonEvidenceCard } from "./LyonEvidenceCard";
import { ActionButton, StatusCallout } from "./ui/Primitives";

type ViewState = { status: "loading" } | MetricsLoadResult;

const dateFmtFr = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

const dateFmtEn = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

const pctFmtFr = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const pctFmtEn = new Intl.NumberFormat("en-GB", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function ScreenDPromesses({
  onOpenSushiKumo,
  locale = "fr",
}: {
  onOpenSushiKumo: () => void;
  locale?: "fr" | "en";
}) {
  const [state, setState] = useState<ViewState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const isEn = locale === "en";

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    loadMetrics(undefined, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setState(result);
      })
      .catch(() => {
        /* aborted on unmount or retry */
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return (
    <section aria-labelledby="ecran-d-heading" className="w-full pb-6">
      <header className="flex flex-col gap-3 border-b border-[var(--hairline)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-subtle)] uppercase">
            {isEn ? "Paris & Lyon · Review queue" : "Paris et Lyon · File de revue"}
          </p>
          <h2
            id="ecran-d-heading"
            className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl"
          >
            {isEn ? "Promises to recover" : "Promesses à rattraper"}
          </h2>
          <p className="mt-1 text-sm leading-snug text-[var(--ink-muted)]">
            {isEn
              ? "Each case requires physical part verification, slot release, travel and site access before any customer offer."
              : "Chaque dossier exige confirmation physique de la pièce, libération du créneau, trajet et accès avant toute proposition."}
          </p>
        </div>
        <ActionButton
          tone="primary"
          size="large"
          onClick={onOpenSushiKumo}
          className="w-full shrink-0 sm:w-auto"
        >
          {isEn
            ? `Open Sushi Kumo (${SUSHI_KUMO_PLAN_ID})`
            : `Ouvrir Sushi Kumo (${SUSHI_KUMO_PLAN_ID})`}
        </ActionButton>
      </header>

      <div className="mt-5" aria-live="polite" aria-busy={state.status === "loading"}>
        {state.status === "loading" ? (
          <p className="text-sm text-[var(--ink-muted)]">
            {isEn ? "Loading metrics.json…" : "Lecture de metrics.json…"}
          </p>
        ) : state.status === "ok" ? (
          <Queue payload={state.payload} isEn={isEn} onOpenSushiKumo={onOpenSushiKumo} />
        ) : (
          <div className="flex flex-col gap-3">
            <StatusCallout
              role="alert"
              tone={state.status === "invalid" ? "refusal" : "caution"}
              title={
                state.status === "invalid"
                  ? isEn
                    ? "Unreadable export: no counts displayed"
                    : "Export illisible : aucun chiffre affiché"
                  : isEn
                    ? "Export unavailable: no counts displayed"
                    : "Export non disponible : aucun chiffre affiché"
              }
            >
              {state.reasonFr}{" "}
              {isEn
                ? "The queue stays empty rather than showing unverified numbers."
                : "La file reste vide plutôt que d’afficher des chiffres non vérifiés."}
            </StatusCallout>
            <div>
              <ActionButton tone="secondary" onClick={retry}>
                {isEn ? "Retry metrics.json" : "Relire metrics.json"}
              </ActionButton>
            </div>
          </div>
        )}
      </div>

      <LyonEvidenceCard locale={locale} />
    </section>
  );
}

function Queue({
  payload,
  isEn,
  onOpenSushiKumo,
}: {
  payload: MetricsPayload;
  isEn: boolean;
  onOpenSushiKumo: () => void;
}) {
  const allCases = sortPromessesCases(payload.cases.filter(isParisOrLyon));
  const candidates = allCases.filter(isDeliverablePromise);
  const otherLeads = allCases.filter((c) => !isDeliverablePromise(c));
  const candidateP1Count = candidates.filter(isP1).length;
  const heroCase = candidates.find((c) => c.plan_id === SUSHI_KUMO_PLAN_ID) ?? null;
  const remainingCandidates = candidates.filter((c) => c.plan_id !== SUSHI_KUMO_PLAN_ID);

  const generated = new Date(payload.generated_at);
  const formattedDate = (isEn ? dateFmtEn : dateFmtFr).format(generated);
  const formattedPct =
    payload.premium_p1_4h_rate !== null
      ? (isEn ? pctFmtEn : pctFmtFr).format(payload.premium_p1_4h_rate)
      : null;
  const rateBasisLabel =
    payload.premium_p1_4h_rate_basis === "working_hours"
      ? isEn
        ? "working hours"
        : "heures ouvrées"
      : isEn
        ? "calendar hours"
        : "heures calendaires";

  const headlineCount = payload.deliverable_promises ?? candidates.length;

  return (
    <div className="space-y-6">
      {/* PINNED HERO CASE ABOVE THE FOLD (SUSHI KUMO PLAN-2026-0094) */}
      {heroCase ? (
        <div className="rounded-[6px] border border-[var(--workshop-border)] bg-[var(--workshop-wash)] px-4 py-3.5 sm:px-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-[var(--workshop)] px-2 py-0.5 text-[11px] font-semibold text-[var(--paper)]">
                  {isEn ? "Demo hero · P1 Premium" : "Cas pilote · P1 Premium"}
                </span>
                <span className="font-[family-name:var(--font-mono)] font-semibold text-[var(--ink)]">
                  {heroCase.plan_id}
                </span>
                <span className="text-[var(--ink-muted)]">{heroCase.agence}</span>
                {heroCase.part ? (
                  <span className="font-[family-name:var(--font-mono)] text-[var(--ink-muted)]">
                    {heroCase.part}
                    {heroCase.van_tech ? ` · ${heroCase.van_tech}` : ""}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 font-display text-base font-bold text-[var(--ink)]">
                {heroCase.client}
              </p>
              <p className="mt-0.5 text-xs leading-snug text-[var(--ink-muted)]">
                {heroCase.status_reason}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSushiKumo}
              className="pressable shrink-0 self-start rounded-[5px] border border-[var(--workshop)] bg-[var(--sheet)] px-3.5 py-2 text-xs font-semibold text-[var(--workshop)] hover:bg-[var(--workshop)] hover:text-[var(--paper)] sm:self-center"
            >
              {isEn ? "Open case →" : "Ouvrir le dossier →"}
            </button>
          </div>
        </div>
      ) : null}

      {/* HEADLINE METRICS SUMMARY (9 HEADLINE / 18 INITIAL POOL / 22 OF 95 / 37.5% CALENDAR) */}
      <div className="border-y border-[var(--hairline)] py-3.5 text-sm leading-relaxed text-[var(--ink-muted)]">
        <p className="text-[11px] font-medium text-[var(--ink-subtle)]">
          {isEn ? "Snapshot export" : "Export du"}{" "}
          <time dateTime={payload.generated_at} className="tabular-nums">
            {formattedDate}
          </time>{" "}
          · {isEn ? "read-only offline DuckDB computation" : "calcul hors ligne DuckDB en lecture seule"}
        </p>

        <p className="mt-2">
          <strong className="font-semibold text-[var(--ink)] tabular-nums">
            {headlineCount} {isEn ? "Paris candidates" : "candidats Paris"}
          </strong>{" "}
          ({candidateP1Count} P1,{" "}
          {isEn ? "incl. Sushi Kumo" : "dont Sushi Kumo"} —{" "}
          {isEn ? "not yet confirmed visits" : "pas des visites garanties"})
          {" · "}
          {isEn ? "from an initial pool of" : "sur un vivier initial de"}{" "}
          <span className="font-medium text-[var(--ink)] tabular-nums">
            {payload.waiting_parts_in_other_van}
          </span>{" "}
          {isEn ? "van-stock leads out of" : "pistes camion sur"}{" "}
          <span className="tabular-nums">{payload.waiting_parts_total}</span>{" "}
          {isEn ? "waiting for parts" : "en attente de pièce"}.
        </p>

        <p className="mt-1.5">
          <strong className="font-semibold text-[var(--ink)] tabular-nums">
            {payload.planned_returns_total !== null
              ? isEn
                ? `${payload.ghost_returns_strict} of ${payload.planned_returns_total} planned returns`
                : `${payload.ghost_returns_strict} des ${payload.planned_returns_total} retours planifiés`
              : isEn
                ? `${payload.ghost_returns_strict} strict returns`
                : `${payload.ghost_returns_strict} retours stricts`}
          </strong>{" "}
          {isEn ? "with strict prior repair proof" : "avec preuve stricte de réparation antérieure"} (
          <span className="font-medium text-[var(--ink)] tabular-nums">
            {payload.ghost_returns_free}
          </span>{" "}
          {isEn ? "releasable slots" : "créneaux libérables"}).{" "}
          {formattedPct !== null ? (
            <>
              <span className="font-medium text-[var(--ink)] tabular-nums">
                {payload.premium_p1_count}
              </span>{" "}
              {isEn ? "Premium P1 visits:" : "visites Premium P1 :"}{" "}
              <strong className="font-semibold text-[var(--ink)] tabular-nums">
                {formattedPct}
              </strong>{" "}
              {isEn ? `under 4h (${rateBasisLabel})` : `en moins de 4 h (${rateBasisLabel})`}.
            </>
          ) : null}
        </p>
      </div>

      {/* SECTION 1: THE 9 PARIS CANDIDATES FIRST */}
      <div>
        <div className="flex items-baseline justify-between gap-3 border-b border-[var(--hairline-strong)] pb-2">
          <h3 className="text-xs font-semibold tracking-wide text-[var(--ink)] uppercase">
            {isEn
              ? `Priority Paris candidates (${candidates.length})`
              : `Candidats Paris à vérifier en priorité (${candidates.length})`}
          </h3>
          <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-subtle)]">
            {isEn ? "physical check required" : "vérification terrain requise"}
          </span>
        </div>

        <ol className="divide-y divide-[var(--hairline)]">
          {heroCase ? (
            <CaseRow
              item={heroCase}
              position={1}
              isEn={isEn}
              badgeLabel={isEn ? "Hero" : "Pilote"}
              onOpen={onOpenSushiKumo}
            />
          ) : null}
          {remainingCandidates.map((c, idx) => (
            <CaseRow
              key={c.plan_id}
              item={c}
              position={heroCase ? idx + 2 : idx + 1}
              isEn={isEn}
            />
          ))}
        </ol>
      </div>

      {/* SECTION 2: REMAINING LEADS (« PISTES À VÉRIFIER ») */}
      {otherLeads.length > 0 ? (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--hairline)] pb-2">
            <h3 className="text-xs font-semibold tracking-wide text-[var(--ink-subtle)] uppercase">
              {isEn
                ? `Other leads to review (${otherLeads.length})`
                : `Autres pistes à vérifier (${otherLeads.length})`}
            </h3>
            <span className="text-[11px] text-[var(--ink-subtle)]">
              {isEn
                ? "already fixed, other branch van, or shared part"
                : "déjà résolues, autre agence ou pièce partagée"}
            </span>
          </div>

          <ol className="divide-y divide-[var(--hairline)]">
            {otherLeads.map((c, idx) => (
              <CaseRow
                key={c.plan_id}
                item={c}
                position={candidates.length + idx + 1}
                isEn={isEn}
                muted
              />
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

function CaseRow({
  item,
  position,
  isEn,
  badgeLabel,
  muted = false,
  onOpen,
}: {
  item: PromesseCase;
  position: number;
  isEn: boolean;
  badgeLabel?: string;
  muted?: boolean;
  onOpen?: () => void;
}) {
  const urgent = !muted && isPremium(item) && isP1(item);
  const headingId = `promesse-${item.plan_id}`;

  return (
    <li
      aria-labelledby={headingId}
      className={`py-3.5 ${urgent ? "border-l-2 border-l-[var(--workshop)] pl-3" : "pl-3.5"}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span
            className="font-[family-name:var(--font-mono)] text-xs text-[var(--ink-subtle)] tabular-nums"
            aria-hidden="true"
          >
            {String(position).padStart(2, "0")}
          </span>
          <h4
            id={headingId}
            className={`text-sm font-semibold break-words ${
              muted ? "text-[var(--ink-muted)]" : "text-[var(--ink)]"
            }`}
          >
            {item.client}
          </h4>
          {badgeLabel ? (
            <span className="rounded bg-[var(--workshop-wash)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--workshop)] uppercase">
              {badgeLabel}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--ink-subtle)]">
          <span className="font-[family-name:var(--font-mono)] text-[var(--ink-muted)]">
            {item.plan_id}
          </span>
          <span>{item.agence}</span>
          <span className="font-semibold text-[var(--ink)]">{item.priorite}</span>
          <span>{item.tier}</span>
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="font-semibold text-[var(--workshop)] underline underline-offset-4 hover:text-[var(--workshop-hover)]"
            >
              {isEn ? "Open" : "Ouvrir"}
            </button>
          ) : null}
        </div>
      </div>

      {item.part ? (
        <p className="mt-1 font-[family-name:var(--font-mono)] text-xs text-[var(--ink-subtle)]">
          {item.part}
          {item.van_tech
            ? ` · ${isEn ? "van lead" : "piste camion"} ${item.van_tech}`
            : ""}
        </p>
      ) : null}

      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">{item.status_reason}</p>
    </li>
  );
}
