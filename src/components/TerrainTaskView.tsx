"use client";

import React, { useId, useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteAction, ContinuiteState } from "@/lib/continuite-engine";

interface TerrainTaskViewProps {
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  locale?: "fr" | "en";
  busy: boolean;
  onAction: (action: ContinuiteAction) => void;
  onOpenList?: () => void;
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
      className={`pressable flex items-center justify-center rounded-[5px] border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workshop)] ${
        busy ? "cursor-progress opacity-60" : ""
      } ${styles[tone]}`}
    >
      {children}
    </button>
  );
}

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

function TaskBlock({
  index,
  title,
  reference,
  phase,
  waitingLabel,
  outcome,
  outcomeTone = "workshop",
  children,
}: {
  index: number;
  title: string;
  reference: string;
  phase: TaskPhase;
  waitingLabel: string;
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
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums ${marker}`}
        >
          {phase === "done" ? "✓" : `0${index}`}
        </span>
        <div className="min-w-0 flex-1">
          <h3
            id={headingId}
            className={`font-display text-base font-bold leading-snug ${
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
            <p className="mt-2 text-sm text-[var(--ink-subtle)]">{waitingLabel}</p>
          ) : null}
        </div>
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

/**
 * Paper work-ticket view for Émilie Breton (390px first).
 * One real eligible intervention ticket at a time — no fake jobs, no swipe-to-approve.
 * Technician reports; planning decides.
 */
export function TerrainTaskView({
  evidence,
  state,
  locale = "fr",
  busy,
  onAction,
  onOpenList,
}: TerrainTaskViewProps) {
  const { target, freeingReturn } = evidence;
  const headingId = useId();
  const [unknownNoted, setUnknownNoted] = useState(false);
  const isEn = locale === "en";

  const returnDone = state.source0045Status !== "review_and_keep";
  const partDone = state.partStatus !== "unconfirmed";
  const doneCount = Number(returnDone) + Number(partDone);
  const allDone = returnDone && partDone;

  const returnPhase: TaskPhase = returnDone ? "done" : "active";
  const partPhase: TaskPhase = partDone ? "done" : returnDone ? "active" : "waiting";

  const ticketStatus = allDone
    ? isEn
      ? "Completed · 2/2"
      : "Terminé · 2/2"
    : state.source0045Status === "recurrence_keep"
      ? isEn
        ? "Recurrence reported"
        : "Récidive signalée"
      : returnDone
        ? isEn
          ? "Part check pending · 1/2"
          : "Contrôle pièce · 1/2"
        : isEn
          ? "To verify · 0/2"
          : "À vérifier · 0/2";

  const returnOutcome: Record<ContinuiteState["source0045Status"], string | undefined> = {
    review_and_keep: undefined,
    tech_confirmed_resolved: isEn
      ? "Confirmed resolved by you · awaiting planning release"
      : "Résolu, confirmé par vous · en attente de libération par la planification",
    released: isEn
      ? "Resolved · prior return released by planning"
      : "Résolu · retour libéré par la planification",
    recurrence_keep: isEn
      ? "Recurrence reported · you stay on this Tuesday visit"
      : "Récidive signalée · vous restez sur ce retour mardi",
  };

  const partOutcome: Record<ContinuiteState["partStatus"], string | undefined> = {
    unconfirmed: undefined,
    confirmed_in_van: isEn ? "Part confirmed in hand in van" : "Pièce en main, dans le camion",
    missing_removed: isEn
      ? "Part missing from van · reported"
      : "Pièce absente du camion · signalée",
  };

  const resolvedDateDisplay = freeingReturn.resolvedDate
    .slice(0, 10)
    .split("-")
    .reverse()
    .join("/");

  return (
    <article
      aria-labelledby={headingId}
      aria-busy={busy}
      className="w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--sheet)] shadow-[0_1px_3px_rgba(18,22,20,0.06)]"
    >
      {/* PAPER WORK-TICKET STUB HEADER (dashed perforation line) */}
      <header className="border-b border-dashed border-[var(--hairline-strong)] bg-[var(--paper)] px-5 pb-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-[family-name:var(--font-mono)] text-[11px] font-semibold tracking-wider text-[var(--ink-subtle)] uppercase">
            {isEn ? "Work ticket · 1 / 1" : "Bon d’intervention · 1 / 1"}
          </p>
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              allDone
                ? "bg-[var(--workshop-wash)] text-[var(--workshop)]"
                : state.source0045Status === "recurrence_keep"
                  ? "bg-[var(--caution-bg)] text-[var(--caution-ink)]"
                  : "bg-[var(--inset)] text-[var(--ink)]"
            }`}
          >
            {ticketStatus}
          </span>
        </div>

        <h2
          id={headingId}
          className="mt-2 font-display text-xl font-bold tracking-tight text-[var(--ink)]"
        >
          {freeingReturn.clientNom}
        </h2>

        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)]">
          <p className="font-[family-name:var(--font-mono)] tabular-nums">
            {isEn ? "Tue 1 Dec" : "Mar. 1er déc."} · {freeingReturn.slotFr}
          </p>
          <p>{freeingReturn.techNom}</p>
        </div>

        {onOpenList ? (
          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--hairline)] pt-2 text-xs">
            <span className="text-[var(--ink-subtle)]">
              {isEn
                ? "1 eligible return to verify"
                : "1 retour éligible à vérifier"}
            </span>
            <button
              type="button"
              onClick={onOpenList}
              className="font-medium text-[var(--workshop)] underline underline-offset-4 hover:text-[var(--workshop-hover)]"
            >
              {isEn ? "View list" : "Voir la liste"}
            </button>
          </div>
        ) : null}
      </header>

      <div aria-live="polite">
        {allDone ? (
          <div
            role="status"
            className="border-b border-[var(--workshop-border)] bg-[var(--workshop-wash)] px-5 py-4 text-sm leading-relaxed"
          >
            <p className="font-semibold text-[var(--workshop)]">
              {isEn
                ? "Field checks complete — planning takes over"
                : "Vérifications terrain terminées — la planification prend le relais"}
            </p>
            <p className="mt-1 text-[var(--ink-muted)]">
              {isEn
                ? "Nothing else to do here. No customer is contacted from this screen: planning decides and contacts you if your route changes."
                : "Vous n'avez rien d'autre à faire. Aucun client n'est prévenu depuis cet écran : la planification décide et vous recontacte si votre tournée change."}
            </p>
          </div>
        ) : null}
      </div>

      {/* 01 · Prior return check */}
      <TaskBlock
        index={1}
        title={isEn ? "Prior return check" : "Vérification de l’ancien retour"}
        reference={`${freeingReturn.clientNom} · ${freeingReturn.slotFr}`}
        phase={returnPhase}
        waitingLabel=""
        outcome={returnOutcome[state.source0045Status]}
        outcomeTone={state.source0045Status === "recurrence_keep" ? "caution" : "workshop"}
      >
        {returnPhase === "active" ? (
          <>
            <p className="text-sm leading-relaxed text-[var(--ink)]">
              {isEn ? (
                <>
                  The fault was repaired on{" "}
                  <span className="tabular-nums">{resolvedDateDisplay}</span>. Is the issue still
                  resolved at the site?
                </>
              ) : (
                <>
                  La panne a été réparée le{" "}
                  <span className="tabular-nums">{resolvedDateDisplay}</span>. Le problème est-il
                  toujours résolu chez le client&nbsp;?
                </>
              )}
            </p>
            <details className="group mt-3 rounded-[5px] border border-[var(--hairline)] bg-[var(--paper)]">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden">
                {isEn ? "Original repair evidence (FR)" : "Preuve de la réparation"}
                <span
                  aria-hidden="true"
                  className="text-[var(--ink-subtle)] transition-transform group-open:rotate-90"
                >
                  ›
                </span>
              </summary>
              <dl className="border-t border-[var(--hairline)] px-3 py-1">
                <Fact label={isEn ? "Return dossier" : "Dossier retour"} value={freeingReturn.planifId} mono />
                <Fact label="Intervention" value={freeingReturn.resolvedId} mono />
                <Fact label="Date" value={freeingReturn.resolvedDate} mono />
                <Fact label={isEn ? "Technician" : "Technicien"} value={freeingReturn.resolvedTechId} mono />
                <Fact label={isEn ? "Part installed" : "Pièce posée"} value={freeingReturn.expectedPartRef} mono />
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
                {busy
                  ? isEn
                    ? "Saving…"
                    : "Enregistrement…"
                  : isEn
                    ? "Still resolved"
                    : "Toujours résolu"}
              </FieldButton>
              <FieldButton
                tone="secondary"
                busy={busy}
                onClick={() => {
                  setUnknownNoted(false);
                  onAction("recurrence_0045");
                }}
              >
                {isEn ? "Recurrence observed" : "Récidive constatée"}
              </FieldButton>
              <FieldButton tone="secondary" busy={busy} onClick={() => setUnknownNoted(true)}>
                {isEn ? "I don't know" : "Je ne sais pas"}
              </FieldButton>
            </div>
            {unknownNoted ? (
              <p
                role="status"
                className="mt-3 rounded-[5px] border border-[var(--caution-border)] bg-[var(--caution-bg)] px-3 py-2.5 text-sm leading-snug text-[var(--caution-ink)]"
              >
                {isEn
                  ? "Without confirmation, your Collectivia return remains booked and Tuesday is not offered."
                  : "Sans confirmation, votre retour chez Collectivia reste maintenu et la relève de mardi n'est pas proposée."}
              </p>
            ) : null}
            <p className="mt-3 text-xs leading-relaxed text-[var(--ink-subtle)]">
              {isEn
                ? '“Still resolved” does not release your slot: planning decides next.'
                : "« Toujours résolu » ne libère pas votre créneau : la planification décide ensuite."}
            </p>
          </>
        ) : state.source0045Status !== "recurrence_keep" ? (
          <FieldButton tone="quiet" busy={busy} onClick={() => onAction("recurrence_0045")}>
            {isEn ? "Report a recurrence" : "Signaler une récidive"}
          </FieldButton>
        ) : null}
      </TaskBlock>

      {/* 02 · Physical van stock check REGUL-VUL-107 */}
      <TaskBlock
        index={2}
        title={isEn ? "Part in your van" : "Pièce dans votre camion"}
        reference={`${target.partRef} · ${target.clientNom}`}
        phase={partPhase}
        waitingLabel={isEn ? "Complete check 01 first." : "À faire après la vérification 01."}
        outcome={partOutcome[state.partStatus]}
        outcomeTone={state.partStatus === "missing_removed" ? "caution" : "workshop"}
      >
        {partPhase === "active" ? (
          <>
            <p className="text-sm leading-relaxed text-[var(--ink)]">
              {isEn
                ? "Open your van and verify physically that you hold the exact part."
                : "Ouvrez le camion et vérifiez que vous avez la pièce en main."}
            </p>
            <dl className="mt-3 rounded-[5px] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-1">
              <Fact label={isEn ? "Part" : "Pièce"} value={target.partLibelle} />
              <Fact
                label={isEn ? "Declared van stock" : "Stock déclaré camion"}
                value={String(freeingReturn.vanStockDeclaredQty)}
              />
              <Fact
                label={isEn ? "Depots" : "Dépôts"}
                value={`${target.warehouseGennevilliersQty + target.warehouseVenissieuxQty}`}
              />
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-subtle)]">
              {isEn
                ? "Zero stock in depots: declared stock is not enough — only your physical check counts."
                : "Aucune pièce en dépôt : le stock déclaré ne suffit pas, seule votre vérification compte."}
            </p>
            <div className="mt-4 grid gap-2.5">
              <FieldButton tone="primary" busy={busy} onClick={() => onAction("confirm_part_in_van")}>
                {busy
                  ? isEn
                    ? "Saving…"
                    : "Enregistrement…"
                  : isEn
                    ? "I have the part in hand"
                    : "J'ai la pièce en main"}
              </FieldButton>
              <FieldButton tone="secondary" busy={busy} onClick={() => onAction("remove_part_from_van")}>
                {isEn ? "Part missing" : "Pièce absente"}
              </FieldButton>
            </div>
          </>
        ) : partPhase === "done" && state.partStatus === "confirmed_in_van" ? (
          <FieldButton tone="quiet" busy={busy} onClick={() => onAction("remove_part_from_van")}>
            {isEn ? "Part is no longer in the van" : "La pièce n'est plus dans le camion"}
          </FieldButton>
        ) : null}
      </TaskBlock>

      <footer className="flex items-center justify-between border-t border-[var(--hairline)] px-5 py-3 text-xs text-[var(--ink-subtle)]">
        <span>{isEn ? "Sandbox session" : "Session d’essai"}</span>
        <span className="font-[family-name:var(--font-mono)] tabular-nums">
          {doneCount}/2 · v{state.version}
        </span>
      </footer>
    </article>
  );
}
