"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteAction, ContinuiteState } from "@/lib/continuite-engine";

export type SegmentState = "pending" | "partial" | "ready" | "broken";
export type Locale = "fr" | "en";

interface ProofRailProps {
  state: ContinuiteState;
  evidence: typeof continuiteEvidence;
  locale: Locale;
  busy: boolean;
  onAction: (action: ContinuiteAction) => void;
  actionShelf: ReactNode;
}

interface SegmentModel {
  numeral: string;
  label: string;
  state: SegmentState;
  statusText: string;
  summary: string;
  sourceLines: string[];
  disruptions: Array<{ label: string; action: ContinuiteAction }>;
}

function buildSegments(
  state: ContinuiteState,
  evidence: typeof continuiteEvidence,
  locale: Locale,
): SegmentModel[] {
  const isEn = locale === "en";

  let seg1State: SegmentState = "pending";
  let seg1Status = isEn ? "To verify" : "À vérifier";
  let seg1Summary = isEn
    ? "Émilie Breton is scheduled at Collectivia Paris-15e on Tue 13:30–15:30."
    : "Émilie Breton doit revenir mardi 13h30–15h30 chez Collectivia Paris-15e.";

  if (state.source0045Status === "recurrence_keep") {
    seg1State = "broken";
    seg1Status = isEn ? "Withdrawn" : "Retiré";
    seg1Summary = isEn
      ? "Fault recurred at Collectivia — technician stays on that visit."
      : "Récidive constatée chez Collectivia — Émilie reste sur cette visite.";
  } else if (state.source0045Status === "released") {
    seg1State = "ready";
    seg1Status = isEn ? "Verified" : "Vérifié";
    seg1Summary = isEn
      ? "Prior repair confirmed by Émilie; revisit slot released by planning."
      : "Réparation confirmée par Émilie ; revisite libérée par la planification.";
  } else if (state.source0045Status === "tech_confirmed_resolved") {
    seg1State = "partial";
    seg1Status = isEn ? "Field confirmed" : "Terrain confirmé";
    seg1Summary = isEn
      ? "Émilie confirmed fault resolved. Waiting for planning release."
      : "Émilie a confirmé la résolution. En attente de libération planification.";
  }

  let seg2State: SegmentState = "pending";
  let seg2Status = isEn ? "To verify" : "À vérifier";
  let seg2Summary = isEn
    ? "1 declared in Émilie's van (Nov); depot stock is 0. Physical check required."
    : "1 annoncée dans le camion d'Émilie (nov.) ; dépôt à 0. Contrôle physique requis.";

  if (state.partStatus === "missing_removed") {
    seg2State = "broken";
    seg2Status = isEn ? "Withdrawn" : "Retiré";
    seg2Summary = isEn
      ? "Part REGUL-VUL-107 missing from van."
      : "Pièce REGUL-VUL-107 absente du camion.";
  } else if (state.partStatus === "confirmed_in_van") {
    seg2State = "ready";
    seg2Status = isEn ? "Verified" : "Vérifié";
    seg2Summary = isEn
      ? "REGUL-VUL-107 physically confirmed in hand by Émilie."
      : "Pièce REGUL-VUL-107 confirmée physiquement en main par Émilie.";
  }

  const bothReady = state.arrivalFeasible && state.accessConfirmed;
  const oneReady = state.arrivalFeasible !== state.accessConfirmed;
  const tripLost =
    !bothReady &&
    (state.tuesdayOfferStatus === "invalidated" ||
      state.tuesdayOfferStatus === "incident_dispatch_required");

  let seg3State: SegmentState = "pending";
  let seg3Status = isEn ? "To verify" : "À vérifier";
  let seg3Summary = isEn
    ? "Travel to Nanterre (13:30–15:30) and site access must both be confirmed."
    : "Trajet vers Nanterre (13h30–15h30) et accès à l'établissement à confirmer.";

  if (bothReady) {
    seg3State = "ready";
    seg3Status = isEn ? "Verified" : "Vérifié";
    seg3Summary = isEn
      ? "Travel feasible and access confirmed with Stéphane Arnaud."
      : "Trajet validé et accès confirmé avec Stéphane Arnaud.";
  } else if (
    tripLost &&
    state.source0045Status === "released" &&
    state.partStatus === "confirmed_in_van"
  ) {
    seg3State = "broken";
    seg3Status = isEn ? "Withdrawn" : "Retiré";
    seg3Summary = !state.arrivalFeasible
      ? isEn
        ? "Travel to Nanterre is no longer feasible."
        : "Le trajet vers Nanterre n'est plus faisable."
      : isEn
        ? "Site access is no longer confirmed."
        : "L'accès à l'établissement n'est plus confirmé.";
  } else if (oneReady) {
    seg3State = "partial";
    seg3Status = state.arrivalFeasible
      ? isEn
        ? "Access pending"
        : "Accès à vérifier"
      : isEn
        ? "Travel pending"
        : "Trajet à valider";
    seg3Summary = state.arrivalFeasible
      ? isEn
        ? "Travel validated. Site access still pending."
        : "Trajet validé. Accès à l'établissement encore à confirmer."
      : isEn
        ? "Site access confirmed. Travel feasibility still pending."
        : "Accès confirmé. Faisabilité du trajet encore à valider.";
  }

  return [
    {
      numeral: "01",
      label: isEn ? "Technician & prior return" : "Technicienne & ancien retour",
      state: seg1State,
      statusText: seg1Status,
      summary: seg1Summary,
      sourceLines: [
        `${evidence.freeingReturn.planifId} · Collectivia Paris-15e (${evidence.freeingReturn.equipementId})`,
        `Technicienne : Émilie Breton (${evidence.freeingReturn.techId})`,
        `Réparation antérieure : ${evidence.freeingReturn.resolvedId} (${evidence.freeingReturn.resolvedDate}, tech ${evidence.freeingReturn.resolvedTechId}, pièce ${evidence.freeingReturn.expectedPartRef})`,
        evidence.freeingReturn.resolvedNoteFr,
      ],
      disruptions: [
        {
          label: isEn ? "Report recurrence" : "Signaler une récidive",
          action: "recurrence_0045",
        },
      ],
    },
    {
      numeral: "02",
      label: isEn ? "Part in van" : "Pièce dans le camion",
      state: seg2State,
      statusText: seg2Status,
      summary: seg2Summary,
      sourceLines: [
        `Pièce requise : ${evidence.target.partRef} — ${evidence.target.partLibelle}`,
        `Stock déclaré camion (${evidence.freeingReturn.techId}) : ${evidence.freeingReturn.vanStockDeclaredQty} (export novembre)`,
        `Stock dépôts (Gennevilliers / Vénissieux) : ${evidence.target.warehouseGennevilliersQty} / ${evidence.target.warehouseVenissieuxQty}`,
      ],
      disruptions: [
        {
          label: isEn ? "Remove part from van" : "Signaler pièce absente",
          action: "remove_part_from_van",
        },
      ],
    },
    {
      numeral: "03",
      label: isEn ? "Travel & site access" : "Trajet & accès établissement",
      state: seg3State,
      statusText: seg3Status,
      summary: seg3Summary,
      sourceLines: [
        `Établissement : ${evidence.target.clientNom}, ${evidence.target.adresse} (contact : ${evidence.target.contactNom})`,
        `Contrat : ${evidence.target.contratId} (Premium) · Dossier ${evidence.target.planifId} / ${evidence.target.equipementId}`,
        `Garde-fou chevauchement : ${evidence.collisionGuard.reasonFr}`,
      ],
      disruptions: [
        {
          label: isEn ? "Travel infeasible" : "Trajet impossible",
          action: "set_arrival_infeasible",
        },
        {
          label: isEn ? "Access blocked" : "Accès bloqué",
          action: "revoke_access",
        },
      ],
    },
  ];
}

function StatusGlyph({ state, changed = false }: { state: SegmentState; changed?: boolean }) {
  const cue = changed && (state === "ready" || state === "partial") ? "proof-changed-cue" : "";
  if (state === "ready") {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--workshop)] text-[10px] font-bold text-[var(--paper)] ${cue}`}
      >
        ✓
      </span>
    );
  }
  if (state === "broken") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--refusal-ink)] text-[10px] font-bold text-[var(--paper)]"
      >
        ✕
      </span>
    );
  }
  if (state === "partial") {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-[var(--workshop)] bg-[var(--paper)] ${cue}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--workshop)]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-block h-4 w-4 shrink-0 rounded-full border-[1.75px] border-dashed border-[var(--hairline-strong)] bg-transparent"
    />
  );
}

export function ProofRail({
  state,
  evidence,
  locale,
  busy,
  onAction,
  actionShelf,
}: ProofRailProps) {
  const isEn = locale === "en";
  const segments = buildSegments(state, evidence, locale);
  const readyCount = segments.filter((s) => s.state === "ready").length;

  const satActive = state.saturdayStatus === "preserved";
  const tueStatus = state.tuesdayOfferStatus;
  const isIncident = tueStatus === "incident_dispatch_required";
  const tueConfirmed = tueStatus === "confirmed";
  const tueBooked = tueConfirmed || isIncident;
  const tueOffered = tueStatus === "offered";
  const tueWithdrawn = tueStatus === "invalidated";

  // Track authoritative transitions: zero animation on initial render or unchanged polls.
  const segSig = segments.map((s) => s.state);
  const prevSegRef = useRef<SegmentState[]>(segSig);
  const [changedMask, setChangedMask] = useState<[boolean, boolean, boolean]>([false, false, false]);

  const prevOfferRef = useRef(tueStatus);
  const [justConfirmed, setJustConfirmed] = useState(false);

  useEffect(() => {
    const prev = prevSegRef.current;
    const nextMask: [boolean, boolean, boolean] = [
      prev[0] !== segSig[0] && (segSig[0] === "ready" || segSig[0] === "partial"),
      prev[1] !== segSig[1] && (segSig[1] === "ready" || segSig[1] === "partial"),
      prev[2] !== segSig[2] && (segSig[2] === "ready" || segSig[2] === "partial"),
    ];
    prevSegRef.current = segSig;
    if (nextMask[0] || nextMask[1] || nextMask[2]) {
      setChangedMask(nextMask);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segSig[0], segSig[1], segSig[2]]);

  useEffect(() => {
    const prev = prevOfferRef.current;
    prevOfferRef.current = tueStatus;
    if (prev === "offered" && tueStatus === "confirmed") {
      setJustConfirmed(true);
    } else if (tueStatus !== "confirmed") {
      setJustConfirmed(false);
    }
  }, [tueStatus]);

  // Live Tuesday slot ownership label (changes to Sushi Kumo ONLY after confirmed server state)
  const tuesdayOwnerLine = tueConfirmed
    ? isEn
      ? "Assigned to Sushi Kumo Nanterre · Émilie Breton"
      : "Repris par Sushi Kumo Nanterre · Émilie Breton"
    : isIncident
      ? isEn
        ? "Held for Sushi Kumo · planner follow-up required"
        : "Retenu pour Sushi Kumo · reprise planification requise"
      : tueOffered
        ? isEn
          ? "Collectivia released → Proposed to Sushi Kumo"
          : "Collectivia libéré → Proposé à Sushi Kumo"
        : tueWithdrawn
          ? isEn
            ? "Offer withdrawn — Saturday stays booked"
            : "Proposition retirée — samedi reste réservé"
          : state.source0045Status === "recurrence_keep"
            ? isEn
              ? "Kept at Collectivia Paris-15e (recurrence)"
              : "Maintenu chez Collectivia Paris-15e (récidive)"
            : isEn
              ? "Currently booked at Collectivia Paris-15e"
              : "Encore bloqué chez Collectivia Paris-15e";

  // Live narrative stage (Problem -> Workflow -> Solution)
  const resultCopy = tueConfirmed
    ? isEn
      ? "Same Tuesday 13:30–15:30 slot moved to Sushi Kumo (sandbox); same staff, 4 days earlier."
      : "Même créneau mardi 13h30–15h30 repris par Sushi Kumo (simulation) ; même équipe, 4 jours plus tôt."
    : isIncident
      ? isEn
        ? "Condition changed after confirmation: Tuesday stays reserved; planner contacts Sushi Kumo."
        : "Incident après confirmation : mardi reste retenu ; la planification contacte Sushi Kumo."
      : tueWithdrawn
        ? isEn
          ? "Condition broken: Tuesday offer withdrawn honestly; Saturday remains booked."
          : "Condition rompue : proposition mardi retirée ; samedi 5 déc. reste réservé."
        : tueOffered
          ? isEn
            ? "All 3 checks passed: Tuesday 13:30–15:30 ready to offer; Saturday stays until customer confirms."
            : "3/3 vérifié : mardi 13h30–15h30 prêt à proposer ; samedi reste fixé jusqu'à accord client."
          : isEn
            ? "Once verified, that same afternoon can go to Sushi Kumo; Saturday stays until confirmed."
            : "Une fois vérifié, ce même créneau peut aller à Sushi Kumo ; samedi reste jusqu'à accord.";

  const activeStage: 1 | 2 | 3 =
    tueBooked || tueOffered || tueWithdrawn ? 3 : readyCount > 0 || state.source0045Status !== "review_and_keep" ? 2 : 1;

  return (
    <section
      aria-label={
        isEn
          ? "Problem to solution timeline, schedule, and verification checklist"
          : "Parcours problème, vérifications, résultat et créneaux"
      }
      className="space-y-4 sm:space-y-5"
    >
      {/* IMMEDIATE POST-COMMIT INCIDENT STRIP */}
      {isIncident ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 border-l-4 border-[var(--safety-orange)] bg-[#fff1ea] px-4 py-3 text-[var(--ink)]"
        >
          <span aria-hidden="true" className="mt-0.5 text-xs font-bold text-[#c23b05]">
            ▲
          </span>
          <p className="text-sm font-medium leading-snug">
            <strong className="font-semibold">
              {isEn ? "Fact changed after booking." : "Un fait a changé après la réservation."}
            </strong>{" "}
            {isEn
              ? "Tuesday remains reserved. A planner takes over — nothing is cancelled automatically."
              : "Mardi reste réservé. Un responsable reprend le dossier : rien n'est annulé sans lui."}
          </p>
        </div>
      ) : null}

      {/* P0: COMPACT STATE-DRIVEN PROBLÈME -> VÉRIFICATIONS -> RÉSULTAT TIMELINE */}
      <div
        data-testid="pitch-timeline"
        className="grid grid-cols-1 gap-2 border-t border-[var(--hairline)] pt-3 sm:grid-cols-3 sm:gap-4"
      >
        <div
          className={`border-l-2 pl-2.5 ${
            activeStage === 1 ? "border-[var(--ink)]" : "border-[var(--hairline)]"
          }`}
        >
          <p className="font-[family-name:var(--font-mono)] text-[10px] font-semibold tracking-wider text-[var(--ink-subtle)] uppercase">
            1 · {isEn ? "Problem" : "Problème"}
          </p>
          <p className="mt-0.5 text-xs leading-snug text-[var(--ink)]">
            {isEn
              ? "Collectivia return still holds Émilie's Tue 13:30 slot despite prior repair; Sushi Kumo waits till Sat."
              : "Un retour bloque encore mardi 13h30 chez Collectivia malgré la réparation ; Sushi Kumo attend samedi."}
          </p>
        </div>

        <div
          className={`border-l-2 pl-2.5 ${
            activeStage === 2 ? "border-[var(--workshop)]" : "border-[var(--hairline)]"
          }`}
        >
          <p className="font-[family-name:var(--font-mono)] text-[10px] font-semibold tracking-wider text-[var(--ink-subtle)] uppercase">
            2 · {isEn ? "Checks" : "Vérifications"} ({readyCount}/3)
          </p>
          <p className="mt-0.5 text-xs leading-snug text-[var(--ink)]">
            {isEn
              ? "Prior repair + planner release, exact part in hand, travel & site access."
              : "Réparation confirmée + libération, pièce en main, trajet & accès."}
          </p>
        </div>

        <div
          className={`border-l-2 pl-2.5 ${
            tueWithdrawn
              ? "border-[var(--refusal-ink)]"
              : isIncident
                ? "border-[var(--safety-orange)]"
                : tueBooked || tueOffered
                  ? "border-[var(--workshop)]"
                  : "border-[var(--hairline)]"
          }`}
        >
          <p
            className={`font-[family-name:var(--font-mono)] text-[10px] font-semibold tracking-wider uppercase ${
              tueWithdrawn
                ? "text-[var(--refusal-ink)]"
                : tueBooked || tueOffered
                  ? "text-[var(--workshop)]"
                  : "text-[var(--ink-subtle)]"
            }`}
          >
            3 · {isEn ? "Result" : "Résultat"}
          </p>
          <p className="mt-0.5 text-xs leading-snug text-[var(--ink)]">{resultCopy}</p>
        </div>
      </div>

      {/* BEFORE / AFTER SLOT OWNERSHIP STRIP (SAME TUESDAY SLOT VISIBLY CHANGES OWNER ONLY ON CONFIRM) */}
      <div className="grid grid-cols-2 divide-x divide-[var(--hairline)] border-y border-[var(--hairline)] py-3.5 sm:py-4">
        {/* LEFT: SATURDAY (BOOKED UNTIL CONFIRMED) */}
        <div className="pr-3 sm:pr-6">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-medium text-[var(--ink-subtle)] sm:text-xs">
              {isEn ? "Sushi Kumo · Current" : "Sushi Kumo · Actuel"}
            </span>
            {satActive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-2 py-0.5 text-[11px] font-semibold text-[var(--paper)]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--paper)]" />
                {isEn ? "Kept" : "Maintenu"}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--inset)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-subtle)]">
                — {isEn ? "Replaced" : "Remplacé"}
              </span>
            )}
          </div>

          <p
            className={`mt-1.5 font-display text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
              satActive ? "text-[var(--ink)]" : "text-[var(--ink-subtle)] line-through"
            }`}
          >
            {isEn ? "Sat 5 Dec" : "Sam. 5 déc."}
          </p>
          <p
            className={`mt-0.5 font-[family-name:var(--font-mono)] text-xs tabular-nums sm:text-sm ${
              satActive ? "text-[var(--ink-muted)]" : "text-[var(--ink-subtle)] line-through"
            }`}
          >
            15h30 – 17h30
          </p>
          <p className="mt-1 hidden text-xs text-[var(--ink-subtle)] sm:block">
            {satActive
              ? isEn
                ? "Stays booked until customer accepts Tuesday."
                : "Reste réservé tant que le client n'accepte pas mardi."
              : isEn
                ? "Replaced in sandbox only."
                : "Remplacé en simulation uniquement."}
          </p>
        </div>

        {/* RIGHT: TUESDAY 13h30-15h30 (SAME SLOT: COLLECTIVIA -> SUSHI KUMO ONLY AFTER CONFIRM) */}
        <div
          data-booking-confirmed={justConfirmed ? "true" : undefined}
          className={`pl-3 sm:pl-6 ${justConfirmed ? "booking-confirmed-cue" : ""}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-medium text-[var(--ink-subtle)] sm:text-xs">
              {isEn ? "Émilie's Tue slot" : "Créneau mardi · Émilie"}
            </span>
            {tueBooked ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--workshop)] px-2 py-0.5 text-[11px] font-semibold text-[var(--paper)]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--paper)]" />
                {isIncident
                  ? isEn
                    ? "Held · incident"
                    : "Retenu · incident"
                  : isEn
                    ? "Sushi Kumo"
                    : "Sushi Kumo"}
              </span>
            ) : tueOffered ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--workshop)] bg-[var(--workshop-wash)] px-2 py-0.5 text-[11px] font-semibold text-[var(--workshop)]">
                <span aria-hidden="true">◧</span>
                {isEn ? "Proposed" : "Proposé"}
              </span>
            ) : tueWithdrawn ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--refusal-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--refusal-ink)]">
                ✕ {isEn ? "Withdrawn" : "Retiré"}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--hairline-strong)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                ○ {isEn ? "Collectivia" : "Collectivia"}
              </span>
            )}
          </div>

          <p
            className={`mt-1.5 font-display text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
              tueBooked
                ? "text-[var(--workshop)]"
                : tueOffered
                  ? "text-[var(--ink)]"
                  : tueWithdrawn
                    ? "text-[var(--ink-subtle)] line-through"
                    : "text-[var(--ink-muted)]"
            }`}
          >
            {isEn ? "Tue 1 Dec" : "Mar. 1er déc."}
          </p>
          <p
            className={`mt-0.5 font-[family-name:var(--font-mono)] text-xs tabular-nums sm:text-sm ${
              tueWithdrawn ? "text-[var(--ink-subtle)] line-through" : "text-[var(--ink-muted)]"
            }`}
          >
            13h30 – 15h30
          </p>
          <p
            className={`mt-1 text-xs leading-snug ${
              tueConfirmed
                ? "font-semibold text-[var(--workshop)]"
                : tueWithdrawn
                  ? "font-medium text-[var(--refusal-ink)]"
                  : "text-[var(--ink-subtle)]"
            }`}
          >
            {tuesdayOwnerLine}
          </p>
        </div>
      </div>

      {/* INLINE ACTION ROW (ABOVE THE FOLD ON 390 AND 1440) */}
      {actionShelf}

      {/* LINEAR-STYLE CHECKLIST ROWS */}
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-xs font-semibold tracking-wide text-[var(--ink-subtle)] uppercase">
            {isEn ? "Verification checklist" : "Vérifications avant proposition"}
          </h2>
          <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-subtle)] tabular-nums">
            {readyCount}/3
          </span>
        </div>

        <ol className="divide-y divide-[var(--hairline)] border-t border-[var(--hairline)]">
          {segments.map((seg, idx) => (
            <li key={seg.numeral} className="py-3.5">
              <div className="flex items-start gap-3">
                <div className="mt-0.5">
                  <StatusGlyph state={seg.state} changed={changedMask[idx]} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-sm font-semibold text-[var(--ink)]">
                      <span className="mr-1.5 font-[family-name:var(--font-mono)] text-xs font-normal text-[var(--ink-subtle)]">
                        {seg.numeral}
                      </span>
                      {seg.label}
                    </p>
                    <span
                      className={`text-xs font-medium ${
                        seg.state === "ready"
                          ? "text-[var(--workshop)]"
                          : seg.state === "broken"
                            ? "font-semibold text-[var(--refusal-ink)]"
                            : "text-[var(--ink-subtle)]"
                      }`}
                    >
                      {seg.statusText}
                    </span>
                  </div>

                  <p
                    className={`mt-1 text-sm leading-snug ${
                      seg.state === "broken"
                        ? "font-medium text-[var(--refusal-ink)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {seg.summary}
                  </p>

                  <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-1.5">
                    <details className="text-xs text-[var(--ink-subtle)]">
                      <summary className="cursor-pointer select-none font-medium hover:text-[var(--ink)]">
                        + Source
                      </summary>
                      <ul className="mt-1.5 space-y-1 border-l-2 border-[var(--hairline-strong)] pl-2.5 font-[family-name:var(--font-mono)] text-[11px] leading-relaxed text-[var(--ink-muted)]">
                        {seg.sourceLines.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </details>

                    <details className="text-xs text-[var(--ink-subtle)]">
                      <summary className="cursor-pointer select-none font-medium hover:text-[var(--ink)]">
                        {isEn ? "Fact changed?" : "Un fait a changé ?"}
                      </summary>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {seg.disruptions.map((d) => (
                          <button
                            key={d.action}
                            type="button"
                            disabled={busy}
                            onClick={() => onAction(d.action)}
                            className="pressable min-h-[36px] cursor-pointer rounded-[var(--radius-control)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--refusal-ink)] hover:text-[var(--refusal-ink)] disabled:opacity-50"
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </details>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>

        <p className="mt-3 border-t border-[var(--hairline)] pt-2.5 text-xs text-[var(--ink-subtle)]">
          {isEn
            ? "Same staff, same van: urgent revisit moved earlier without hiring (potential capacity freed, not booked revenue)."
            : "Même équipe, même camion : une visite urgente avancée sans embauche (capacité libérée potentielle, hors revenu acquis)."}
        </p>
      </div>
    </section>
  );
}
