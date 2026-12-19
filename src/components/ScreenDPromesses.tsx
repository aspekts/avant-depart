"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  SUSHI_KUMO_PLAN_ID,
  isDeliverablePromise,
  isP1,
  isParisOrLyon,
  loadMetrics,
  sortPromessesCases,
  type MetricsLoadResult,
  type MetricsPayload,
  type PromesseCase,
} from "@/lib/metrics-adapter";
import type { Decision } from "@/lib/decision-view";
import { Dispatcher } from "./ui/DecisionPanel";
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
  exportPlan,
  decision,
  offline,
  locale = "fr",
}: {
  onOpenSushiKumo: () => void;
  exportPlan?: string;
  decision: Decision | null;
  offline: boolean;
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
      <header className="queue-heading">
        <h1 id="ecran-d-heading">{isEn ? "Dispatcher cases" : "Dossiers à planifier"}</h1>
        <p>{isEn ? "Check which revisits are needed. Offer freed slots without changing bookings until customers agree."
          : "Vérifiez les retours nécessaires. Proposez un créneau libéré sans déplacer la visite avant l’accord du client."}</p>
      </header>

      <section className="active-case">
        <Dispatcher pose={decision?.pose ?? "review"} />
        <div>
          <h2>{isEn ? "Review an earlier appointment" : "Avancer un rendez-vous"}</h2>
          <p className="text-sm text-[var(--ink-muted)]">Sushi Kumo · Paris · P1</p>
          <p
            role="status"
            className={
              offline || !decision
                ? "!text-[var(--ink-subtle)]"
                : decision.pose === "confirmed"
                  ? "!text-[var(--workshop)]"
                  : decision.pose === "incident"
                    ? "!text-[var(--refusal-ink)]"
                    : decision.pose === "withdrawn"
                      ? "!text-[var(--caution-ink)]"
                      : "!text-[var(--ink)]"
            }
          >
            {offline ? (isEn ? "– Status unavailable" : "– État indisponible")
              : !decision ? (isEn ? "Loading…" : "Chargement…")
              : decision.pose === "confirmed" ? (isEn ? "✓ Tuesday confirmed" : "✓ Mardi confirmé")
              : decision.pose === "incident" ? (isEn ? "! Incident · Planning needed" : "! Incident · Intervention du planning")
              : decision.pose === "offered" ? (isEn ? "→ Awaiting customer approval" : "→ En attente de l’accord client")
              : decision.pose === "withdrawn" ? (isEn ? "! Blocked · Check again" : "! Bloqué · Nouveau contrôle requis")
              : decision.pose === "awaiting-release" ? (isEn ? "→ Awaiting release by planning" : "→ En attente de libération par le planning")
              : `– ${decision.label}`}
          </p>
          {decision && !offline ? (
            <p className="mt-1 text-sm text-[var(--ink-muted)] [text-wrap:pretty]">
              {decision.pose === "confirmed"
                ? (isEn ? "Tue 1 Dec booked" : "Mar. 1er déc. réservé")
                : decision.pose === "incident"
                  ? (isEn ? "Tue 1 Dec under review" : "Mar. 1er déc. en vérification")
                  : (isEn ? "Sat 5 Dec kept" : "Sam. 5 déc. maintenu")}
              {" · "}
              {decision.owner}
            </p>
          ) : null}
        </div>
        <ActionButton tone="primary" size="large" onClick={onOpenSushiKumo} className="open-case">
          {exportPlan ? (isEn ? "Open case 0094" : "Ouvrir le dossier 0094")
            : (isEn ? "Open case" : "Ouvrir le dossier")}
        </ActionButton>
      </section>

      <details className="lyon-review" onToggle={event => {
        if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: "start" });
      }}>
        <summary>
          <span>{isEn ? "Review an archived slip with AI · Lyon" : "Vérifier un bon archivé avec l’IA · Lyon"}</span>
          <span>{isEn ? "Dispatcher checks the match · Local notes · Read-only schedule"
            : "Vous vérifiez le lien · Notes locales · Planning en lecture seule"}</span>
        </summary>
        <LyonEvidenceCard locale={locale} />
      </details>

      <div className="mt-5" aria-live="polite" aria-busy={state.status === "loading"}>
        {state.status === "loading" ? (
          <p className="text-sm text-[var(--ink-muted)]">
            {isEn ? "Loading the export…" : "Lecture de l’export…"}
          </p>
        ) : state.status === "ok" ? (
          <Queue payload={state.payload} isEn={isEn} exportPlan={exportPlan} />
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
                {isEn ? "Retry" : "Réessayer"}
              </ActionButton>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Queue({
  exportPlan,
  payload,
  isEn,
}: {
  exportPlan?: string;
  payload: MetricsPayload;
  isEn: boolean;
}) {
  const allCases = sortPromessesCases(payload.cases.filter(isParisOrLyon));
  const candidates = allCases.filter(isDeliverablePromise);
  const otherLeads = allCases.filter((c) => !isDeliverablePromise(c));
  const candidateP1Count = candidates.filter(isP1).length;
  const heroCase = candidates.find((c) => c.plan_id === SUSHI_KUMO_PLAN_ID) ?? null;
  // Pin the two Paris examples together for source comparison, preserving all export values.
  const remainingCandidates = candidates.filter((c) => c.plan_id !== SUSHI_KUMO_PLAN_ID)
    .sort((a, b) => Number(b.plan_id === "PLAN-2026-0047") - Number(a.plan_id === "PLAN-2026-0047"));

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
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--hairline-strong)] pb-2">
          <h2 className="text-base font-semibold text-[var(--ink)]">
            {isEn
              ? `Paris candidates (${candidates.length})`
              : `Pistes à Paris (${candidates.length})`}
          </h2>
          <p className="text-sm text-[var(--ink-subtle)]">
            {isEn ? "Original export · Read-only" : "Export initial · Lecture seule"}
            {heroCase ? (isEn ? " · 0094 featured above" : " · 0094 affiché ci-dessus") : ""}
          </p>
        </div>

        <ol className="divide-y divide-[var(--hairline)]">
          {remainingCandidates.map((c) => (
            <CaseRow
              key={c.plan_id}
              initiallyOpen={exportPlan === c.plan_id}
              item={c}
              isEn={isEn}
            />
          ))}
        </ol>
      </div>

      {/* SECTION 2: REMAINING LEADS (« PISTES À VÉRIFIER ») */}
      {otherLeads.length > 0 ? (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--hairline)] pb-2">
            <h2 className="text-base font-semibold text-[var(--ink)]">
              {isEn
                ? `Other leads to review (${otherLeads.length})`
                : `Autres pistes à vérifier (${otherLeads.length})`}
            </h2>
            <span className="text-xs text-[var(--ink-subtle)]">
              {isEn
                ? "already fixed, other branch van, or shared part"
                : "déjà résolues, autre agence ou pièce partagée"}
            </span>
          </div>

          <ol className="divide-y divide-[var(--hairline)]">
            {otherLeads.map((c) => (
              <CaseRow
                key={c.plan_id}
                item={c}
                isEn={isEn}
                muted
              />
            ))}
          </ol>
        </div>
      ) : null}
      {/* HEADLINE METRICS SUMMARY (9 HEADLINE / 18 INITIAL POOL / 22 OF 95 / 37.5% CALENDAR) */}
      <details className="border-b border-[var(--hairline)] pb-3 text-sm leading-relaxed text-[var(--ink-muted)]">
        <summary>{isEn ? "Export figures and methodology" : "Chiffres et méthode de l’export"}</summary>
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
          {" "}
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
      </details>

    </div>
  );
}

function CaseRow({
  item,
  isEn,
  initiallyOpen,
  muted = false,
}: {
  item: PromesseCase;
  isEn: boolean;
  initiallyOpen?: boolean;
  muted?: boolean;
}) {
  const headingId = `promesse-${item.plan_id}`;
  const reason = item.status_reason;
  const status = reason.includes("déjà notée résolue") ? (isEn ? "Repair reported" : "Résolution signalée")
    : reason.includes("transfert entre agences") ? (isEn ? "Transfer required" : "Transfert à prévoir")
    : reason.includes("arbitrage nécessaire") ? (isEn ? "Shared part" : "Pièce partagée")
    : item.van_tech ? (isEn ? "Part to verify" : "Pièce à vérifier")
    : (isEn ? "Needs review" : "À vérifier");
  return (
    <li aria-labelledby={headingId}>
      <details className="case-row" data-plan-id={item.plan_id} open={initiallyOpen}>
        <summary>
          <code id={headingId} className={muted ? "text-[var(--ink-muted)]" : undefined}>{item.plan_id}</code>
          <span>
            <strong className={muted ? "font-medium text-[var(--ink-muted)]" : "font-medium text-[var(--ink)]"}>
              {item.client}
            </strong>
            {" · "}
            {status}
          </span>
          <span className="case-priority">{item.priorite} · {isEn && item.tier === "hors contrat" ? "No contract" : item.tier}</span>
        </summary>
        <div className="case-source">
          <p><strong>{item.client}</strong> · {item.agence}</p>
          {item.part && <p><code>{item.part}</code>
            {item.van_tech && ` · ${isEn ? "van lead" : "piste camion"} ${item.van_tech}`}
          </p>}
          <p lang="fr">{item.status_reason}</p>
        </div>
      </details>
    </li>
  );
}
