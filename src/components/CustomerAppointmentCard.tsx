"use client";

import React, { useEffect, useId, useRef } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteState, OfferEligibility } from "@/lib/continuite-engine";
import { ActionButton, PaperSheet, StatusCallout } from "./ui/Primitives";

interface CustomerAppointmentCardProps {
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  busy: boolean;
  networkError: string | null;
  onAcceptTuesday: () => void;
}

/** "Mardi 1er décembre 2026" → "Mardi 1er décembre" (the year is noise on a card). */
function withoutYear(label: string): string {
  return label.replace(/\s\d{4}$/, "");
}

function lowerFirst(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/**
 * Customer-language reasons. The engine's refusalReasonsFr are written for
 * dispatch (plan IDs, tech IDs, stock counts); the customer gets the same facts
 * without internal codes. Returns [] while checks are simply still pending.
 */
/**
 * Continuité v3 widens TuesdayOfferStatus ("incident_dispatch_required",
 * "tech_confirmed_resolved") and adds `accessConfirmed`. Read both through a
 * loose view so this card compiles before and after the engine type lands.
 */
type ContinuiteStateV3 = Omit<ContinuiteState, "tuesdayOfferStatus"> & {
  tuesdayOfferStatus: string;
  accessConfirmed?: boolean;
};

function asV3(state: ContinuiteState): ContinuiteStateV3 {
  return state as unknown as ContinuiteStateV3;
}

function customerBlockers(state: ContinuiteState): string[] {
  const reasons: string[] = [];
  if (state.source0045Status === "recurrence_keep") {
    reasons.push("La technicienne prévue mardi doit rester sur une autre intervention.");
  }
  if (state.partStatus === "missing_removed") {
    reasons.push("La pièce nécessaire n'est plus dans son véhicule.");
  }
  if (!state.arrivalFeasible) {
    reasons.push("Elle ne pourrait pas arriver chez vous à temps mardi.");
  }
  return reasons;
}

/** Plain-French reasons for an incident raised after Tuesday was confirmed. */
function incidentReasons(state: ContinuiteState): string[] {
  const reasons: string[] = [];
  if (state.source0045Status === "recurrence_keep") {
    reasons.push("La technicienne prévue mardi a dû être maintenue sur une autre intervention.");
  }
  if (state.partStatus === "missing_removed") {
    reasons.push("La pièce nécessaire n'est plus dans son véhicule.");
  }
  if (!state.arrivalFeasible) {
    reasons.push("Son trajet ne lui permet plus d'arriver chez vous à l'heure prévue.");
  }
  if (asV3(state).accessConfirmed === false) {
    reasons.push("L'accès à votre logement doit être vérifié à nouveau.");
  }
  return reasons;
}

/**
 * Customer-facing appointment card (390px first).
 * One proposed time, one action, Saturday always on screen.
 * Never promises a repair, never claims the real schedule moved.
 */
export function CustomerAppointmentCard({
  evidence,
  state,
  eligibility,
  busy,
  networkError,
  onAcceptTuesday,
}: CustomerAppointmentCardProps) {
  const { target, freeingReturn } = evidence;
  const headingId = useId();

  const isOffered = eligibility.canOfferTuesday && asV3(state).tuesdayOfferStatus === "offered";
  const offerStatus = asV3(state).tuesdayOfferStatus;
  const accessConfirmed = asV3(state).accessConfirmed;
  const isIncident = offerStatus === "incident_dispatch_required";
  const isConfirmed = !isIncident && offerStatus === "confirmed";
  const isInvalidated = !isIncident && offerStatus === "invalidated";
  // During an incident Tuesday was already committed: never present Saturday
  // as still held, even if a stale state reports it preserved.
  const saturdayKept = state.saturdayStatus === "preserved" && !isIncident;

  const saturdayDay = withoutYear(target.saturdayDateLabelFr);
  const tuesdayDay = withoutYear(freeingReturn.dateLabelFr);
  const blockers = customerBlockers(state);

  // Move focus to the confirmation only when the user accepted from this card,
  // so a keyboard user is not stranded on <body> when the button disappears.
  // A confirmation arriving through polling must not steal focus.
  const acceptedHere = useRef(false);
  const confirmationRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isConfirmed && acceptedHere.current) {
      acceptedHere.current = false;
      confirmationRef.current?.focus();
    }
  }, [isConfirmed]);

  const handleAccept = () => {
    if (busy) return;
    acceptedHere.current = true;
    onAcceptTuesday();
  };

  return (
    <PaperSheet className="w-full max-w-[420px]">
      <div role="region" aria-labelledby={headingId}>
        <header>
          <h2 id={headingId} className="text-xl font-bold tracking-tight text-[var(--ink)]">
            Votre rendez-vous
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-muted)]">
            {target.equipementType} {target.equipementMarque}
            <br />
            {target.adresse}
          </p>
        </header>

        {networkError ? (
          <div className="mt-4">
            <StatusCallout tone="refusal" title="Connexion interrompue" role="alert">
              {saturdayKept
                ? "Votre dernière action n'a peut-être pas été enregistrée. Réessayez dans un instant. Votre rendez-vous de samedi reste fixé."
                : "Les informations ci-dessous datent de la dernière connexion réussie."}
            </StatusCallout>
          </div>
        ) : null}

        {/* Saturday: always on screen, whatever the state. */}
        <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--inset)] p-4">
          <p className="text-sm text-[var(--ink-muted)]">
            {saturdayKept ? "Prévu" : "Ancien rendez-vous · remplacé par mardi"}
          </p>
          <p
            className={`mt-0.5 text-lg font-bold leading-snug ${
              saturdayKept ? "text-[var(--ink)]" : "text-[var(--ink-muted)]"
            }`}
          >
            {saturdayDay}
          </p>
          <p
            className={`text-base font-semibold tabular-nums ${
              saturdayKept ? "text-[var(--ink)]" : "text-[var(--ink-muted)]"
            }`}
          >
            {target.saturdaySlotFr}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
            {!saturdayKept
              ? "Remplacé par mardi, à votre demande. Ce créneau n'est plus réservé pour vous."
              : isOffered
                ? "Ce rendez-vous reste fixé. Il ne change que si vous acceptez mardi."
                : "Ce rendez-vous reste fixé."}
          </p>
        </div>

        {/* One live region for the earlier-slot state, so changes pushed by
            dispatch (offer, withdrawal, confirmation) are announced. */}
        <div aria-live="polite" className="mt-4">
          {isIncident ? (
            <StatusCallout tone="caution" title="Incident · dispatch requis">
              <p>
                Un élément a changé après votre confirmation de{" "}
                {lowerFirst(tuesdayDay)},{" "}
                <span className="whitespace-nowrap">{freeingReturn.slotFr}</span>.
              </p>
              {incidentReasons(state).length > 0 ? (
                <p className="mt-1.5">{incidentReasons(state).join(" ")}</p>
              ) : null}
              <p className="mt-1.5">
                Votre rendez-vous de mardi n&apos;est pas annulé sans vous prévenir. L&apos;équipe
                de planification Brévane va vous contacter directement pour trouver une solution
                avec vous.
              </p>
            </StatusCallout>
          ) : isConfirmed ? (
            <div
              ref={confirmationRef}
              tabIndex={-1}
              className="rounded-[var(--radius-control)] border border-[var(--workshop-border)] bg-[var(--workshop-wash)] p-4"
            >
              <p className="text-sm font-semibold text-[var(--workshop)]">Nouveau rendez-vous confirmé</p>
              <p className="mt-0.5 text-lg font-bold leading-snug text-[var(--ink)]">
                {tuesdayDay}
              </p>
              <p className="text-base font-semibold tabular-nums text-[var(--ink)]">
                {freeingReturn.slotFr}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                {freeingReturn.techNom} viendra avec la pièce nécessaire. Elle fera un diagnostic
                sur place&nbsp;: la réparation le jour même n&apos;est pas garantie.
              </p>
            </div>
          ) : isOffered ? (
            <div className="rounded-[var(--radius-control)] border border-[var(--workshop-border)] bg-[var(--workshop-wash)] p-4">
              <p className="text-sm font-semibold text-[var(--workshop)]">
                Un passage plus tôt est possible
              </p>
              <p className="mt-0.5 text-lg font-bold leading-snug text-[var(--ink)]">
                {tuesdayDay}
              </p>
              <p className="text-base font-semibold tabular-nums text-[var(--ink)]">
                {freeingReturn.slotFr}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                {freeingReturn.techNom} viendra avec la pièce nécessaire, vérifiée dans son
                véhicule. Elle fera un diagnostic sur place&nbsp;: la réparation le jour même
                n&apos;est pas garantie.
              </p>

              <ActionButton
                tone="primary"
                className={`mt-4 w-full text-base ${busy ? "cursor-progress opacity-60" : ""}`}
                aria-disabled={busy}
                aria-busy={busy}
                onClick={handleAccept}
              >
                {busy ? "Enregistrement…" : `Accepter ${lowerFirst(tuesdayDay)}`}
              </ActionButton>

              <p className="mt-3 text-sm leading-relaxed text-[var(--ink-muted)]">
                Sans réponse de votre part, rien ne change&nbsp;: nous venons{" "}
                {lowerFirst(saturdayDay)},{" "}
                <span className="whitespace-nowrap">{target.saturdaySlotFr}</span>.
              </p>
            </div>
          ) : isInvalidated ? (
            <StatusCallout tone="caution" title="Le passage de mardi n'est plus possible">
              {blockers.length > 0 ? <p>{blockers.join(" ")}</p> : null}
              {accessConfirmed === false ? (
                <p className={blockers.length > 0 ? "mt-1.5" : ""}>
                  L&apos;accès à votre logement n&apos;a pas pu être confirmé.
                </p>
              ) : null}
              <p className={blockers.length > 0 ? "mt-1.5" : ""}>
                Nous venons comme prévu {lowerFirst(saturdayDay)},{" "}
                <span className="whitespace-nowrap">{target.saturdaySlotFr}</span>.
              </p>
            </StatusCallout>
          ) : blockers.length > 0 ? (
            <StatusCallout tone="caution" title="Pas de passage plus tôt possible">
              <p>{blockers.join(" ")}</p>
              <p className="mt-1.5">Votre rendez-vous de samedi reste fixé.</p>
              {accessConfirmed === false ? (
                <p className="mt-1.5">
                  L&apos;accès à votre logement devra aussi être confirmé avant toute proposition.
                </p>
              ) : null}
            </StatusCallout>
          ) : (
            <StatusCallout tone="neutral" title="Pas de passage plus tôt pour l'instant">
              <p>Nous vérifions si une technicienne peut venir avant samedi.</p>
              <p className="mt-1.5">
                Nous ne vous proposerons une autre date qu&apos;une fois sa disponibilité
                confirmée par la technicienne et libérée par notre équipe de planification, la
                pièce vérifiée physiquement dans son véhicule, et son arrivée et l&apos;accès à
                votre logement confirmés.
              </p>
            </StatusCallout>
          )}
        </div>

        <footer className="mt-5 border-t border-[var(--hairline)] pt-3 text-xs leading-relaxed text-[var(--ink-subtle)]">
          <p>
            Session d&apos;essai&nbsp;: aucun client n&apos;est prévenu et le planning réel de
            Brévane n&apos;est pas modifié.
          </p>
          <p className="mt-1 font-[family-name:var(--font-mono)] tabular-nums">
            {target.planifId} · version {state.version}
          </p>
        </footer>
      </div>
    </PaperSheet>
  );
}
