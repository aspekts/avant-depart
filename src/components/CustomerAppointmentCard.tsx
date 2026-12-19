"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteState, OfferEligibility } from "@/lib/continuite-engine";

interface CustomerAppointmentCardProps {
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  locale?: "fr" | "en";
  busy: boolean;
  networkError: string | null;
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
      className={`pressable flex min-h-[56px] w-full items-center justify-center rounded-[5px] border border-[var(--workshop)] bg-[var(--workshop)] px-4 text-base font-semibold text-[var(--ink-on-workshop)] hover:bg-[var(--workshop-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workshop)] ${
        busy ? "cursor-progress opacity-60" : ""
      }`}
    >
      {children}
    </button>
  );
}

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
        <span className="font-display text-lg font-bold leading-snug">{day}</span>
        <span className="font-[family-name:var(--font-mono)] text-sm font-semibold tabular-nums">
          {slot}
        </span>
      </p>
      {note ? (
        <div className="mt-1.5 text-sm leading-relaxed text-[var(--ink-muted)]">{note}</div>
      ) : null}
    </div>
  );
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
  const techFirstName = freeingReturn.techNom.split(" ")[0];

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

  return (
    <section
      role="region"
      aria-labelledby={headingId}
      className="w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--sheet)]"
    >
      <header className="border-b border-[var(--hairline)] px-5 pb-4 pt-5">
        <h2
          id={headingId}
          className="font-display text-xl font-bold tracking-tight text-[var(--ink)]"
        >
          {isEn ? "Your appointment" : "Votre rendez-vous"}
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
          <p className="font-semibold">
            {isEn ? "Connection interrupted" : "Connexion interrompue"}
          </p>
          <p className="mt-0.5">
            {saturdayHeld
              ? isEn
                ? "Your last action may not have been saved. Try again in a moment. Your Saturday appointment stays booked."
                : "Votre dernière action n'a peut-être pas été enregistrée. Réessayez dans un instant. Votre rendez-vous de samedi reste fixé."
              : isEn
                ? "The details below are from the last successful connection."
                : "Les informations ci-dessous datent de la dernière connexion réussie."}
          </p>
        </div>
      ) : null}

      {saturdayHeld ? (
        <div className="border-b border-[var(--hairline)] px-5 py-4">
          <SlotRecord
            label={isEn ? "Scheduled appointment" : "Rendez-vous prévu"}
            day={saturdayDay}
            slot={target.saturdaySlotFr}
            note={
              isOffered
                ? isEn
                  ? "This appointment remains booked. It only changes if you accept Tuesday."
                  : "Ce rendez-vous reste fixé. Il ne change que si vous acceptez mardi."
                : isEn
                  ? "This appointment remains booked."
                  : "Ce rendez-vous reste fixé."
            }
          />
        </div>
      ) : null}

      <div aria-live="polite">
        {isIncident ? (
          <div className="px-5 py-4">
            <SlotRecord
              label={
                isEn
                  ? "Confirmed appointment · under review"
                  : "Rendez-vous confirmé · en cours de vérification"
              }
              day={tuesdayDay}
              slot={freeingReturn.slotFr}
            />
            <div className="mt-4 rounded-[5px] border-l-4 border-[var(--safety-orange)] bg-[#fff1ea] p-3.5 text-sm leading-relaxed text-[var(--ink)]">
              <p className="font-semibold">
                {isEn
                  ? "Something changed after your confirmation"
                  : "Un élément a changé depuis votre confirmation"}
              </p>
              {withdrawn.length > 0 ? <p className="mt-1">{withdrawn.join(" ")}</p> : null}
              <p className="mt-1">
                {isEn
                  ? "Your Tuesday appointment will not be cancelled without warning. Brévane's planning team will call you directly."
                  : "Votre rendez-vous de mardi ne sera pas annulé sans vous prévenir. L'équipe de planification Brévane vous appelle pour convenir d'une solution avec vous."}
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
              label={isEn ? "New appointment confirmed" : "Nouveau rendez-vous confirmé"}
              day={tuesdayDay}
              slot={freeingReturn.slotFr}
              note={
                isEn ? (
                  <>
                    {freeingReturn.techNom} will bring the required part and run an on-site
                    diagnosis: same-day repair is not guaranteed.
                  </>
                ) : (
                  <>
                    {freeingReturn.techNom} viendra avec la pièce nécessaire. Elle fera un
                    diagnostic sur place&nbsp;: la réparation le jour même n&apos;est pas garantie.
                  </>
                )
              }
            />
            <p className="mt-3 border-t border-[var(--hairline)] pt-3 text-sm text-[var(--ink-subtle)]">
              <span className="line-through">
                {saturdayDay}, <span className="tabular-nums">{target.saturdaySlotFr}</span>
              </span>{" "}
              · {isEn ? "released at your request" : "libéré à votre demande"}
            </p>
          </div>
        ) : isOffered ? (
          <div className="bg-[var(--workshop-wash)] px-5 py-4">
            <SlotRecord
              tone="workshop"
              label={isEn ? "An earlier visit is available" : "Un passage plus tôt est possible"}
              day={tuesdayDay}
              slot={freeingReturn.slotFr}
              note={
                isEn ? (
                  <>
                    {freeingReturn.techNom} will bring the required part, physically verified in her
                    van. She will diagnose on site: same-day repair is not guaranteed.
                  </>
                ) : (
                  <>
                    {freeingReturn.techNom} viendra avec la pièce nécessaire, vérifiée dans son
                    véhicule. Elle fera un diagnostic sur place&nbsp;: la réparation le jour même
                    n&apos;est pas garantie.
                  </>
                )
              }
            />
            <div className="mt-4">
              <PrimaryButton busy={busy} onClick={handleAccept}>
                {busy
                  ? isEn
                    ? "Saving…"
                    : "Enregistrement…"
                  : isEn
                    ? `Accept ${tuesdayDay}`
                    : `Accepter ${lowerFirst(tuesdayDay)}`}
              </PrimaryButton>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-muted)]">
              {isEn ? (
                <>
                  If you do not reply, nothing changes: we will come on {saturdayDay},{" "}
                  <span className="whitespace-nowrap tabular-nums">{target.saturdaySlotFr}</span>.
                </>
              ) : (
                <>
                  Sans réponse de votre part, rien ne change&nbsp;: nous venons{" "}
                  {lowerFirst(saturdayDay)},{" "}
                  <span className="whitespace-nowrap tabular-nums">{target.saturdaySlotFr}</span>.
                </>
              )}
            </p>
          </div>
        ) : isInvalidated ? (
          <div className="px-5 py-4 text-sm leading-relaxed">
            <p className="font-semibold text-[var(--caution-ink)]">
              {isEn
                ? "Tuesday's visit is no longer available"
                : "Le passage de mardi n'est plus possible"}
            </p>
            {withdrawn.length > 0 ? (
              <p className="mt-1 text-[var(--ink-muted)]">{withdrawn.join(" ")}</p>
            ) : null}
            <p className="mt-1 text-[var(--ink-muted)]">
              {isEn ? (
                <>
                  We will still come as planned on {saturdayDay},{" "}
                  <span className="whitespace-nowrap tabular-nums">{target.saturdaySlotFr}</span>.
                </>
              ) : (
                <>
                  Nous venons comme prévu {lowerFirst(saturdayDay)},{" "}
                  <span className="whitespace-nowrap tabular-nums">{target.saturdaySlotFr}</span>.
                </>
              )}
            </p>
          </div>
        ) : pending.length > 0 ? (
          <div className="px-5 py-4 text-sm leading-relaxed">
            <p className="font-semibold text-[var(--ink)]">
              {isEn ? "No earlier visit available" : "Pas de passage plus tôt possible"}
            </p>
            <p className="mt-1 text-[var(--ink-muted)]">{pending.join(" ")}</p>
          </div>
        ) : (
          <div className="px-5 py-4 text-sm leading-relaxed">
            <p className="font-semibold text-[var(--ink)]">
              {isEn ? "No earlier visit yet" : "Pas de passage plus tôt pour l'instant"}
            </p>
            <p className="mt-1 text-[var(--ink-muted)]">
              {isEn
                ? `We are checking whether ${techFirstName} can come before Saturday. We will only offer an earlier date once the part is verified in her van, travel is validated, and site access is confirmed.`
                : `Nous vérifions si ${techFirstName} peut venir avant samedi. Nous ne vous proposerons une autre date qu'une fois la pièce vérifiée dans son véhicule, son arrivée validée et l'accès à votre établissement confirmé.`}
            </p>
          </div>
        )}
      </div>

      <footer className="border-t border-[var(--hairline)] px-5 py-3 text-xs leading-relaxed text-[var(--ink-subtle)]">
        <p>
          {isEn
            ? "Sandbox session: no customer is contacted and Brévane's real schedule is untouched."
            : "Session d'essai : aucun client n'est prévenu et le planning réel de Brévane n'est pas modifié."}
        </p>
        <p className="mt-1 font-[family-name:var(--font-mono)] tabular-nums">
          {target.planifId} · v{state.version}
        </p>
      </footer>
    </section>
  );
}
