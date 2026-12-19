"use client";

import { DecisionPanel } from "./ui/DecisionPanel";
import { ActionButton } from "./ui/Primitives";
import React, { useEffect, useId, useRef, useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteState, OfferEligibility } from "@/lib/continuite-engine";

interface CustomerAppointmentCardProps {
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  locale?: "fr" | "en";
  busy: boolean;
  networkError: boolean;
  onAcceptTuesday: () => void;
}

function withoutYear(label: string): string {
  return label.replace(/\s\d{4}$/, "");
}

function lowerFirst(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function pendingBlockers(state: ContinuiteState, isEn: boolean): string[] {
  const reasons: string[] = [];
  if (state.source0045Status === "recurrence_keep") {
    reasons.push(
      isEn
        ? "The technician available on Tuesday must remain on another repair."
        : "La technicienne disponible mardi doit rester sur une autre intervention.",
    );
  }
  if (state.partStatus === "missing_removed") {
    reasons.push(
      isEn
        ? "The required part is no longer in her van."
        : "La pièce nécessaire n'est plus dans son véhicule.",
    );
  }
  return reasons;
}

function withdrawnReasons(state: ContinuiteState, isEn: boolean): string[] {
  const reasons = pendingBlockers(state, isEn);
  if (!state.arrivalFeasible) {
    reasons.push(
      isEn
        ? "Her route no longer allows her to arrive on time."
        : "Son trajet ne lui permet plus d'arriver à l'heure prévue.",
    );
  }
  if (!state.accessConfirmed) {
    reasons.push(
      isEn
        ? "Access to your site must be verified again."
        : "L'accès à votre établissement doit être vérifié à nouveau.",
    );
  }
  return reasons;
}

export function CustomerAppointmentCard({
  evidence,
  state,
  eligibility,
  locale = "fr",
  busy,
  networkError,
  onAcceptTuesday,
}: CustomerAppointmentCardProps) {
  const { target, freeingReturn } = evidence;
  const headingId = useId();
  const isEn = locale === "en";

  const offerStatus = state.tuesdayOfferStatus;
  const isIncident = offerStatus === "incident_dispatch_required";
  const isConfirmed = offerStatus === "confirmed";
  const isOffered = offerStatus === "offered" && eligibility.canOfferTuesday;
  const isInvalidated = offerStatus === "invalidated";
  const saturdayHeld = state.saturdayStatus === "preserved" && !isConfirmed && !isIncident;

  const saturdayDay = isEn ? "Saturday 5 December" : withoutYear(target.saturdayDateLabelFr);
  const tuesdayDay = isEn ? "Tuesday 1 December" : withoutYear(freeingReturn.dateLabelFr);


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

  const pending = pendingBlockers(state, isEn);
  const withdrawn = withdrawnReasons(state, isEn);

  const details = withdrawn.length ? withdrawn.join(" ") : pending.join(" ");
  const pose = isIncident ? "incident" : isConfirmed ? "confirmed" : isOffered ? "offered"
    : isInvalidated || pending.length ? "withdrawn" : "awaiting-release";
  return (
    <section className="decision-grid" aria-labelledby={headingId}>
      <div>
        <h2 id={headingId}>{isEn ? "Your appointment" : "Votre rendez-vous"}</h2>
        <div ref={confirmationRef} tabIndex={-1} aria-live="polite"
          data-booking-confirmed={justConfirmed ? "true" : undefined}
          className={justConfirmed ? "booking-confirmed-cue" : ""}>
          <div className="task">
            <h3>{saturdayHeld ? (isEn ? "Booked" : "Maintenu") : isIncident
              ? (isEn ? "Booked · under review" : "Réservé · en cours de vérification")
              : (isEn ? "New appointment confirmed" : "Nouveau rendez-vous confirmé")}</h3>
            <code>{saturdayHeld ? saturdayDay : tuesdayDay} · {saturdayHeld ? target.saturdaySlotFr : freeingReturn.slotFr}</code>
            {!saturdayHeld && <p><s>{saturdayDay} · {target.saturdaySlotFr}</s> · {isEn ? "Replaced" : "Remplacé"}</p>}
          </div>
          {isOffered && <div className="task">
            <h3>{isEn ? "Earlier appointment offered" : "Créneau proposé"}</h3>
            <code>{tuesdayDay} · {freeingReturn.slotFr}</code>
          </div>}
        </div>
        <div className="task">
          <h3>{target.clientNom}</h3>
          <p>{target.adresse}</p>
          <p>{isEn ? "Dishwasher" : target.equipementType} · {target.equipementMarque}</p>
          {(isOffered || isConfirmed) && <p>{freeingReturn.techNom} {isEn
            ? "will bring the part and diagnose on site. Same-day repair is not guaranteed."
            : "viendra avec la pièce et fera un diagnostic sur place. La réparation le jour même n’est pas garantie."}</p>}
        </div>
      </div>
      <DecisionPanel pose={pose}
        title={isIncident ? (isEn ? "Under review" : "Vérification en cours")
          : isConfirmed ? (isEn ? "Tuesday confirmed" : "Mardi confirmé")
          : isOffered ? (isEn ? "Your choice" : "Votre choix")
          : (isEn ? "Saturday stays booked" : "Samedi maintenu")}
        owner={isEn ? "Brévane · Demo" : "Brévane · Simulation"}
        question={networkError ? (isEn ? "Last known appointment. Refresh to verify." : "Dernier état connu. Actualisez pour vérifier.")
          : isIncident ? (isEn ? "Tuesday remains booked. Planning must contact you." : "Mardi reste réservé. Le planning doit vous recontacter.")
          : isConfirmed ? (isEn ? "You accepted Tuesday instead of Saturday." : "Vous avez accepté mardi à la place de samedi.")
          : isOffered ? (isEn ? "Replace Saturday with Tuesday? If you do nothing, Saturday stays booked."
            : "Remplacer samedi par mardi ? Sans réponse, votre rendez-vous de samedi reste fixé.")
          : isInvalidated ? (isEn ? "Tuesday is no longer available." : "Le créneau de mardi a été retiré.")
          : pending.length ? (isEn ? "No earlier slot available." : "Aucun créneau plus tôt disponible.")
          : (isEn ? "We’re checking whether an earlier visit is possible." : "Nous vérifions si une intervention plus tôt est possible.")}>
        {(isIncident || isInvalidated || pending.length > 0) && <p>{isIncident || isInvalidated ? details : pending.join(" ")}</p>}
        {isOffered && <ActionButton tone="primary" size="large" disabled={busy} onClick={handleAccept}>
          {isEn ? `Accept ${tuesdayDay}` : `Accepter ${lowerFirst(tuesdayDay)}`}
        </ActionButton>}
      </DecisionPanel>
    </section>
  );
}
