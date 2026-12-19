"use client";

import React, { useCallback, useEffect, useState } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type {
  ContinuiteAction,
  ContinuiteState,
  OfferEligibility,
} from "@/lib/continuite-engine";
import type { ContinuiteEventRecord } from "@/lib/continuite-store";
import { CustomerAppointmentCard } from "./CustomerAppointmentCard";
import { ActionButton, KeyValueRow, PaperSheet, StatusCallout } from "./ui/Primitives";
import { VentMasthead } from "./ui/VentMasthead";

interface ContinuiteApiResponse {
  storageMode: "neon_postgres" | "memory_sandbox";
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  events: ContinuiteEventRecord[];
}

function makeClientSessionId(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export default function ContinuiteWorkspace() {
  const [sessionId, setSessionId] = useState<string>("");
  const [data, setData] = useState<ContinuiteApiResponse | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{
    tone: "verified" | "refusal" | "caution";
    text: string;
  } | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    const existing = url.searchParams.get("s");
    if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) {
      setSessionId(existing);
      return;
    }
    const fresh = makeClientSessionId();
    url.searchParams.set("s", fresh);
    window.history.replaceState({}, "", url.toString());
    setSessionId(fresh);
  }, []);

  const loadSession = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/continuite?sessionId=${encodeURIComponent(sid)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setNetworkError("Impossible de joindre le serveur (HTTP " + res.status + ").");
        return;
      }
      const json = (await res.json()) as ContinuiteApiResponse;
      setData(json);
      setNetworkError(null);
    } catch {
      setNetworkError("Réseau indisponible.");
    }
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    void loadSession(sessionId);
  }, [sessionId, loadSession]);

  // Live 1.5s polling when Neon Postgres is active
  useEffect(() => {
    if (!sessionId || data?.storageMode !== "neon_postgres") return;
    const timer = window.setInterval(() => {
      void loadSession(sessionId);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [sessionId, data?.storageMode, loadSession]);

  const dispatchAction = async (action: ContinuiteAction, note?: string) => {
    if (!sessionId || !data || busy) return;
    setBusy(true);
    setBanner(null);
    setNetworkError(null);
    try {
      const res = await fetch("/api/continuite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          action,
          expectedVersion: data.state.version,
          note,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        reasonFr: string;
        code?: string;
      };
      if (!res.ok || !json.ok) {
        setBanner({
          tone: "refusal",
          text: json.reasonFr || "Action refusée par le moteur de décision.",
        });
      } else {
        setBanner({
          tone:
            action === "remove_part_from_van" ||
            action === "recurrence_0045" ||
            action === "set_arrival_infeasible"
              ? "caution"
              : "verified",
          text: json.reasonFr,
        });
      }
      await loadSession(sessionId);
    } catch {
      setNetworkError("Échec réseau lors de l'enregistrement.");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setBanner(null);
    setNetworkError(null);
    try {
      const res = await fetch("/api/continuite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, reset: true }),
      });
      if (res.ok) {
        const json = (await res.json()) as ContinuiteApiResponse;
        setData(json);
        setBanner({
          tone: "verified",
          text: "Session réinitialisée : retour à l'état initial (samedi maintenu).",
        });
      }
    } catch {
      setNetworkError("Impossible de réinitialiser (erreur réseau).");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="min-h-screen bg-[var(--paper)] pb-14">
      <VentMasthead
        title="Sushi Kumo Nanterre — Arbitrage avant départ"
        subtitle="Vérifier si une revisite déjà résolue libère Émilie Breton (E064) avec REGUL-VUL-107 en camion, avant toute proposition mardi. Samedi reste maintenu jusqu'à confirmation."
        storageLabel={
          data?.storageMode === "neon_postgres"
            ? "Neon Postgres actif (sync 1,5 s)"
            : "Mémoire locale (en attente DATABASE_URL)"
        }
        rightSlot={
          <>
            <ActionButton tone="secondary" onClick={copyLink}>
              {copied ? "Lien copié" : "Partager la session"}
            </ActionButton>
            <ActionButton tone="quiet" onClick={handleReset} disabled={busy}>
              Réinitialiser
            </ActionButton>
          </>
        }
      />

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        {banner ? (
          <div className="mb-5">
            <StatusCallout
              tone={banner.tone}
              title={
                banner.tone === "refusal"
                  ? "Refus du moteur de décision"
                  : banner.tone === "caution"
                    ? "Créneau mardi invalidé — maintien de sécurité"
                    : "Mise à jour enregistrée"
              }
              role={banner.tone === "refusal" ? "alert" : "status"}
            >
              {banner.text}
            </StatusCallout>
          </div>
        ) : null}

        {!data ? (
          <PaperSheet>
            <p className="text-sm text-[var(--ink-muted)]">
              Chargement du dossier vérifié Sushi Kumo Nanterre…
            </p>
          </PaperSheet>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* LEFT COLUMN: Operational Evidence & Three Explicit Gates */}
            <div className="space-y-5 lg:col-span-7">
              {/* Target Case Summary */}
              <PaperSheet>
                <h2 className="text-lg font-bold text-[var(--ink)]">
                  Dossier bloqué : {data.evidence.target.clientNom}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  Contrat {data.evidence.target.contratId} ({data.evidence.target.contratFormule}) ·{" "}
                  {data.evidence.target.equipementType} {data.evidence.target.equipementMarque}{" "}
                  {data.evidence.target.equipementModele} ({data.evidence.target.equipementId}).
                  Origine {data.evidence.target.origineId} du {data.evidence.target.origineDate}.
                </p>

                <div className="mt-4">
                  <KeyValueRow
                    label="Créneau actuel (en attente pièce)"
                    value={`${data.evidence.target.saturdayDateLabelFr} · ${data.evidence.target.saturdaySlotFr}`}
                  />
                  <KeyValueRow
                    label="Pièce manquante"
                    value={`${data.evidence.target.partRef} (${data.evidence.target.partLibelle})`}
                  />
                  <KeyValueRow
                    label="Stock dépôts (Gennevilliers / Vénissieux)"
                    value={`${data.evidence.target.warehouseGennevilliersQty} / ${data.evidence.target.warehouseVenissieuxQty}`}
                    mono
                  />
                  <KeyValueRow
                    label="Stock théorique camion E064"
                    value={`${data.evidence.freeingReturn.vanStockDeclaredQty} unité (à confirmer physiquement)`}
                  />
                </div>
              </PaperSheet>

              {/* Gate 1: Explicit Release of PLAN-2026-0045 */}
              <PaperSheet>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold text-[var(--ink)]">
                    Libération explicite de {data.evidence.freeingReturn.planifId} (libère{" "}
                    {data.evidence.freeingReturn.techId})
                  </h2>
                  <span className="text-xs font-semibold text-[var(--ink-muted)]">
                    {data.state.source0045Status === "released"
                      ? "Libéré par le dispatch"
                      : data.state.source0045Status === "recurrence_keep"
                        ? "Maintenu (récidive)"
                        : "En attente de décision"}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                  {data.evidence.freeingReturn.techNom} ({data.evidence.freeingReturn.techId}) est
                  planifiée le {data.evidence.freeingReturn.dateLabelFr} (
                  {data.evidence.freeingReturn.slotFr}) chez{" "}
                  {data.evidence.freeingReturn.clientNom} ({data.evidence.freeingReturn.equipementId}
                  ). Preuve stricte : {data.evidence.freeingReturn.resolvedId} (
                  {data.evidence.freeingReturn.resolvedDate}, tech{" "}
                  {data.evidence.freeingReturn.resolvedTechId}) a déjà posé{" "}
                  <span className="font-[family-name:var(--font-mono)] text-[var(--ink)]">
                    {data.evidence.freeingReturn.expectedPartRef}
                  </span>
                  .
                </p>
                <p className="mt-1.5 text-xs text-[var(--ink-subtle)]">
                  Compte-rendu vérifié : « {data.evidence.freeingReturn.resolvedNoteFr} »
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <ActionButton
                    tone={data.state.source0045Status === "released" ? "secondary" : "primary"}
                    disabled={busy || data.state.source0045Status === "released"}
                    onClick={() => void dispatchAction("release_0045")}
                  >
                    Libérer {data.evidence.freeingReturn.planifId} (libérer E064)
                  </ActionButton>
                  <ActionButton
                    tone="danger"
                    disabled={busy}
                    onClick={() => void dispatchAction("recurrence_0045")}
                  >
                    Signaler récidive sur 0045 (maintenir)
                  </ActionButton>
                </div>
              </PaperSheet>

              {/* Gate 2: Physical Confirmation of REGUL-VUL-107 */}
              <PaperSheet>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold text-[var(--ink)]">
                    Confirmation physique de {data.evidence.target.partRef} dans le camion{" "}
                    {data.evidence.freeingReturn.techId}
                  </h2>
                  <span className="text-xs font-semibold text-[var(--ink-muted)]">
                    {data.state.partStatus === "confirmed_in_van"
                      ? "Confirmée en main"
                      : data.state.partStatus === "missing_removed"
                        ? "Absente / retirée"
                        : "Non confirmée"}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                  Le fichier stock indique 1 unité théorique, mais aucune proposition mardi ne
                  peut partir sans vérification physique. Retirer la pièce invalide immédiatement
                  l&apos;offre mardi et préserve samedi.
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <ActionButton
                    tone={data.state.partStatus === "confirmed_in_van" ? "secondary" : "primary"}
                    disabled={busy || data.state.partStatus === "confirmed_in_van"}
                    onClick={() => void dispatchAction("confirm_part_in_van")}
                  >
                    Confirmer REGUL-VUL-107 en camion
                  </ActionButton>
                  <ActionButton
                    tone="danger"
                    disabled={busy}
                    onClick={() => void dispatchAction("remove_part_from_van")}
                  >
                    Retirer la pièce (invalider mardi)
                  </ActionButton>
                </div>
              </PaperSheet>

              {/* Gate 3: Arrival Feasibility + 0064 Collision Guard */}
              <PaperSheet>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold text-[var(--ink)]">
                    Faisabilité d&apos;arrivée &amp; garde-fou chevauchement
                  </h2>
                  <span className="text-xs font-semibold text-[var(--ink-muted)]">
                    {data.state.arrivalFeasible ? "Mardi 13h30 faisable" : "Arrivée bloquée"}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                  Émilie Breton ({data.evidence.freeingReturn.techId}) est en poste le 1er déc.
                  sans autre P1 sur 13h30–15h30 pour Nanterre (92000).
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  {data.state.arrivalFeasible ? (
                    <ActionButton
                      tone="secondary"
                      disabled={busy}
                      onClick={() => void dispatchAction("set_arrival_infeasible")}
                    >
                      Simuler arrivée non faisable
                    </ActionButton>
                  ) : (
                    <ActionButton
                      tone="primary"
                      disabled={busy}
                      onClick={() => void dispatchAction("set_arrival_feasible")}
                    >
                      Rétablir faisabilité mardi 13h30
                    </ActionButton>
                  )}
                </div>

                {/* Verified 0064 Collision Guard Note */}
                <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--inset)] p-3 text-xs leading-relaxed text-[var(--ink-muted)]">
                  <p className="font-semibold text-[var(--ink)]">
                    Garde-fou vérifié ({data.evidence.collisionGuard.planifId} /{" "}
                    {data.evidence.collisionGuard.overlapPlanifId})
                  </p>
                  <p className="mt-1">{data.evidence.collisionGuard.reasonFr}</p>
                </div>
              </PaperSheet>

              {/* Compact Versioned Audit Trail */}
              <PaperSheet>
                <h2 className="text-base font-bold text-[var(--ink)]">
                  Journal versionné ({data.events.length} entrées · v{data.state.version})
                </h2>
                <ul className="mt-3 space-y-2 text-xs">
                  {data.events.slice(0, 6).map((ev) => (
                    <li
                      key={ev.eventId}
                      className="rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2"
                    >
                      <span className="font-[family-name:var(--font-mono)] font-semibold text-[var(--ink)]">
                        v{ev.version} · {ev.actor}
                      </span>
                      <p className="mt-0.5 text-[var(--ink-muted)]">{ev.noteFr}</p>
                    </li>
                  ))}
                </ul>
              </PaperSheet>
            </div>

            {/* RIGHT COLUMN: Customer Appointment Card (390px mobile-first) */}
            <div className="lg:sticky lg:top-6 lg:col-span-5">
              <CustomerAppointmentCard
                evidence={data.evidence}
                state={data.state}
                eligibility={data.eligibility}
                busy={busy}
                networkError={networkError}
                onAcceptTuesday={() => void dispatchAction("accept_tuesday_offer")}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
