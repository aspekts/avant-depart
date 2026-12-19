"use client";

import React from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteState, OfferEligibility } from "@/lib/continuite-engine";
import { ActionButton, KeyValueRow, PaperSheet, StatusCallout } from "./ui/Primitives";

interface CustomerAppointmentCardProps {
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  busy: boolean;
  networkError: string | null;
  onAcceptTuesday: () => void;
}

/**
 * Customer-facing appointment card (390px mobile-first).
 * - One proposed time, one clear action, Saturday always visible.
 * - Uses shared warm-paper & workshop-green primitives only.
 * - Never promises a guaranteed fix or claims the historical visit moved.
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
  const isOffered =
    eligibility.canOfferTuesday && state.tuesdayOfferStatus === "offered";
  const isConfirmed = state.tuesdayOfferStatus === "confirmed";
  const isInvalidated = state.tuesdayOfferStatus === "invalidated";

  return (
    <PaperSheet className="w-full max-w-[420px]">
      <div className="border-b border-[var(--hairline)] pb-4">
        <p className="text-xs font-medium text-[var(--ink-subtle)]">
          Carte rendez-vous client · {target.contratId} ({target.contratFormule})
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-[var(--ink)]">
          {target.clientNom}
        </h2>
        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
          {target.equipementType} {target.equipementMarque} ({target.equipementId}) ·{" "}
          {target.adresse}
        </p>
      </div>

      {/* Preserved Saturday Appointment — ALWAYS VISIBLE */}
      <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--inset)] p-3.5">
        <p className="text-xs font-semibold text-[var(--ink-muted)]">
          {state.saturdayStatus === "preserved"
            ? "Rendez-vous initial maintenu"
            : "Rendez-vous initial remplacé en bac à sable"}
        </p>
        <p className="mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
          {target.saturdayDateLabelFr} · {target.saturdaySlotFr}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
          {state.saturdayStatus === "preserved"
            ? "Ce créneau de samedi reste garanti tant qu'un créneau plus tôt n'est pas confirmé."
            : "Le créneau de mardi remplace samedi uniquement dans cette session bac à sable ; le dossier historique reste intact."}
        </p>
      </div>

      {/* Network Error Banner */}
      {networkError ? (
        <div className="mt-4">
          <StatusCallout tone="refusal" title="Connexion interrompue" role="alert">
            {networkError} Votre rendez-vous de samedi reste maintenu.
          </StatusCallout>
        </div>
      ) : null}

      {/* Conditional Tuesday Offer OR Honest Refusal */}
      <div className="mt-4">
        {isConfirmed ? (
          <StatusCallout
            tone="verified"
            title="Créneau anticipé confirmé (bac à sable)"
            role="status"
          >
            <p className="font-semibold text-[var(--ink)] tabular-nums">
              {freeingReturn.dateLabelFr} · {freeingReturn.slotFr}
            </p>
            <p className="mt-1">
              Technicienne prévue : {freeingReturn.techNom} ({freeingReturn.techId}) avec la
              pièce {target.partRef} confirmée en camion.
            </p>
            <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
              Intervention sous réserve de diagnostic sur place : aucune garantie de réparation
              immédiate. Aucune écriture sur le planning historique Brévane.
            </p>
          </StatusCallout>
        ) : isOffered ? (
          <div className="rounded-[var(--radius-control)] border border-[var(--workshop-border)] bg-[var(--workshop-wash)] p-4">
            <p className="text-xs font-semibold text-[var(--workshop)]">
              Créneau anticipé disponible sous conditions
            </p>
            <p className="mt-1 text-lg font-bold text-[var(--ink)] tabular-nums">
              {freeingReturn.dateLabelFr} · {freeingReturn.slotFr}
            </p>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {freeingReturn.techNom} ({freeingReturn.techId}) dispose de la pièce{" "}
              <span className="font-[family-name:var(--font-mono)] font-medium text-[var(--ink)]">
                {target.partRef}
              </span>{" "}
              confirmée dans son véhicule.
            </p>

            <div className="mt-4">
              <ActionButton
                tone="primary"
                className="w-full"
                disabled={busy}
                onClick={onAcceptTuesday}
              >
                {busy ? "Enregistrement..." : "Accepter mardi 1er déc. (13h30 – 15h30)"}
              </ActionButton>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-muted)]">
              Si vous n&apos;acceptez pas, votre passage de samedi 5 décembre (15h30–17h30) reste
              inchangé. Passage sous réserve de diagnostic sur site (sans garantie de réparation
              immédiate).
            </p>
          </div>
        ) : (
          <StatusCallout
            tone={
              isInvalidated ||
              state.partStatus === "missing_removed" ||
              state.source0045Status === "recurrence_keep"
                ? "refusal"
                : "caution"
            }
            title={
              isInvalidated
                ? "Proposition mardi annulée — samedi maintenu"
                : "Aucun créneau plus tôt proposable pour l'instant"
            }
            role="status"
          >
            <ul className="mt-1 list-disc space-y-1 pl-4 text-sm">
              {eligibility.refusalReasonsFr.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs font-medium">
              Votre rendez-vous de {target.saturdayDateLabelFr} ({target.saturdaySlotFr}) reste
              pleinement maintenu.
            </p>
          </StatusCallout>
        )}
      </div>

      {/* Transparent Traceability Footer */}
      <div className="mt-4 border-t border-[var(--hairline)] pt-3">
        <KeyValueRow label="Dossier cible" value={target.planifId} mono />
        <KeyValueRow label="Pièce attendue" value={target.partRef} mono />
        <KeyValueRow label="Version dossier" value={`v${state.version}`} mono />
      </div>
    </PaperSheet>
  );
}
