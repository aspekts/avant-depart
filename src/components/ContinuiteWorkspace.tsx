"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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

const ACTOR_LABELS_FR: Record<string, string> = {
  technicien: "Technicien",
  dispatch: "Dispatch",
  client: "Client",
  systeme: "Système",
};

function cleanJournalNote(raw: string): string {
  return raw.replace(/^\[[a-z0-9_]+\]\s*/i, "");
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
    title: string;
    text: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const pollFailuresRef = useRef<number>(0);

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

  const loadSession = useCallback(async (sid: string, isPoll = false) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/continuite?sessionId=${encodeURIComponent(sid)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        pollFailuresRef.current += 1;
        setPollError((prev) => prev ?? "Synchronisation temporairement indisponible.");
        return;
      }
      const json = (await res.json()) as ContinuiteApiResponse;
      pollFailuresRef.current = 0;
      setData(json);
      if (isPoll) {
        setPollError(null);
      } else {
        setPollError(null);
      }
    } catch {
      pollFailuresRef.current += 1;
      setPollError((prev) => prev ?? "Réseau indisponible.");
    }
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    void loadSession(sessionId, false);
  }, [sessionId, loadSession]);

  // Live polling when Neon Postgres is active, with backoff on consecutive failures
  useEffect(() => {
    if (!sessionId || data?.storageMode !== "neon_postgres") return;
    let cancelled = false;
    let timerId: number;

    const schedule = () => {
      const delay = pollFailuresRef.current > 0 ? 5000 : 1500;
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        await loadSession(sessionId, true);
        if (!cancelled) schedule();
      }, delay);
    };
    schedule();

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [sessionId, data?.storageMode, loadSession]);

  const dispatchAction = async (action: ContinuiteAction, note?: string) => {
    if (!sessionId || !data || busy) return;
    setBusy(true);
    setBanner(null);
    setActionError(null);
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

      let json: {
        ok?: boolean;
        reasonFr?: string;
        state?: ContinuiteState;
      } | null = null;
      try {
        json = (await res.json()) as {
          ok?: boolean;
          reasonFr?: string;
          state?: ContinuiteState;
        };
      } catch {
        setActionError("Le serveur a renvoyé une réponse inattendue.");
        return;
      }

      if (!res.ok || !json?.ok) {
        setBanner({
          tone: "refusal",
          title: "Action refusée",
          text: json?.reasonFr || "Action refusée par le moteur de décision.",
        });
      } else {
        const invalidated = json.state?.tuesdayOfferStatus === "invalidated";
        const isBlocker =
          action === "remove_part_from_van" ||
          action === "recurrence_0045" ||
          action === "set_arrival_infeasible";

        setBanner({
          tone: invalidated || isBlocker ? "caution" : "verified",
          title: invalidated
            ? "Proposition mardi annulée — samedi maintenu"
            : isBlocker
              ? "Condition bloquée — samedi maintenu"
              : "Décision enregistrée",
          text: json.reasonFr || "Mise à jour enregistrée.",
        });
      }
      await loadSession(sessionId, false);
    } catch {
      setActionError("Échec réseau lors de l'enregistrement.");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setBanner(null);
    setActionError(null);
    try {
      const res = await fetch("/api/continuite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, reset: true }),
      });
      if (!res.ok) {
        setActionError("Impossible de réinitialiser la session (erreur serveur).");
        return;
      }
      const json = (await res.json()) as ContinuiteApiResponse;
      setData(json);
      setPollError(null);
      setBanner({
        tone: "verified",
        title: "Session réinitialisée",
        text: "Retour à l'état initial : samedi 5 décembre est maintenu.",
      });
    } catch {
      setActionError("Impossible de réinitialiser (erreur réseau).");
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

  const combinedNetworkError = actionError ?? pollError;

  return (
    <div className="min-h-screen bg-[var(--paper)] pb-12">
      <VentMasthead
        title="Sushi Kumo Nanterre — Arbitrage avant départ"
        subtitle="Vérifier les trois conditions avant de proposer un passage mardi, tout en gardant samedi garanti."
        rightSlot={
          <>
            <ActionButton tone="secondary" onClick={copyLink}>
              {copied ? "Lien copié" : "Partager"}
            </ActionButton>
            <ActionButton
              tone="quiet"
              aria-disabled={busy}
              onClick={() => void handleReset()}
            >
              Réinitialiser
            </ActionButton>
          </>
        }
      />

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        {/* Persistent live region so screen readers announce updates reliably */}
        <div aria-live="polite" aria-atomic="true" className={banner ? "mb-5" : "sr-only"}>
          {banner ? (
            <StatusCallout tone={banner.tone} title={banner.title}>
              {banner.text}
            </StatusCallout>
          ) : null}
        </div>

        {!data ? (
          <PaperSheet aria-label="Chargement du dossier">
            <p className="text-sm text-[var(--ink-muted)]">
              Chargement du dossier vérifié Sushi Kumo Nanterre…
            </p>
          </PaperSheet>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* CUSTOMER APPOINTMENT CARD — FIRST on 390px phones, sticky right on desktop */}
            <div className="order-first lg:sticky lg:top-6 lg:order-none lg:col-span-5">
              <CustomerAppointmentCard
                evidence={data.evidence}
                state={data.state}
                eligibility={data.eligibility}
                busy={busy}
                networkError={combinedNetworkError}
                onAcceptTuesday={() => void dispatchAction("accept_tuesday_offer")}
              />
            </div>

            {/* OPERATIONAL EVIDENCE & THREE EXPLICIT GATES */}
            <div className="space-y-5 lg:col-span-7">
              <PaperSheet aria-labelledby="dossier-cible-heading">
                <h2 id="dossier-cible-heading" className="text-lg font-bold text-[var(--ink)]">
                  Dossier en attente : {data.evidence.target.clientNom}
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
                    value={`${data.evidence.target.partRef} — ${data.evidence.target.partLibelle}`}
                  />
                  <KeyValueRow
                    label="Stock dépôts (Gennevilliers / Vénissieux)"
                    value={`${data.evidence.target.warehouseGennevilliersQty} / ${data.evidence.target.warehouseVenissieuxQty}`}
                    mono
                  />
                  <KeyValueRow
                    label="Stock théorique camion E064"
                    value={`${data.evidence.freeingReturn.vanStockDeclaredQty} unité (vérification physique requise)`}
                  />
                </div>
              </PaperSheet>

              {/* Gate 1: Explicit Release of PLAN-2026-0045 */}
              <PaperSheet aria-labelledby="gate-0045-heading">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="gate-0045-heading" className="text-base font-bold text-[var(--ink)]">
                    Libérer {data.evidence.freeingReturn.techNom} pour mardi
                  </h2>
                  <p className="text-xs font-semibold text-[var(--ink-muted)]">
                    État :{" "}
                    {data.state.source0045Status === "released"
                      ? "Libéré par le dispatch"
                      : data.state.source0045Status === "recurrence_keep"
                        ? "Maintenu (récidive)"
                        : "En attente de validation"}
                  </p>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                  Sur{" "}
                  <span className="font-[family-name:var(--font-mono)] text-[var(--ink)]">
                    {data.evidence.freeingReturn.planifId}
                  </span>{" "}
                  ({data.evidence.freeingReturn.dateLabelFr}, {data.evidence.freeingReturn.slotFr},
                  tech {data.evidence.freeingReturn.techId}), l&apos;intervention{" "}
                  <span className="font-[family-name:var(--font-mono)] text-[var(--ink)]">
                    {data.evidence.freeingReturn.resolvedId}
                  </span>{" "}
                  du {data.evidence.freeingReturn.resolvedDate} (tech{" "}
                  {data.evidence.freeingReturn.resolvedTechId}) indique déjà la pose de{" "}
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
                    aria-disabled={busy || data.state.source0045Status === "released"}
                    onClick={() => {
                      if (data.state.source0045Status !== "released") {
                        void dispatchAction("release_0045");
                      }
                    }}
                  >
                    Libérer le créneau de mardi
                  </ActionButton>
                  <ActionButton
                    tone="danger"
                    aria-disabled={busy}
                    onClick={() => void dispatchAction("recurrence_0045")}
                  >
                    Signaler une récidive
                  </ActionButton>
                </div>
              </PaperSheet>

              {/* Gate 2: Physical Confirmation of REGUL-VUL-107 */}
              <PaperSheet aria-labelledby="gate-part-heading">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="gate-part-heading" className="text-base font-bold text-[var(--ink)]">
                    Confirmer la pièce dans le camion
                  </h2>
                  <p className="text-xs font-semibold text-[var(--ink-muted)]">
                    État :{" "}
                    {data.state.partStatus === "confirmed_in_van"
                      ? "Confirmée en main"
                      : data.state.partStatus === "missing_removed"
                        ? "Absente / retirée"
                        : "Non vérifiée"}
                  </p>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                  Le stock théorique indique 1{" "}
                  <span className="font-[family-name:var(--font-mono)] text-[var(--ink)]">
                    {data.evidence.target.partRef}
                  </span>{" "}
                  chez {data.evidence.freeingReturn.techId}. Sans confirmation physique, aucune
                  proposition mardi n&apos;est ouverte ; retirer la pièce invalide aussitôt mardi
                  et maintient samedi.
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <ActionButton
                    tone={data.state.partStatus === "confirmed_in_van" ? "secondary" : "primary"}
                    aria-disabled={busy || data.state.partStatus === "confirmed_in_van"}
                    onClick={() => {
                      if (data.state.partStatus !== "confirmed_in_van") {
                        void dispatchAction("confirm_part_in_van");
                      }
                    }}
                  >
                    Confirmer la pièce en main
                  </ActionButton>
                  <ActionButton
                    tone="danger"
                    aria-disabled={busy}
                    onClick={() => void dispatchAction("remove_part_from_van")}
                  >
                    Retirer la pièce
                  </ActionButton>
                </div>
              </PaperSheet>

              {/* Gate 3: Arrival Feasibility + 0064 Collision Guard */}
              <PaperSheet aria-labelledby="gate-arrival-heading">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="gate-arrival-heading" className="text-base font-bold text-[var(--ink)]">
                    Valider l&apos;arrivée mardi 13h30 à Nanterre
                  </h2>
                  <p className="text-xs font-semibold text-[var(--ink-muted)]">
                    État : {data.state.arrivalFeasible ? "Trajet validé" : "À valider"}
                  </p>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                  {data.evidence.freeingReturn.techNom} ({data.evidence.freeingReturn.techId}) est
                  en poste le 1er décembre sans autre P1 sur 13h30–15h30. Le dispatch confirme que
                  le trajet vers Nanterre (92000) tient dans le créneau.
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <ActionButton
                    tone={data.state.arrivalFeasible ? "secondary" : "primary"}
                    aria-disabled={busy || data.state.arrivalFeasible}
                    onClick={() => {
                      if (!data.state.arrivalFeasible) {
                        void dispatchAction("set_arrival_feasible");
                      }
                    }}
                  >
                    Valider l&apos;arrivée mardi 13h30
                  </ActionButton>
                  <ActionButton
                    tone="danger"
                    aria-disabled={busy}
                    onClick={() => void dispatchAction("set_arrival_infeasible")}
                  >
                    Trajet non faisable
                  </ActionButton>
                </div>

                <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--inset)] p-3 text-xs leading-relaxed text-[var(--ink-muted)]">
                  <p className="font-semibold text-[var(--ink)]">
                    Garde-fou chevauchement ({data.evidence.collisionGuard.planifId} /{" "}
                    {data.evidence.collisionGuard.overlapPlanifId})
                  </p>
                  <p className="mt-1">{data.evidence.collisionGuard.reasonFr}</p>
                </div>
              </PaperSheet>

              {/* Plain-French Audit Trail */}
              <PaperSheet aria-labelledby="journal-heading">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="journal-heading" className="text-base font-bold text-[var(--ink)]">
                    Journal des décisions
                  </h2>
                  <p className="text-xs text-[var(--ink-subtle)] tabular-nums">
                    Version {data.state.version}
                    {data.events.length > 6
                      ? ` · 6 dernières sur ${data.events.length}`
                      : ` · ${data.events.length} entrée${data.events.length > 1 ? "s" : ""}`}
                  </p>
                </div>
                <ul className="mt-3 space-y-2 text-xs">
                  {data.events.slice(0, 6).map((ev) => (
                    <li
                      key={ev.eventId}
                      className="rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2"
                    >
                      <span className="font-semibold text-[var(--ink)] tabular-nums">
                        {ACTOR_LABELS_FR[ev.actor] ?? ev.actor} · v{ev.version}
                      </span>
                      <p className="mt-0.5 text-[var(--ink-muted)]">
                        {cleanJournalNote(ev.noteFr)}
                      </p>
                    </li>
                  ))}
                </ul>
              </PaperSheet>
            </div>
          </div>
        )}
      </main>

      <footer className="mx-auto mt-10 max-w-5xl border-t border-[var(--hairline)] px-4 pt-4 text-xs text-[var(--ink-subtle)] sm:px-6">
        Session de démonstration isolée · Aucun contact client réel ·{" "}
        {data?.storageMode === "neon_postgres"
          ? "Persistance Neon Postgres active (synchronisation 1,5 s)"
          : "Mode mémoire locale"}
      </footer>
    </div>
  );
}
