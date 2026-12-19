"use client";

import { useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteAction, ContinuiteState } from "@/lib/continuite-engine";
import { DecisionPanel } from "./ui/DecisionPanel";
import { ActionButton } from "./ui/Primitives";

interface TerrainTaskViewProps {
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  locale: "fr" | "en";
  busy: boolean;
  onAction: (action: ContinuiteAction) => void;
  onBoard: () => void;
}

export function TerrainTaskView({ evidence, state, locale, busy, onAction, onBoard }: TerrainTaskViewProps) {
  const [unsure, setUnsure] = useState(false);
  const [reported, setReported] = useState(false);
  const en = locale === "en";
  const { freeingReturn: visit, target } = evidence;
  const recurrence = state.source0045Status === "recurrence_keep";
  const missing = state.partStatus === "missing_removed";
  const review = recurrence || state.source0045Status === "review_and_keep";
  const inventory = !review && state.partStatus !== "confirmed_in_van";
  const incident = state.tuesdayOfferStatus === "incident_dispatch_required";
  const booked = state.tuesdayOfferStatus === "confirmed";
  const paused = reported && (recurrence || missing);
  const handoff = paused || incident || (!review && !inventory);
  const back = en ? "Back to board" : "Retour au tableau";
  const fieldCheck = (action: ContinuiteAction) => {
    setUnsure(false);
    setReported(action === "recurrence_0045" || action === "remove_part_from_van");
    onAction(action);
  };

  return (
    <div className="decision-grid field-view">
      <section>
        {/* The page h1 already says "Contrôles terrain"; keep this heading for assistive tech only. */}
        <h2 className="sr-only">{en ? "What to check" : "Points à contrôler"}</h2>
        <div className="task" data-active={review && !handoff}>
          <h3>01 · Collectivia Paris-15e</h3>
          <code>{en ? "Tue 1 Dec" : "Mar. 1er déc."} · {visit.slotFr}</code>
          <p>{recurrence ? (en ? "Fault reported again. Keep the visit." : "Récidive signalée. Le retour reste prévu.")
            : review ? (en ? "Confirm the repair is still holding." : "Vérifiez que la panne n’est pas revenue.")
            : state.source0045Status === "released" ? (en ? "Visit released by planning." : "Retour libéré par la planification.")
            : (en ? "Repair verified. Planning decides on release." : "Résolution confirmée. Seul le planning peut libérer le créneau.")}</p>
          <details><summary>{en ? "Previous repair (FR)" : "Preuve de la réparation"}</summary>
            <code>{visit.resolvedDate.slice(0, 10)} · {visit.resolvedId}</code>
            <p>« {visit.resolvedNoteFr} »</p>
          </details>
          {!review && <button className="text-action" disabled={busy} onClick={() => fieldCheck("recurrence_0045")}>
            {en ? "Report a recurrence" : "Signaler une récidive"}</button>}
        </div>
        <div className="task" data-active={inventory && !handoff}>
          <h3>02 · {en ? "Part for Sushi Kumo" : "Pièce pour Sushi Kumo"}</h3>
          <code>{target.partRef}</code>
          <p>{missing ? (en ? "Reported missing." : "Pièce signalée absente.")
            : state.partStatus === "confirmed_in_van" ? (en ? "Physically verified in the van." : "Pièce en main dans le véhicule.")
            : en ? "Check the exact reference in the van." : "Contrôlez la référence exacte dans le véhicule."}</p>
          <details><summary>{en ? "Declared stock" : "Stock déclaré"}</summary>
            <p>{en ? "Van" : "Véhicule"} · {visit.vanStockDeclaredQty} — {en ? "Depots" : "Dépôts"} · {target.warehouseGennevilliersQty + target.warehouseVenissieuxQty}</p>
          </details>
          {state.partStatus === "confirmed_in_van" && <button className="text-action" disabled={busy} onClick={() => fieldCheck("remove_part_from_van")}>
            {en ? "Report missing part" : "Signaler la disparition de la pièce"}</button>}
        </div>
      </section>
      <DecisionPanel pose={incident ? "incident" : booked ? "confirmed" : paused ? "withdrawn" : handoff ? "awaiting-release" : review ? "review" : "inventory"}
        title={handoff ? (en ? "Next step" : "Suite du dossier")
          : review ? (en ? "Check the repair" : "Vérifier la réparation") : (en ? "Check the part" : "Vérifier la pièce")}
        owner={incident || (handoff && !paused) ? (en ? "Planning" : "Planification")
          : review ? (en ? "Step 1 of 2" : "Étape 1 sur 2") : (en ? "Step 2 of 2" : "Étape 2 sur 2")}
        question={incident ? (en ? "Incident after booking. Planning must take over." : "Incident après réservation. Le planning doit intervenir.")
          : paused ? (en ? "Tuesday is blocked. Saturday stays booked." : "Mardi est bloqué. Le rendez-vous de samedi reste prévu.")
          : booked ? (en ? "The customer accepted Tuesday." : "Le client a accepté mardi.")
          : handoff ? (en ? "Field checks recorded. Return to planning." : "Contrôles terrain enregistrés. Reprenez le dossier au tableau.")
          : review ? (en ? "Is the fault still resolved at Collectivia?" : "La panne chez Collectivia est-elle toujours résolue ?")
          : (en ? `Do you have ${target.partRef} in hand?` : `Avez-vous la pièce ${target.partRef} en main ?`)}>
        {handoff ? (
          <>
            <ActionButton tone="primary" size="large" onClick={onBoard}>{back}</ActionButton>
            {paused && !incident && <ActionButton onClick={() => setReported(false)}>
              {en ? "Check again" : "Refaire le contrôle"}
            </ActionButton>}
          </>
        ) : (
          <>
            <ActionButton tone="primary" size="large" disabled={busy}
              onClick={() => fieldCheck(review ? "confirm_0045_resolved" : "confirm_part_in_van")}>
              {review ? (en ? "Still resolved" : "Toujours résolu") : (en ? "I have the part in hand" : "J’ai la pièce en main")}
            </ActionButton>
            {!(review ? recurrence : missing) &&
              <ActionButton disabled={busy} onClick={() => fieldCheck(review ? "recurrence_0045" : "remove_part_from_van")}>
                {review ? (en ? "Fault has returned" : "Récidive constatée") : (en ? "Part missing" : "Pièce absente")}
              </ActionButton>}
            {review && !recurrence && <ActionButton tone="quiet" disabled={busy} onClick={() => setUnsure(true)}>
              {en ? "I don’t know" : "Je ne sais pas"}</ActionButton>}
            {unsure && review && <p role="status">{en ? "The visit stays booked until verified." : "Sans confirmation, le retour reste prévu."}</p>}
            <button className="text-action" onClick={onBoard}>{back}</button>
          </>
        )}
      </DecisionPanel>
    </div>
  );
}
