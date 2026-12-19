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
  brokenReason?: string;
  sourceTitle: string;
  sourceLines: string[];
  disruptions: Array<{ label: string; action: ContinuiteAction }>;
}

function buildSegments(
  state: ContinuiteState,
  evidence: typeof continuiteEvidence,
  locale: Locale,
): SegmentModel[] {
  const isEn = locale === "en";

  // Segment I: Technicienne & ancien retour (2 sub-checks)
  let seg1State: SegmentState = "pending";
  let seg1Status = isEn ? "to verify" : "à vérifier";
  let seg1Summary = isEn
    ? "Émilie Breton is scheduled at Collectivia Paris-15e on Tue 13:30–15:30."
    : "Émilie Breton doit revenir mardi 13h30–15h30 chez Collectivia Paris-15e.";
  let seg1Broken: string | undefined;

  if (state.source0045Status === "recurrence_keep") {
    seg1State = "broken";
    seg1Status = isEn ? "WITHDRAWN" : "RETIRÉ";
    seg1Broken = isEn
      ? "Fault recurred at Collectivia — technician stays on that visit."
      : "Récidive constatée chez Collectivia — Émilie reste sur cette visite.";
    seg1Summary = seg1Broken;
  } else if (state.source0045Status === "released") {
    seg1State = "ready";
    seg1Status = isEn ? "VERIFIED" : "VÉRIFIÉ";
    seg1Summary = isEn
      ? "Prior repair confirmed by Émilie; revisit slot released by planning."
      : "Réparation confirmée par Émilie ; revisite libérée par la planification.";
  } else if (state.source0045Status === "tech_confirmed_resolved") {
    seg1State = "partial";
    seg1Status = isEn ? "field confirmed" : "terrain confirmé";
    seg1Summary = isEn
      ? "Émilie confirmed fault resolved. Waiting for planning release."
      : "Émilie a confirmé la résolution. En attente de libération planification.";
  }

  // Segment II: Pièce dans le camion (1 physical check)
  let seg2State: SegmentState = "pending";
  let seg2Status = isEn ? "to verify" : "à vérifier";
  let seg2Summary = isEn
    ? "1 declared in Émilie's van (Nov); depot stock is 0. Physical check required."
    : "1 annoncée dans le camion d'Émilie (nov.) ; dépôt à 0. Contrôle physique requis.";
  let seg2Broken: string | undefined;

  if (state.partStatus === "missing_removed") {
    seg2State = "broken";
    seg2Status = isEn ? "WITHDRAWN" : "RETIRÉ";
    seg2Broken = isEn
      ? "Part REGUL-VUL-107 missing from van."
      : "Pièce REGUL-VUL-107 absente du camion.";
    seg2Summary = seg2Broken;
  } else if (state.partStatus === "confirmed_in_van") {
    seg2State = "ready";
    seg2Status = isEn ? "VERIFIED" : "VÉRIFIÉ";
    seg2Summary = isEn
      ? "REGUL-VUL-107 physically confirmed in hand by Émilie."
      : "Pièce REGUL-VUL-107 confirmée physiquement en main par Émilie.";
  }

  // Segment III: Trajet & accès (2 independent checks)
  const bothReady = state.arrivalFeasible && state.accessConfirmed;
  const oneReady = state.arrivalFeasible !== state.accessConfirmed;
  const tripLost =
    !bothReady &&
    (state.tuesdayOfferStatus === "invalidated" ||
      state.tuesdayOfferStatus === "incident_dispatch_required");

  let seg3State: SegmentState = "pending";
  let seg3Status = isEn ? "to verify" : "à vérifier";
  let seg3Summary = isEn
    ? "Travel to Nanterre (13:30–15:30) and site access must both be confirmed."
    : "Trajet vers Nanterre (13h30–15h30) et accès à l'établissement à confirmer.";
  let seg3Broken: string | undefined;

  if (bothReady) {
    seg3State = "ready";
    seg3Status = isEn ? "VERIFIED" : "VÉRIFIÉ";
    seg3Summary = isEn
      ? "Travel feasible and access confirmed with Stéphane Arnaud."
      : "Trajet validé et accès confirmé avec Stéphane Arnaud.";
  } else if (tripLost && state.source0045Status === "released" && state.partStatus === "confirmed_in_van") {
    seg3State = "broken";
    seg3Status = isEn ? "WITHDRAWN" : "RETIRÉ";
    seg3Broken = !state.arrivalFeasible
      ? isEn
        ? "Travel to Nanterre is no longer feasible."
        : "Le trajet vers Nanterre n'est plus faisable."
      : isEn
        ? "Site access is no longer confirmed."
        : "L'accès à l'établissement n'est plus confirmé.";
    seg3Summary = seg3Broken;
  } else if (oneReady) {
    seg3State = "partial";
    seg3Status = state.arrivalFeasible
      ? isEn
        ? "access pending"
        : "accès à vérifier"
      : isEn
        ? "travel pending"
        : "trajet à valider";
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
      numeral: "I",
      label: isEn ? "Technician & prior return" : "Technicienne & ancien retour",
      state: seg1State,
      statusText: seg1Status,
      summary: seg1Summary,
      brokenReason: seg1Broken,
      sourceTitle: "+ Source",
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
      numeral: "II",
      label: isEn ? "Part in van" : "Pièce dans le camion",
      state: seg2State,
      statusText: seg2Status,
      summary: seg2Summary,
      brokenReason: seg2Broken,
      sourceTitle: "+ Source",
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
      numeral: "III",
      label: isEn ? "Travel & access" : "Trajet & accès",
      state: seg3State,
      statusText: seg3Status,
      summary: seg3Summary,
      brokenReason: seg3Broken,
      sourceTitle: "+ Source",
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

function JointIcon({ state, changed = false }: { state: SegmentState; changed?: boolean }) {
  const cue = changed && (state === "ready" || state === "partial") ? "proof-changed-cue" : "";
  if (state === "ready") {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center border-2 border-[var(--ink)] bg-[var(--ink)] ${cue}`}
      >
        <span className="h-1.5 w-1.5 bg-[var(--paper)]" />
      </span>
    );
  }
  if (state === "broken") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center bg-[var(--refusal-ink)] font-[family-name:var(--font-mono)] text-[11px] font-bold leading-none text-[var(--paper)]"
      >
        ✕
      </span>
    );
  }
  if (state === "partial") {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-[var(--ink)] bg-[var(--paper)] ${cue}`}
      >
        <span className="h-2 w-2 rounded-full bg-[var(--ink)]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-block h-4 w-4 shrink-0 rounded-full border-2 border-[var(--ink)] bg-[var(--paper)]"
    />
  );
}

function HorizontalConnector({
  state,
  changed = false,
}: {
  state: SegmentState;
  changed?: boolean;
}) {
  if (state === "ready") {
    return (
      <div className="flex items-center gap-0">
        <div className="h-[4px] flex-1 bg-[var(--ink)]" />
        <JointIcon state="ready" changed={changed} />
      </div>
    );
  }
  if (state === "broken") {
    return (
      <div className="flex items-center gap-1.5">
        <div className="h-[3px] flex-1 bg-[var(--refusal-ink)]" />
        <JointIcon state="broken" />
        <div className="h-0 flex-1 border-t-2 border-dashed border-[var(--refusal-ink)]" />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <div className="h-0 flex-1 border-t-2 border-dashed border-[var(--ink)]" />
      <JointIcon state={state} changed={changed} />
    </div>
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

  const satActive = state.saturdayStatus === "preserved";
  const tueStatus = state.tuesdayOfferStatus;
  const isIncident = tueStatus === "incident_dispatch_required";
  const tueSolid = tueStatus === "confirmed" || isIncident;
  const tueOffered = tueStatus === "offered";
  const tueWithdrawn = tueStatus === "invalidated";

  // Track authoritative state transitions so initial render and unchanged polls
  // never animate, while a newly verified segment or confirmed booking gets a
  // brief GPU-only settle cue. Withdrawals and incidents are always immediate.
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

  const saturdayPlate = (
    <div
      className={
        satActive
          ? "flex flex-col justify-between bg-[var(--ink)] p-3.5 text-[var(--paper)] sm:p-5"
          : "flex flex-col justify-between border border-[var(--hairline-strong)] bg-[var(--inset)] p-3.5 text-[var(--ink-subtle)] sm:p-5"
      }
    >
      <div>
        <p
          className={`text-[11px] leading-snug sm:text-xs ${
            satActive ? "text-[#c8ccc4]" : "text-[var(--ink-subtle)]"
          }`}
        >
          {isEn ? "Booked slot · Sushi Kumo" : "Rendez-vous réservé · Sushi Kumo"}
        </p>

        <div className="relative mt-2.5">
          <p
            className={`font-display text-[44px] font-bold uppercase leading-[0.9] tracking-tight tabular-nums sm:text-[56px] ${
              satActive ? "text-[var(--paper)]" : "numeral-outlined-muted"
            }`}
          >
            {isEn ? "SAT 05" : "SAM 05"}
          </p>
          <p
            className={`mt-0.5 font-display text-[44px] font-bold uppercase leading-[0.9] tracking-tight tabular-nums sm:text-[56px] ${
              satActive ? "text-[var(--paper)]" : "numeral-outlined-muted"
            }`}
          >
            15h30
          </p>
          {!satActive ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-[var(--ink)]"
            />
          ) : null}
        </div>

        <p
          className={`mt-2 text-xs tabular-nums ${
            satActive ? "text-[#c8ccc4]" : "text-[var(--ink-subtle)]"
          }`}
        >
          {isEn ? "until 17:30 · Sat 5 Dec" : "jusqu'à 17h30 · sam. 5 déc."}
        </p>
      </div>

      <div className="mt-4">
        {satActive ? (
          <span className="inline-flex items-center gap-1.5 bg-[var(--paper)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
            <span aria-hidden="true">■</span>
            {isEn ? "KEPT" : "MAINTENU"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 border border-[var(--ink-subtle)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
            <span aria-hidden="true">—</span>
            {isEn ? "REPLACED" : "REMPLACÉ"}
          </span>
        )}
      </div>
    </div>
  );

  const tuesdayPlate = (
    <div
      data-booking-confirmed={justConfirmed ? "true" : undefined}
      className={
        tueSolid
          ? `flex flex-col justify-between bg-[var(--ink)] p-3.5 text-[var(--paper)] sm:p-5 ${
              justConfirmed ? "booking-confirmed-cue" : ""
            }`
          : "flex flex-col justify-between border-2 border-dashed border-[var(--ink)] bg-[var(--paper)] p-3.5 text-[var(--ink)] sm:p-5"
      }
    >
      <div>
        <p
          className={`text-[11px] leading-snug sm:text-xs ${
            tueSolid ? "text-[#c8ccc4]" : "text-[var(--ink-muted)]"
          }`}
        >
          {isEn ? "Earlier slot · Émilie Breton" : "Passage plus tôt · Émilie Breton"}
        </p>

        <div className="relative mt-2.5">
          <p
            className={`font-display text-[44px] font-bold uppercase leading-[0.9] tracking-tight tabular-nums sm:text-[56px] ${
              tueSolid
                ? "text-[var(--paper)]"
                : tueOffered
                  ? "text-[var(--ink)]"
                  : tueWithdrawn
                    ? "numeral-outlined-muted"
                    : "numeral-outlined"
            }`}
          >
            {isEn ? "TUE 01" : "MAR 01"}
          </p>
          <p
            className={`mt-0.5 font-display text-[44px] font-bold uppercase leading-[0.9] tracking-tight tabular-nums sm:text-[56px] ${
              tueSolid
                ? "text-[var(--paper)]"
                : tueOffered
                  ? "text-[var(--ink)]"
                  : tueWithdrawn
                    ? "numeral-outlined-muted"
                    : "numeral-outlined"
            }`}
          >
            13h30
          </p>
          {tueWithdrawn ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-[var(--refusal-ink)]"
            />
          ) : null}
        </div>

        <p
          className={`mt-2 text-xs tabular-nums ${
            tueSolid ? "text-[#c8ccc4]" : "text-[var(--ink-muted)]"
          }`}
        >
          {isEn ? "until 15:30 · Tue 1 Dec" : "jusqu'à 15h30 · mar. 1er déc."}
        </p>
      </div>

      <div className="mt-4">
        {tueSolid ? (
          <span className="inline-flex items-center gap-1.5 bg-[var(--paper)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
            <span aria-hidden="true">■</span>
            {isEn ? "KEPT" : "MAINTENU"}
          </span>
        ) : tueOffered ? (
          <span className="inline-flex items-center gap-1.5 border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
            <span aria-hidden="true">◧</span>
            {isEn ? "PROPOSED" : "PROPOSÉ"}
          </span>
        ) : tueWithdrawn ? (
          <span className="inline-flex items-center gap-1.5 bg-[var(--refusal-ink)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--paper)]">
            <span aria-hidden="true">✕</span>
            {isEn ? "WITHDRAWN" : "RETIRÉ"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 border border-dashed border-[var(--ink)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink)]">
            <span aria-hidden="true">○</span>
            {isEn ? "TO VERIFY" : "À VÉRIFIER"}
          </span>
        )}
      </div>
    </div>
  );

  const renderSegmentDetails = (seg: SegmentModel) => (
    <>
      <p
        className={`mt-1.5 text-xs leading-snug ${
          seg.state === "broken"
            ? "font-semibold text-[var(--refusal-ink)]"
            : "text-[var(--ink-muted)]"
        }`}
      >
        {seg.summary}
      </p>

      <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-1.5">
        <details className="text-xs text-[var(--ink-subtle)]">
          <summary className="cursor-pointer select-none font-medium underline underline-offset-2 hover:text-[var(--ink)]">
            {seg.sourceTitle}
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
                className="min-h-[36px] cursor-pointer rounded-[var(--radius-control)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--refusal-ink)] hover:text-[var(--refusal-ink)] disabled:opacity-50"
              >
                {d.label}
              </button>
            ))}
          </div>
        </details>
      </div>
    </>
  );

  return (
    <section
      aria-label={isEn ? "Appointment plates and proof rail" : "Tableau de relève et rail de preuves"}
      className="space-y-4"
    >
      {/* FULL-WIDTH SAFETY-ORANGE INCIDENT BAR */}
      {isIncident ? (
        <div
          role="alert"
          className="flex items-start gap-3 bg-[var(--safety-orange)] px-4 py-3 text-[var(--ink)]"
        >
          <span aria-hidden="true" className="mt-0.5 text-sm font-bold leading-none">
            ▲
          </span>
          <p className="text-sm font-bold leading-snug">
            {isEn
              ? "A fact changed after booking. Tuesday remains reserved. A planner takes over — nothing is cancelled automatically."
              : "Un fait a changé après la réservation. Mardi reste réservé. Un responsable reprend le dossier : rien n'est annulé sans lui."}
          </p>
        </div>
      ) : null}

      {/* DESKTOP (lg+): SAM 05 | HORIZONTAL 3-SEGMENT RAIL + LEDGER | MAR 01 */}
      <div className="hidden lg:grid lg:grid-cols-[235px_1fr_235px] lg:items-stretch lg:gap-5">
        {saturdayPlate}

        <div className="grid grid-cols-3 gap-4 border-y border-[var(--hairline)] py-3">
          {segments.map((seg, idx) => (
            <div key={seg.numeral} className="flex min-w-0 flex-col">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-lg font-bold leading-none text-[var(--ink)]">
                  {seg.numeral}
                </span>
                <span className="text-xs font-bold leading-tight text-[var(--ink)]">
                  {seg.label}
                </span>
              </div>

              <div className="my-2.5">
                <HorizontalConnector state={seg.state} changed={changedMask[idx]} />
              </div>

              <p
                className={`text-[11px] tracking-[0.06em] ${
                  seg.state === "ready"
                    ? "font-bold uppercase text-[var(--ink)]"
                    : seg.state === "broken"
                      ? "inline-block w-fit bg-[var(--refusal-ink)] px-1.5 py-0.5 font-bold uppercase text-[var(--paper)]"
                      : "italic text-[var(--ink-muted)]"
                }`}
              >
                {seg.statusText}
              </p>

              <div className="mt-2 border-t border-[var(--hairline)] pt-2">
                {renderSegmentDetails(seg)}
              </div>
            </div>
          ))}
        </div>

        {tuesdayPlate}
      </div>

      {/* MOBILE / TABLET (<lg): EQUAL-WEIGHT SIDE-BY-SIDE PLATES FIRST */}
      <div className="grid grid-cols-2 gap-3 lg:hidden">
        {saturdayPlate}
        {tuesdayPlate}
      </div>

      {/* ACTION SHELF: ALWAYS PROMINENT & ABOVE THE FOLD ON BOTH 390 AND 1440 */}
      {actionShelf}

      {/* MOBILE / TABLET (<lg): VERTICAL PROOF SPINE BELOW ACTION SHELF */}
      <div className="lg:hidden">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--ink-subtle)]">
          {isEn ? "Three verifications before Tuesday" : "Trois vérifications avant mardi"}
        </p>
        <ol className="space-y-0">
          {segments.map((seg, idx) => {
            const isLast = idx === segments.length - 1;
            return (
              <li key={seg.numeral} className="grid grid-cols-[20px_1fr] gap-3">
                <div className="flex flex-col items-center">
                  <div className="mt-0.5">
                    <JointIcon state={seg.state} changed={changedMask[idx]} />
                  </div>
                  {!isLast ? (
                    <div
                      aria-hidden="true"
                      className={`my-1 w-0 flex-1 ${
                        seg.state === "ready"
                          ? "border-l-[3px] border-[var(--ink)]"
                          : seg.state === "broken"
                            ? "border-l-2 border-dashed border-[var(--refusal-ink)]"
                            : "border-l-2 border-dashed border-[var(--ink)]"
                      }`}
                    />
                  ) : null}
                </div>

                <div className={`${isLast ? "pb-1" : "pb-4"} min-w-0`}>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-display text-base font-bold leading-none text-[var(--ink)]">
                      {seg.numeral}
                    </span>
                    <span className="text-sm font-bold leading-tight text-[var(--ink)]">
                      {seg.label}
                    </span>
                    <span
                      className={`text-[11px] tracking-[0.06em] ${
                        seg.state === "ready"
                          ? "font-bold uppercase text-[var(--ink)]"
                          : seg.state === "broken"
                            ? "bg-[var(--refusal-ink)] px-1.5 py-0.5 font-bold uppercase text-[var(--paper)]"
                            : "italic text-[var(--ink-muted)]"
                      }`}
                    >
                      {seg.statusText}
                    </span>
                  </div>
                  {renderSegmentDetails(seg)}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
