"use client";

import { useState, type ReactNode } from "react";
import { Slot } from "./ui/DecisionPanel";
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

interface GateModel {
  num: string;
  label: string;
  state: SegmentState;
  statusWord: string;
  topic: string;
  sourceRows: Array<{ label: string; value: ReactNode }>;
  disruptions: Array<{ label: string; action: ContinuiteAction }>;
}

/** Record identifiers (PLAN-…, INT-…, E0xx, part refs) use the ID typeface; prose does not. */
function Id({ children }: { children: ReactNode }) {
  return <code className="evidence-id">{children}</code>;
}

function buildGates(
  state: ContinuiteState,
  evidence: typeof continuiteEvidence,
  locale: Locale,
): GateModel[] {
  const isEn = locale === "en";

  let g1: SegmentState = "pending";
  let g1Word = isEn ? "To check" : "À vérifier";
  if (state.source0045Status === "recurrence_keep") {
    g1 = "broken";
    g1Word = isEn ? "Recurrence" : "Récidive";
  } else if (state.source0045Status === "released") {
    g1 = "ready";
    g1Word = isEn ? "Released" : "Libéré";
  } else if (state.source0045Status === "tech_confirmed_resolved") {
    g1 = "partial";
    g1Word = isEn ? "Field verified" : "Terrain validé";
  }

  let g2: SegmentState = "pending";
  let g2Word = isEn ? "To check" : "À vérifier";
  if (state.partStatus === "missing_removed") {
    g2 = "broken";
    g2Word = isEn ? "Missing" : "Absente";
  } else if (state.partStatus === "confirmed_in_van") {
    g2 = "ready";
    g2Word = isEn ? "In hand" : "En main";
  }

  const both3 = state.arrivalFeasible && state.accessConfirmed;
  const one3 = state.arrivalFeasible !== state.accessConfirmed;
  const lost3 =
    !both3 &&
    (state.tuesdayOfferStatus === "invalidated" ||
      state.tuesdayOfferStatus === "incident_dispatch_required");

  let g3: SegmentState = "pending";
  let g3Word = isEn ? "To check" : "À vérifier";
  if (both3) {
    g3 = "ready";
    g3Word = isEn ? "OK" : "Validés";
  } else if (
    lost3 &&
    state.source0045Status === "released" &&
    state.partStatus === "confirmed_in_van"
  ) {
    g3 = "broken";
    g3Word = !state.arrivalFeasible
      ? isEn
        ? "No route"
        : "Trajet impossible"
      : isEn
        ? "No access"
        : "Accès bloqué";
  } else if (one3) {
    g3 = "partial";
    g3Word = state.arrivalFeasible
      ? isEn
        ? "Access?"
        : "Accès ?"
      : isEn
        ? "Route?"
        : "Trajet ?";
  }

  return [
    {
      num: "1",
      topic: "Collectivia",
      label: isEn ? "Collectivia return" : "Retour chez Collectivia",
      state: g1,
      statusWord: g1Word,
      sourceRows: [
        { label: isEn ? "Visit" : "Visite", value: <><Id>{evidence.freeingReturn.planifId}</Id> · Collectivia Paris-15e (<Id>{evidence.freeingReturn.equipementId}</Id>)</> },
        { label: isEn ? "Technician" : "Technicienne", value: <>Émilie Breton (<Id>{evidence.freeingReturn.techId}</Id>)</> },
        { label: isEn ? "Repair" : "Réparation", value: <><Id>{evidence.freeingReturn.resolvedId}</Id> · {evidence.freeingReturn.resolvedDate} · <Id>{evidence.freeingReturn.resolvedTechId}</Id> · <Id>{evidence.freeingReturn.expectedPartRef}</Id></> },
        { label: isEn ? "Note (FR)" : "Note", value: evidence.freeingReturn.resolvedNoteFr },
      ],
      disruptions: [
        {
          label: isEn ? "Report recurrence" : "Signaler récidive",
          action: "recurrence_0045",
        },
      ],
    },
    {
      num: "2",
      topic: isEn ? "Part" : "Pièce",
      label: isEn ? "Part in the van" : "Pièce dans le véhicule",
      state: g2,
      statusWord: g2Word,
      sourceRows: [
        { label: isEn ? "Part" : "Pièce", value: <><Id>{evidence.target.partRef}</Id> — {evidence.target.partLibelle}</> },
        { label: isEn ? "Van stock" : "Stock camion", value: <>{evidence.freeingReturn.vanStockDeclaredQty} ({isEn ? "Nov." : "nov."}) · <Id>{evidence.freeingReturn.techId}</Id></> },
        { label: isEn ? "Depots" : "Dépôts", value: `Gennevilliers ${evidence.target.warehouseGennevilliersQty} · Vénissieux ${evidence.target.warehouseVenissieuxQty}` },
      ],
      disruptions: [
        {
          label: isEn ? "Part missing" : "Pièce absente",
          action: "remove_part_from_van",
        },
      ],
    },
    {
      num: "3",
      topic: isEn ? "Route & access" : "Trajet et accès",
      label: isEn ? "Route + access" : "Trajet + accès",
      state: g3,
      statusWord: g3Word,
      sourceRows: [
        { label: isEn ? "Customer" : "Client", value: `${evidence.target.clientNom}, ${evidence.target.adresse} (${evidence.target.contactNom})` },
        { label: isEn ? "Contract" : "Contrat", value: <><Id>{evidence.target.contratId}</Id> · <Id>{evidence.target.planifId}</Id> / <Id>{evidence.target.equipementId}</Id></> },
        { label: isEn ? "Safeguard (FR)" : "Garde-fou", value: evidence.collisionGuard.reasonFr },
      ],
      disruptions: [
        {
          label: isEn ? "Route impossible" : "Trajet impossible",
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

export function ProofRail({ state, evidence, locale, busy, onAction, actionShelf }: ProofRailProps) {
  const isEn = locale === "en";
  const gates = buildGates(state, evidence, locale);
  const [expanded, setExpanded] = useState<string | null>(null);
  const status = state.tuesdayOfferStatus;
  const incident = status === "incident_dispatch_required";
  const confirmed = status === "confirmed";
  const reserved = confirmed || incident;
  const offered = status === "offered";
  const withdrawn = status === "invalidated";
  const released = state.source0045Status === "released";
  const recurring = state.source0045Status === "recurrence_keep";
  const { target, freeingReturn } = evidence;
  // Collectivia (a different customer) still holds Tuesday until its return visit is released.
  const collectiviaBlocks = !released && !reserved && !offered;
  const days = (Date.parse(target.date) - Date.parse(freeingReturn.date)) / 86400000;
  const reason = recurring ? (isEn ? "Fault reported again" : "Récidive signalée")
    : state.partStatus === "missing_removed" ? (isEn ? "Part missing" : "Pièce absente")
    : withdrawn && !state.arrivalFeasible ? (isEn ? "Route unavailable" : "Trajet impossible")
    : withdrawn && !state.accessConfirmed ? (isEn ? "Access unavailable" : "Accès bloqué")
    : released ? (isEn ? "Checks in progress" : "Contrôles en cours")
    : state.source0045Status === "tech_confirmed_resolved" ? (isEn ? "Awaiting release" : "À libérer par le planning")
    : (isEn ? "Return visit to check" : "Retour à vérifier");
  const tueLabel = incident ? (isEn ? "Held · incident" : "Réservé · incident")
    : confirmed ? (isEn ? "Confirmed" : "Confirmé")
    : offered ? (isEn ? "Offered" : "Proposé")
    : withdrawn ? (isEn ? "Withdrawn" : "Retiré")
    : released ? (isEn ? "Pending" : "En attente") : (isEn ? "Blocked" : "Bloqué");
  return (
    <section>
      <div role="group" aria-labelledby="sources-heading" className="border-y border-[var(--hairline)] text-xs text-[var(--ink-muted)]">
        <div className="flex flex-wrap items-center gap-x-3 pt-1 sm:pt-0">
          <span id="sources-heading">{isEn ? "Sources and disruption scenarios" : "Sources et scénarios de perturbation"}</span>
          <div className="flex flex-wrap gap-x-1">
            {gates.map((gate) => (
              <button
                key={gate.num}
                type="button"
                aria-expanded={expanded === gate.num}
                aria-controls={`source-${gate.num}`}
                onClick={() => setExpanded(expanded === gate.num ? null : gate.num)}
                className="min-h-[44px] min-w-[44px] rounded px-1.5 font-medium underline underline-offset-4 hover:text-[var(--ink)] aria-expanded:bg-[var(--inset)]"
              >
                {gate.topic}
              </button>
            ))}
          </div>
        </div>
        {gates.map((g) => (
          <div key={g.num} hidden={expanded !== g.num} id={`source-${g.num}`} className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[var(--ink)]">
                {g.num} · {g.label} — {g.statusWord}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {g.disruptions.map((d) => (
                  <button
                    key={d.action}
                    type="button"
                    disabled={busy}
                    onClick={() => onAction(d.action)}
                    className="pressable min-h-[44px] cursor-pointer rounded-[4px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--refusal-ink)] hover:text-[var(--refusal-ink)] disabled:opacity-50"
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <dl className="evidence-rows">
              {g.sourceRows.map((row) => (
                <div key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div className="decision-grid">
        <div className="schedule">
          <div className="schedule-title">
            <h2>{incident ? (isEn ? "Tuesday booked · Planning review needed" : "Mardi réservé · Incident à traiter")
              : confirmed ? (isEn ? "Tuesday confirmed for Sushi Kumo" : "Mardi confirmé pour Sushi Kumo")
              : offered ? (isEn ? "Tuesday offered to Sushi Kumo" : "Mardi proposé à Sushi Kumo")
              : withdrawn ? (isEn ? "Offer withdrawn · Saturday stays booked" : "Offre retirée · Samedi maintenu")
              : (isEn ? "Could Sushi Kumo move up to Tuesday?" : "Avancer la visite de Sushi Kumo à mardi ?")}</h2>
            {confirmed && <span data-testid="confirmed-delta" className="ink-stamp">
              {days} {isEn ? "days earlier" : "jours plus tôt"}
            </span>}
          </div>
          <div className="slot-pair" aria-live="polite" aria-atomic="true">
            <Slot caption={reserved ? (isEn ? "Sushi Kumo’s new booking" : "Nouveau rendez-vous de Sushi Kumo")
                : offered ? (isEn ? "Earlier slot offered to Sushi Kumo" : "Créneau proposé à Sushi Kumo")
                : (isEn ? "Possible earlier slot for Sushi Kumo" : "Créneau possible pour Sushi Kumo")}
              date={isEn ? "Tue 1 Dec" : "Mar. 1er déc."} time={freeingReturn.slotFr}
              name={reserved || offered ? "Sushi Kumo" : released ? (isEn ? "Open slot" : "Créneau libre") : "Collectivia"}
              status={tueLabel}
              mark={reserved ? "held" : offered ? "offered" : withdrawn ? "removed" : released ? "pending" : "blocked"}
              note={incident ? (isEn ? "Planning review required" : "Reprise par le planning")
                : confirmed ? freeingReturn.techNom : offered ? (isEn ? "Awaiting customer" : "Accord client attendu")
                : collectiviaBlocks ? (isEn ? "Blocked by a return visit for Collectivia, a different customer."
                  : "Bloqué par une visite de retour chez Collectivia, un autre client.")
                : reason} />
            <Slot caption={reserved ? (isEn ? "Sushi Kumo’s previous booking" : "Ancien rendez-vous de Sushi Kumo")
                : (isEn ? "Sushi Kumo’s current booking" : "Rendez-vous actuel de Sushi Kumo")}
              date={isEn ? "Sat 5 Dec" : "Sam. 5 déc."} time={target.saturdaySlotFr}
              name="Sushi Kumo" status={reserved ? (isEn ? "Replaced" : "Remplacé") : (isEn ? "Kept" : "Maintenu")}
              note={reserved ? (isEn ? "Moved to Tuesday" : "Déplacé au mardi") : (isEn ? "Kept until accepted" : "Conservé jusqu’à l’acceptation")}
              mark={reserved ? "removed" : "held"} />
          </div>
          <h2>{incident ? (isEn ? "Incident after booking" : "Incident après réservation")
            : reserved || offered ? (isEn ? "Checks" : "Vérifications")
            : (isEn ? "Required checks" : "Vérifications nécessaires")}</h2>
          <ul className="check-list">
            {gates.map(g => (
              <li key={g.num} data-state={g.state}>
                <span aria-hidden="true">{g.state === "ready" ? "✓" : g.state === "broken" ? "!" : g.state === "partial" ? "–" : ""}</span>
                <div>{g.label}</div>
                <strong>{g.statusWord}</strong>
              </li>
            ))}
          </ul>
        </div>
        {actionShelf}
      </div>
    </section>
  );
}
