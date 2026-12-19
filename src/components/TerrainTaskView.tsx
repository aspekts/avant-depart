"use client";

import React, { useId, useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteAction, ContinuiteState } from "@/lib/continuite-engine";

interface TerrainTaskViewProps {
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  busy: boolean;
  onAction: (action: ContinuiteAction) => void;
}

function withoutYear(label: string): string {
  return label.replace(/\s\d{4}$/, "");
}

type Tone = "primary" | "secondary" | "quiet";

function FieldButton({
  tone,
  busy,
  onClick,
  children,
}: {
  tone: Tone;
  busy: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const styles: Record<Tone, string> = {
    primary:
      "min-h-[56px] w-full border-[var(--workshop)] bg-[var(--workshop)] text-base text-[var(--ink-on-workshop)] hover:bg-[var(--workshop-hover)]",
    secondary:
      "min-h-[56px] w-full border-[var(--hairline-strong)] bg-[var(--sheet)] text-base text-[var(--ink)] hover:bg-[var(--inset)]",
    quiet:
      "min-h-[44px] border-transparent bg-transparent px-0 text-sm text-[var(--ink-muted)] underline decoration-[var(--hairline-strong)] underline-offset-4 hover:text-[var(--ink)]",
  };
  return (
    <button
      type="button"
      onClick={() => {
        if (!busy) onClick();
      }}
      aria-disabled={busy}
      className={`flex items-center justify-center rounded-[4px] border px-4 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workshop)] ${
        busy ? "cursor-progress opacity-60" : ""
      } ${styles[tone]}`}
    >
      {children}
    </button>
  );
}

/** A row of recorded fact inside a task: label left, value right. */
function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[var(--hairline)] py-2 text-sm last:border-b-0">
      <dt className="text-[var(--ink-muted)]">{label}</dt>
      <dd
        className={`text-right font-medium text-[var(--ink)] tabular-nums ${
          mono ? "font-[family-name:var(--font-mono)]" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

type TaskPhase = "active" | "waiting" | "done";

/** Numbered task block. Only the active one carries decision controls. */
function TaskBlock({
  index,
  title,
  reference,
  phase,
  outcome,
  outcomeTone = "workshop",
  children,
}: {
  index: number;
  title: string;
  reference: string;
  phase: TaskPhase;
  outcome?: string;
  outcomeTone?: "workshop" | "caution";
  children?: React.ReactNode;
}) {
  const headingId = useId();
  const marker =
    phase === "done"
      ? "border-[var(--workshop)] bg-[var(--workshop)] text-[var(--ink-on-workshop)]"
      : phase === "active"
        ? "border-[var(--ink)] text-[var(--ink)]"
        : "border-[var(--hairline-strong)] text-[var(--ink-subtle)]";
  return (
    <section
      aria-labelledby={headingId}
      aria-current={phase === "active" ? "step" : undefined}
      className="border-b border-[var(--hairline)] px-5 py-5 last:border-b-0"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border text-sm font-bold tabular-nums ${marker}`}
        >
          {phase === "done" ? "✓" : index}
        </span>
        <div className="min-w-0 flex-1">
          <h3
            id={headingId}
            className={`text-base font-bold leading-snug ${
              phase === "waiting" ? "text-[var(--ink-subtle)]" : "text-[var(--ink)]"
            }`}
          >
            {title}
          </h3>
          <p className="mt-0.5 font-[family-name:var(--font-mono)] text-xs tabular-nums text-[var(--ink-subtle)]">
            {reference}
          </p>
          {outcome ? (
            <p
              className={`mt-2 text-sm font-semibold ${
                outcomeTone === "caution" ? "text-[var(--caution-ink)]" : "text-[var(--workshop)]"
              }`}
            >
              {outcome}
            </p>
          ) : null}
          {phase === "waiting" ? (
            <p className="mt-2 text-sm text-[var(--ink-subtle)]">À faire après la vérification 1.</p>
          ) : null}
        </div>
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

/**
 * Émilie Breton's phone (390px first). Her two real field checks, one at a
 * time, each with one obvious primary answer. Nothing here offers the
 * customer anything: she reports, dispatch decides.
 */
export function TerrainTaskView({ evidence, state, busy, onAction }: TerrainTaskViewProps) {
  const { target, freeingReturn } = evidence;
  const headingId = useId();
  const [unknownNoted, setUnknownNoted] = useState(false);

  const returnDone = state.source0045Status !== "review_and_keep";
  const partDone = state.partStatus !== "unconfirmed";
  const doneCount = Number(returnDone) + Number(partDone);
  const allDone = returnDone && partDone;

  const returnPhase: TaskPhase = returnDone ? "done" : "active";
  const partPhase: TaskPhase = partDone ? "done" : returnDone ? "active" : "waiting";

  const returnOutcome: Record<ContinuiteState["source0045Status"], string | undefined> = {
    review_and_keep: undefined,
    tech_confirmed_resolved: "Résolu, confirmé par vous · en attente de libération par la planification",
    released: "Résolu · retour libéré par la planification",
    recurrence_keep: "Récidive signalée · vous restez sur ce retour mardi",
  };
  const partOutcome: Record<ContinuiteState["partStatus"], string | undefined> = {
    unconfirmed: undefined,
    confirmed_in_van: "Pièce en main, dans le camion",
    missing_removed: "Pièce absente du camion · signalée",
  };

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={busy}
      className="w-full max-w-[420px] rounded-[6px] border border-[var(--hairline)] bg-[var(--sheet)]"
    >
      <header className="border-b border-[var(--hairline)] px-5 pb-4 pt-5">
        <p className="text-sm text-[var(--ink-muted)]">{freeingReturn.techNom}</p>
        <h2 id={headingId} className="mt-1 text-xl font-bold tracking-tight text-[var(--ink)]">
          Vérifications terrain
        </h2>
        <p className="mt-1 flex items-baseline justify-between gap-3 text-sm text-[var(--ink-muted)]">
          <span>{withoutYear(freeingReturn.dateLabelFr)}</span>
          <span className="tabular-nums" aria-label={`${doneCount} vérifications sur 2 faites`}>
            {doneCount}&nbsp;/&nbsp;2
          </span>
        </p>
      </header>

      <div aria-live="polite">
        {allDone ? (
          <div
            role="status"
            className="border-b border-[var(--workshop-border)] bg-[var(--workshop-wash)] px-5 py-4 text-sm leading-relaxed"
          >
            <p className="font-semibold text-[var(--workshop)]">
              Vérifications terrain terminées — la planification prend le relais
            </p>
            <p className="mt-1 text-[var(--ink-muted)]">
              Vous n&apos;avez rien d&apos;autre à faire. Aucun client n&apos;est prévenu depuis
              cet écran&nbsp;: la planification décide et vous recontacte si votre tournée change.
            </p>
          </div>
        ) : null}
      </div>

      {/* 1 · Retour Collectivia */}
      <TaskBlock
        index={1}
        title={`Retour ${freeingReturn.clientNom}`}
        reference={freeingReturn.slotFr}
        phase={returnPhase}
        outcome={returnOutcome[state.source0045Status]}
        outcomeTone={state.source0045Status === "recurrence_keep" ? "caution" : "workshop"}
      >
        {returnPhase === "active" ? (
          <>
            <p className="text-sm leading-relaxed text-[var(--ink)]">
              La panne a été réparée le{" "}
              <span className="tabular-nums">{freeingReturn.resolvedDate.slice(0, 10).split("-").reverse().join("/")}</span>
              . Le problème est-il toujours résolu chez le client&nbsp;?
            </p>
            <details className="group mt-3 rounded-[4px] border border-[var(--hairline)] bg-[var(--paper)]">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden">
                Preuve de la réparation
                <span aria-hidden="true" className="text-[var(--ink-subtle)] transition-transform group-open:rotate-90">
                  ›
                </span>
              </summary>
              <dl className="border-t border-[var(--hairline)] px-3 py-1">
                <Fact label="Dossier retour" value={freeingReturn.planifId} mono />
                <Fact label="Intervention" value={freeingReturn.resolvedId} mono />
                <Fact label="Date" value={freeingReturn.resolvedDate} mono />
                <Fact label="Technicien" value={freeingReturn.resolvedTechId} mono />
                <Fact label="Pièce posée" value={freeingReturn.expectedPartRef} mono />
              </dl>
              <p className="border-t border-[var(--hairline)] px-3 py-2.5 text-sm leading-relaxed text-[var(--ink-muted)]">
                «&nbsp;{freeingReturn.resolvedNoteFr}&nbsp;»
              </p>
            </details>
            <div className="mt-4 grid gap-2.5">
              <FieldButton
                tone="secondary"
                busy={busy}
                onClick={() => {
                  setUnknownNoted(false);
                  onAction("confirm_0045_resolved");
                }}
              >
                {busy ? "Enregistrement…" : "Toujours résolu"}
              </FieldButton>
              <FieldButton
                tone="secondary"
                busy={busy}
                onClick={() => {
                  setUnknownNoted(false);
                  onAction("recurrence_0045");
                }}
              >
                Récidive constatée
              </FieldButton>
              <FieldButton
                tone="secondary"
                busy={busy}
                onClick={() => setUnknownNoted(true)}
              >
                Je ne sais pas
              </FieldButton>
            </div>
            {unknownNoted ? (
              <p
                role="status"
                className="mt-3 rounded-[4px] border border-[var(--caution-border)] bg-[var(--caution-bg)] px-3 py-2.5 text-sm leading-snug text-[var(--caution-ink)]"
              >
                Sans confirmation, votre retour chez Collectivia reste maintenu et la relève de
                mardi n&apos;est pas proposée.
              </p>
            ) : null}
            <p className="mt-3 text-xs leading-relaxed text-[var(--ink-subtle)]">
              «&nbsp;Toujours résolu&nbsp;» ne libère pas votre créneau&nbsp;: la planification
              décide ensuite.
            </p>
          </>
        ) : state.source0045Status !== "recurrence_keep" ? (
          <FieldButton tone="quiet" busy={busy} onClick={() => onAction("recurrence_0045")}>
            Signaler une récidive
          </FieldButton>
        ) : null}
      </TaskBlock>

      {/* 2 · Pièce REGUL-VUL-107 */}
      <TaskBlock
        index={2}
        title="Pièce dans votre camion"
        reference={`${target.partRef} · pour ${target.planifId}`}
        phase={partPhase}
        outcome={partOutcome[state.partStatus]}
        outcomeTone={state.partStatus === "missing_removed" ? "caution" : "workshop"}
      >
        {partPhase === "active" ? (
          <>
            <p className="text-sm leading-relaxed text-[var(--ink)]">
              Ouvrez le camion et vérifiez que vous avez la pièce en main.
            </p>
            <dl className="mt-3 rounded-[4px] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-1">
              <Fact label="Pièce" value={target.partLibelle} />
              <Fact label="Stock déclaré camion" value={String(freeingReturn.vanStockDeclaredQty)} />
              <Fact
                label="Dépôts"
                value={`${target.warehouseGennevilliersQty + target.warehouseVenissieuxQty}`}
              />
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-subtle)]">
              Aucune pièce en dépôt&nbsp;: le stock déclaré ne suffit pas, seule votre
              vérification compte.
            </p>
            <div className="mt-4 grid gap-2.5">
              <FieldButton tone="primary" busy={busy} onClick={() => onAction("confirm_part_in_van")}>
                {busy ? "Enregistrement…" : "J'ai la pièce en main"}
              </FieldButton>
              <FieldButton tone="secondary" busy={busy} onClick={() => onAction("remove_part_from_van")}>
                Pièce absente
              </FieldButton>
            </div>
          </>
        ) : partPhase === "done" && state.partStatus === "confirmed_in_van" ? (
          <FieldButton tone="quiet" busy={busy} onClick={() => onAction("remove_part_from_van")}>
            La pièce n&apos;est plus dans le camion
          </FieldButton>
        ) : null}
      </TaskBlock>

      <footer className="border-t border-[var(--hairline)] px-5 py-3 text-xs leading-relaxed text-[var(--ink-subtle)]">
        Session d&apos;essai · version <span className="tabular-nums">{state.version}</span>
      </footer>
    </section>
  );
}
