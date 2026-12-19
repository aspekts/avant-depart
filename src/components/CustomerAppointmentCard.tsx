"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteState, OfferEligibility } from "@/lib/continuite-engine";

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
 * Why no earlier visit is possible yet, in customer language.
 *
 * Only facts a technician has actually reported. Arrival and access default to
 * "not validated" before dispatch has looked at them, so they are never stated
 * here: saying "she could not arrive in time" before dispatch checked would be
 * invented.
 */
function pendingBlockers(state: ContinuiteState): string[] {
  const reasons: string[] = [];
  if (state.source0045Status === "recurrence_keep") {
    reasons.push("La technicienne disponible mardi doit rester sur une autre intervention.");
  }
  if (state.partStatus === "missing_removed") {
    reasons.push("La pièce nécessaire n'est plus dans son véhicule.");
  }
  return reasons;
}

/**
 * Why an offer that was made (or accepted) no longer holds. An offer is only
 * made once arrival and access were validated, so here a false value means
 * dispatch actively withdrew them and can be said plainly.
 */
function withdrawnReasons(state: ContinuiteState): string[] {
  const reasons = pendingBlockers(state);
  if (!state.arrivalFeasible) {
    reasons.push("Son trajet ne lui permet plus d'arriver à l'heure prévue.");
  }
  if (!state.accessConfirmed) {
    reasons.push("L'accès à votre établissement doit être vérifié à nouveau.");
  }
  return reasons;
}

function PrimaryButton({
  busy,
  onClick,
  children,
}: {
  busy: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-disabled={busy}
      aria-busy={busy}
      className={`pressable flex min-h-[56px] w-full items-center justify-center rounded-[4px] border border-[var(--workshop)] bg-[var(--workshop)] px-4 text-base font-semibold text-[var(--ink-on-workshop)] hover:bg-[var(--workshop-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workshop)] ${
        busy ? "cursor-progress opacity-60" : ""
      }`}
    >
      {children}
    </button>
  );
}

/** One appointment line of the dossier: label, day, slot, then a short note. */
function SlotRecord({
  label,
  day,
  slot,
  note,
  tone = "default",
}: {
  label: string;
  day: string;
  slot: string;
  note?: React.ReactNode;
  tone?: "default" | "workshop" | "retired";
}) {
  const labelColor =
    tone === "workshop" ? "text-[var(--workshop)]" : "text-[var(--ink-subtle)]";
  const valueColor = tone === "retired" ? "text-[var(--ink-subtle)] line-through" : "text-[var(--ink)]";
  return (
    <div>
      <p className={`text-xs font-semibold ${labelColor}`}>{label}</p>
      <p className={`mt-1 flex flex-wrap items-baseline justify-between gap-x-3 ${valueColor}`}>
        <span className="text-lg font-bold leading-snug">{day}</span>
        <span className="text-base font-semibold tabular-nums">{slot}</span>
      </p>
      {note ? (
        <div className="mt-1.5 text-sm leading-relaxed text-[var(--ink-muted)]">{note}</div>
      ) : null}
    </div>
  );
}

/**
 * Customer-facing appointment card (390px first) for a restaurant client.
 * One proposed time, one action. Saturday stays on screen until the customer
 * confirms Tuesday. Never promises a repair, never claims the schedule moved.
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

  const offerStatus = state.tuesdayOfferStatus;
  const isIncident = offerStatus === "incident_dispatch_required";
  const isConfirmed = offerStatus === "confirmed";
  const isOffered = offerStatus === "offered" && eligibility.canOfferTuesday;
  const isInvalidated = offerStatus === "invalidated";
  // Saturday is held until Tuesday is confirmed. An incident happens after a
  // confirmation, so Saturday is never presented as held during one.
  const saturdayHeld = state.saturdayStatus === "preserved" && !isConfirmed && !isIncident;

  const saturdayDay = withoutYear(target.saturdayDateLabelFr);
  const tuesdayDay = withoutYear(freeingReturn.dateLabelFr);
  const techFirstName = freeingReturn.techNom.split(" ")[0];

  // Focus the confirmation only when the customer accepted from this card, so a
  // keyboard user is not stranded when the button disappears. A confirmation
  // arriving through polling must not steal focus.
  const acceptedHere = useRef(false);
  const confirmationRef = useRef<HTMLDivElement>(null);
  const prevOfferStatusRef = useRef(offerStatus);
  const [justConfirmed, setJustConfirmed] = useState(false);

  useEffect(() => {
    const prev = prevOfferStatusRef.current;
    prevOfferStatusRef.current = offerStatus;
    if (prev === "offered" && offerStatus === "confirmed") {
      setJustConfirmed(true);
    } else if (offerStatus !== "confirmed") {
      setJustConfirmed(false);
    }
  }, [offerStatus]);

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

  const pending = pendingBlockers(state);
  const withdrawn = withdrawnReasons(state);

  return (
    <section
      role="region"
      aria-labelledby={headingId}
      className="w-full max-w-[420px] rounded-[6px] border border-[var(--hairline)] bg-[var(--sheet)]"
    >
      <header className="border-b border-[var(--hairline)] px-5 pb-4 pt-5">
        <h2 id={headingId} className="text-xl font-bold tracking-tight text-[var(--ink)]">
          Votre rendez-vous
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--ink-muted)]">
          {target.clientNom} · {target.equipementType} {target.equipementMarque}
          <br />
          {target.adresse}
        </p>
      </header>

      {networkError ? (
        <div
          role="alert"
          className="border-b border-[var(--refusal-border)] bg-[var(--refusal-bg)] px-5 py-3 text-sm leading-relaxed text-[var(--refusal-ink)]"
        >
          <p className="font-semibold">Connexion interrompue</p>
          <p className="mt-0.5">
            {saturdayHeld
              ? "Votre dernière action n'a peut-être pas été enregistrée. Réessayez dans un instant. Votre rendez-vous de samedi reste fixé."
              : "Les informations ci-dessous datent de la dernière connexion réussie."}
          </p>
        </div>
      ) : null}

      {/* Saturday: on screen until Tuesday is confirmed. */}
      {saturdayHeld ? (
        <div className="border-b border-[var(--hairline)] px-5 py-4">
          <SlotRecord
            label="Rendez-vous prévu"
            day={saturdayDay}
            slot={target.saturdaySlotFr}
            note={
              isOffered
                ? "Ce rendez-vous reste fixé. Il ne change que si vous acceptez mardi."
                : "Ce rendez-vous reste fixé."
            }
          />
        </div>
      ) : null}

      {/* One live region for the earlier-slot state, so changes pushed by
          dispatch (offer, withdrawal, confirmation, incident) are announced. */}
      <div aria-live="polite">
        {isIncident ? (
          <div className="px-5 py-4">
            <SlotRecord
              label="Rendez-vous confirmé · en cours de vérification"
              day={tuesdayDay}
              slot={freeingReturn.slotFr}
            />
            <div className="mt-4 rounded-[4px] border border-[var(--caution-border)] bg-[var(--caution-bg)] p-3.5 text-sm leading-relaxed text-[var(--caution-ink)]">
              <p className="font-semibold">Un élément a changé depuis votre confirmation</p>
              {withdrawn.length > 0 ? <p className="mt-1">{withdrawn.join(" ")}</p> : null}
              <p className="mt-1">
                Votre rendez-vous de mardi ne sera pas annulé sans vous prévenir. L&apos;équipe de
                planification Brévane vous appelle pour convenir d&apos;une solution avec vous.
              </p>
            </div>
          </div>
        ) : isConfirmed ? (
          <div
            ref={confirmationRef}
            tabIndex={-1}
            data-booking-confirmed={justConfirmed ? "true" : undefined}
            className={`px-5 py-4 outline-none focus-visible:ring-2 focus-visible:ring-[var(--workshop)] ${
              justConfirmed ? "booking-confirmed-cue" : ""
            }`}
          >
            <SlotRecord
              tone="workshop"
              label="Nouveau rendez-vous confirmé"
              day={tuesdayDay}
              slot={freeingReturn.slotFr}
              note={
                <>
                  {freeingReturn.techNom} viendra avec la pièce nécessaire. Elle fera un
                  diagnostic sur place&nbsp;: la réparation le jour même n&apos;est pas garantie.
                </>
              }
            />
            <p className="mt-3 border-t border-[var(--hairline)] pt-3 text-sm text-[var(--ink-subtle)]">
              <span className="line-through">
                {saturdayDay}, <span className="tabular-nums">{target.saturdaySlotFr}</span>
              </span>{" "}
              · libéré à votre demande
            </p>
          </div>
        ) : isOffered ? (
          <div className="bg-[var(--workshop-wash)] px-5 py-4">
            <SlotRecord
              tone="workshop"
              label="Un passage plus tôt est possible"
              day={tuesdayDay}
              slot={freeingReturn.slotFr}
              note={
                <>
                  {freeingReturn.techNom} viendra avec la pièce nécessaire, vérifiée dans son
                  véhicule. Elle fera un diagnostic sur place&nbsp;: la réparation le jour même
                  n&apos;est pas garantie.
                </>
              }
            />
            <div className="mt-4">
              <PrimaryButton busy={busy} onClick={handleAccept}>
                {busy ? "Enregistrement…" : `Accepter ${lowerFirst(tuesdayDay)}`}
              </PrimaryButton>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-muted)]">
              Sans réponse de votre part, rien ne change&nbsp;: nous venons{" "}
              {lowerFirst(saturdayDay)},{" "}
              <span className="whitespace-nowrap tabular-nums">{target.saturdaySlotFr}</span>.
            </p>
          </div>
        ) : isInvalidated ? (
          <div className="px-5 py-4 text-sm leading-relaxed">
            <p className="font-semibold text-[var(--caution-ink)]">
              Le passage de mardi n&apos;est plus possible
            </p>
            {withdrawn.length > 0 ? (
              <p className="mt-1 text-[var(--ink-muted)]">{withdrawn.join(" ")}</p>
            ) : null}
            <p className="mt-1 text-[var(--ink-muted)]">
              Nous venons comme prévu {lowerFirst(saturdayDay)},{" "}
              <span className="whitespace-nowrap tabular-nums">{target.saturdaySlotFr}</span>.
            </p>
          </div>
        ) : pending.length > 0 ? (
          <div className="px-5 py-4 text-sm leading-relaxed">
            <p className="font-semibold text-[var(--ink)]">Pas de passage plus tôt possible</p>
            <p className="mt-1 text-[var(--ink-muted)]">{pending.join(" ")}</p>
          </div>
        ) : (
          <div className="px-5 py-4 text-sm leading-relaxed">
            <p className="font-semibold text-[var(--ink)]">Pas de passage plus tôt pour l&apos;instant</p>
            <p className="mt-1 text-[var(--ink-muted)]">
              Nous vérifions si {techFirstName} peut venir avant samedi. Nous ne vous proposerons
              une autre date qu&apos;une fois la pièce vérifiée dans son véhicule, son arrivée
              validée et l&apos;accès à votre établissement confirmé.
            </p>
          </div>
        )}
      </div>

      <footer className="border-t border-[var(--hairline)] px-5 py-3 text-xs leading-relaxed text-[var(--ink-subtle)]">
        <p>
          Session d&apos;essai&nbsp;: aucun client n&apos;est prévenu et le planning réel de
          Brévane n&apos;est pas modifié.
        </p>
        <p className="mt-1 font-[family-name:var(--font-mono)] tabular-nums">
          {target.planifId} · version {state.version}
        </p>
      </footer>
    </section>
  );
}
