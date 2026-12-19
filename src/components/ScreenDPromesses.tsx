"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  SUSHI_KUMO_PLAN_ID,
  isP1,
  isParisOrLyon,
  isPremium,
  loadMetrics,
  sortPromessesCases,
  type MetricsLoadResult,
  type MetricsPayload,
  type PromesseCase,
} from "@/lib/metrics-adapter";
import { ActionButton, PaperSheet, StatusCallout } from "./ui/Primitives";

type ViewState = { status: "loading" } | MetricsLoadResult;

const dateFmt = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});
const pctFmt = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 });

export function ScreenDPromesses({ onOpenSushiKumo }: { onOpenSushiKumo: () => void }) {
  const [state, setState] = useState<ViewState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    loadMetrics(undefined, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setState(result);
      })
      .catch(() => {
        /* aborted on unmount or retry: nothing to show */
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return (
    <PaperSheet aria-labelledby="ecran-d-heading" className="mx-auto w-full max-w-3xl px-4 sm:px-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-subtle)]">
            Écran D · Paris et Lyon
          </p>
          <h2 id="ecran-d-heading" className="mt-1 text-xl font-bold text-[var(--ink)] text-balance">
            Promesses à rattraper
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-muted)]">
            Dossiers où la promesse faite au client risque de ne pas être tenue. Premium P1 en
            tête&nbsp;; chaque ligne attend une revue manuelle.
          </p>
        </div>
        <ActionButton tone="primary" onClick={onOpenSushiKumo} className="w-full shrink-0 sm:w-auto">
          Ouvrir Sushi Kumo ({SUSHI_KUMO_PLAN_ID})
        </ActionButton>
      </header>

      <div className="mt-5" aria-live="polite" aria-busy={state.status === "loading"}>
        {state.status === "loading" ? (
          <p className="text-sm text-[var(--ink-muted)]">Lecture de metrics.json…</p>
        ) : state.status === "ok" ? (
          <Queue payload={state.payload} />
        ) : (
          <div className="flex flex-col gap-3">
            <StatusCallout
              role="alert"
              tone={state.status === "invalid" ? "refusal" : "caution"}
              title={
                state.status === "invalid"
                  ? "Export illisible : aucun chiffre affiché"
                  : "Export non disponible : aucun chiffre affiché"
              }
            >
              {state.reasonFr} La file reste vide plutôt que d’afficher des chiffres non vérifiés.
            </StatusCallout>
            <div>
              <ActionButton tone="secondary" onClick={retry}>
                Relire metrics.json
              </ActionButton>
            </div>
          </div>
        )}
      </div>
    </PaperSheet>
  );
}

function Queue({ payload }: { payload: MetricsPayload }) {
  const queue = sortPromessesCases(payload.cases.filter(isParisOrLyon));
  const generated = new Date(payload.generated_at);
  const rateBasisFr =
    payload.premium_p1_4h_rate_basis === "working_hours" ? "heures ouvrées" : "heures calendaires";

  return (
    <>
      <p className="text-xs text-[var(--ink-subtle)]">
        Export du{" "}
        <time dateTime={payload.generated_at} className="tabular-nums">
          {dateFmt.format(generated)}
        </time>
      </p>

      <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
        <span className="font-semibold text-[var(--ink)] tabular-nums">
          {payload.premium_p1_count}
        </span>{" "}
        dossiers Premium P1
        {payload.premium_p1_4h_rate !== null ? (
          <>
            , dont{" "}
            <span className="font-semibold text-[var(--ink)] tabular-nums">
              {pctFmt.format(payload.premium_p1_4h_rate)}
            </span>{" "}
            traités en moins de 4&nbsp;h ({rateBasisFr})
          </>
        ) : (
          <> (taux 4&nbsp;h non calculé par l’export)</>
        )}
        .{" "}
        <span className="font-semibold text-[var(--ink)] tabular-nums">
          {payload.waiting_parts_total}
        </span>{" "}
        en attente de pièce, dont{" "}
        <span className="font-semibold text-[var(--ink)] tabular-nums">
          {payload.waiting_parts_in_other_van}
        </span>{" "}
        pistes pièces à vérifier dans un autre camion (pas des visites livrables).{" "}
        <span className="font-semibold text-[var(--ink)] tabular-nums">
          {payload.ghost_returns_total}
        </span>{" "}
        retours fantômes (
        <span className="tabular-nums">{payload.ghost_returns_strict}</span> stricts,{" "}
        <span className="tabular-nums">{payload.ghost_returns_free}</span> gratuits).
      </p>

      <h3 className="mt-6 flex items-baseline justify-between gap-3 border-b border-[var(--hairline-strong)] pb-2 text-sm font-bold text-[var(--ink)]">
        <span>File de revue</span>
        <span className="font-normal text-[var(--ink-muted)] tabular-nums">
          {queue.length} {queue.length > 1 ? "dossiers" : "dossier"}
        </span>
      </h3>

      {queue.length === 0 ? (
        <p className="py-4 text-sm text-[var(--ink-muted)]">
          L’export ne contient aucun dossier Paris ou Lyon à revoir.
        </p>
      ) : (
        <ol className="divide-y divide-[var(--hairline)]">
          {queue.map((c, i) => (
            <CaseRow key={c.plan_id} item={c} position={i + 1} />
          ))}
        </ol>
      )}
    </>
  );
}

function CaseRow({ item, position }: { item: PromesseCase; position: number }) {
  const urgent = isPremium(item) && isP1(item);
  const hero = item.plan_id === SUSHI_KUMO_PLAN_ID;
  const headingId = `promesse-${item.plan_id}`;

  return (
    <li
      aria-labelledby={headingId}
      className={`py-4 ${urgent ? "border-l-2 border-l-[var(--workshop)] pl-3" : "pl-[14px]"}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="w-6 shrink-0 text-xs text-[var(--ink-subtle)] tabular-nums" aria-hidden="true">
          {position}.
        </span>
        <h4 id={headingId} className="min-w-0 flex-1 text-base font-semibold text-[var(--ink)] break-words">
          {item.client}
        </h4>
        <span className="font-[family-name:var(--font-mono)] text-xs text-[var(--ink-muted)] tabular-nums">
          {item.plan_id}
        </span>
      </div>

      <p className="mt-1 text-sm text-[var(--ink-muted)]">
        {item.agence} · <span className={urgent ? "font-semibold text-[var(--ink)]" : ""}>{item.tier}</span>{" "}
        · <span className={urgent ? "font-semibold text-[var(--ink)]" : ""}>{item.priorite}</span>
        {hero ? <> · dossier ouvert par le bouton ci-dessus</> : null}
      </p>

      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="text-[var(--ink-subtle)]">Pièce attendue</dt>
        <dd className="text-[var(--ink)] break-words">{item.part ?? "Non renseignée dans l’export"}</dd>

        <dt className="text-[var(--ink-subtle)]">Piste camion</dt>
        <dd className="text-[var(--ink)] break-words">
          {item.van_tech ? (
            <>
              {item.van_tech}{" "}
              <span className="text-[var(--caution-ink)]">— non confirmée, à vérifier avec le technicien</span>
            </>
          ) : (
            <span className="text-[var(--ink-muted)]">Aucune piste</span>
          )}
        </dd>

        <dt className="text-[var(--ink-subtle)]">Motif de revue manuelle</dt>
        <dd className="text-[var(--ink)] leading-relaxed break-words">{item.status_reason}</dd>
      </dl>
    </li>
  );
}
