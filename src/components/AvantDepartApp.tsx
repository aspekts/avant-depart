"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ActorRole,
  CaseStatus,
  CaseWithEvidence,
  DecisionAction,
  DecisionEvent,
  EvidenceBundle,
  IntentSuggestion,
} from "@/lib/types";

interface CasesApiResponse {
  storageMode: "neon_postgres" | "memory_sandbox";
  bundle: EvidenceBundle;
  cases: CaseWithEvidence[];
  events: DecisionEvent[];
}

const STATUS_META: Record<
  CaseStatus,
  { labelFr: string; badgeClass: string; descFr: string }
> = {
  keep: {
    labelFr: "Déplacement maintenu",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
    descFr: "Récidive ou arbitrage dispatch : le technicien part sur site.",
  },
  review_and_keep: {
    labelFr: "À vérifier — maintenu par défaut",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    descFr: "Tant qu'aucune validation dispatch n'a eu lieu, le créneau reste maintenu.",
  },
  release_proposed: {
    labelFr: "Libération proposée (attente dispatch)",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-300",
    descFr: "Preuve stricte confirmée côté terrain : requiert validation explicite du dispatch.",
  },
  released: {
    labelFr: "Créneau libéré (bac à sable)",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    descFr: "Validé explicitement par le dispatch — aucun client contacté.",
  },
};

function makeClientSessionId(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export default function AvantDepartApp() {
  const [sessionId, setSessionId] = useState<string>("");
  const [tab, setTab] = useState<"terrain" | "dispatch" | "offre">("terrain");
  const [data, setData] = useState<CasesApiResponse | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string>("PLAN-2026-0064");
  const [noteInput, setNoteInput] = useState<string>("");
  const [intentSuggestion, setIntentSuggestion] = useState<IntentSuggestion | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Initialize unguessable session ID from ?s= or generate one
  useEffect(() => {
    const url = new URL(window.location.href);
    const fromUrl = url.searchParams.get("s");
    if (fromUrl && /^[A-Za-z0-9_-]{16,64}$/.test(fromUrl)) {
      setSessionId(fromUrl);
      return;
    }
    const fresh = makeClientSessionId();
    url.searchParams.set("s", fresh);
    window.history.replaceState({}, "", url.toString());
    setSessionId(fresh);
  }, []);

  const fetchCases = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/cases?sessionId=${encodeURIComponent(sid)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as CasesApiResponse;
      setData(json);
    } catch {
      // Transient polling error ignored; next tick retries
    }
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    void fetchCases(sessionId);
  }, [sessionId, fetchCases]);

  // 1.5s polling path when Neon Postgres is active (enables live Phone <-> Dispatcher sync)
  useEffect(() => {
    if (!sessionId || data?.storageMode !== "neon_postgres") return;
    const id = window.setInterval(() => {
      void fetchCases(sessionId);
    }, 1500);
    return () => window.clearInterval(id);
  }, [sessionId, data?.storageMode, fetchCases]);

  const selected = useMemo(() => {
    if (!data) return null;
    return (
      data.cases.find((c) => c.evidence.caseId === selectedCaseId) ??
      data.cases[0] ??
      null
    );
  }, [data, selectedCaseId]);

  const sendDecision = async (
    item: CaseWithEvidence,
    actor: ActorRole,
    action: DecisionAction,
    note?: string,
  ) => {
    if (!sessionId || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          caseId: item.evidence.caseId,
          actor,
          action,
          expectedVersion: item.state.version,
          note: note ?? "",
        }),
      });
      const json = (await res.json()) as { ok: boolean; reasonFr: string; code?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ kind: "err", text: json.reasonFr || "Action refusée." });
      } else {
        setFeedback({ kind: "ok", text: json.reasonFr });
        setNoteInput("");
        setIntentSuggestion(null);
      }
      await fetchCases(sessionId);
    } catch {
      setFeedback({ kind: "err", text: "Erreur réseau lors de l'envoi." });
    } finally {
      setBusy(false);
    }
  };

  const runIntentHelper = async () => {
    if (!selected || !noteInput.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: selected.evidence.caseId,
          text: noteInput,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as IntentSuggestion;
        setIntentSuggestion(json);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, reset: true }),
      });
      await fetchCases(sessionId);
      setFeedback({ kind: "ok", text: "Session bac à sable réinitialisée." });
    } finally {
      setBusy(false);
    }
  };

  const copySessionUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      {/* Top Safety & Scope Header */}
      <header className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                AVANT DÉPART · BRÉVANE 2.0
              </span>
              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
                Bac à sable uniquement · Zéro contact réel
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                Stockage :{" "}
                {data?.storageMode === "neon_postgres"
                  ? "Neon Postgres (sync 1,5s)"
                  : "Mémoire locale (en attente DATABASE_URL)"}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              Contrôle avant départ sur revisites planifiées
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {data?.bundle.disclaimerFr ??
                "21/95 revisites sont des candidats à une revue stricte avant départ — jamais des trajets inutiles par défaut."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copySessionUrl}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedLink ? "Lien session copié ✓" : "Copier lien multi-écrans"}
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={busy}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Réinitialiser la démo
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setTab("terrain")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === "terrain"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            1. Téléphone Technicien (Terrain)
          </button>
          <button
            type="button"
            onClick={() => setTab("dispatch")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === "dispatch"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            2. Bureau Dispatch (Validation)
          </button>
          <button
            type="button"
            onClick={() => setTab("offre")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === "offre"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            3. Offre & Contrat CEO
          </button>
        </div>
      </header>

      {feedback && (
        <div
          role="status"
          className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.kind === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Case Selector Bar (shared across Terrain & Dispatch) */}
      {tab !== "offre" && data && (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.cases.map((item) => {
            const active = selected?.evidence.caseId === item.evidence.caseId;
            const meta = STATUS_META[item.state.status];
            return (
              <button
                key={item.evidence.caseId}
                type="button"
                onClick={() => {
                  setSelectedCaseId(item.evidence.caseId);
                  setIntentSuggestion(null);
                  setFeedback(null);
                }}
                className={`rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-slate-900 bg-white ring-2 ring-slate-900/10"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {item.evidence.caseId}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    v{item.state.version}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-slate-800">
                  {item.evidence.clientNom}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                  >
                    {meta.labelFr}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      item.evidence.sourceKind === "verified_brevane"
                        ? "bg-indigo-50 text-indigo-800"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {item.evidence.sourceKind === "verified_brevane"
                      ? "Vérifié Brévane"
                      : "Fixture"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* TAB 1: FRENCH PHONE TECHNICIAN VIEW */}
      {tab === "terrain" && selected && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="mx-auto max-w-md rounded-3xl border-4 border-slate-900 bg-white p-5 shadow-lg">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {selected.evidence.agence} · {selected.evidence.creneauPrevu}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900">
                    {selected.evidence.clientNom}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {selected.evidence.technicienNom} ({selected.evidence.technicienId}) ·{" "}
                    {selected.evidence.priorite}
                  </p>
                </div>
                <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs font-bold text-slate-800">
                  {selected.evidence.caseId}
                </span>
              </div>

              {/* Current Status Banner */}
              <div
                className={`mt-4 rounded-xl border p-3 ${
                  STATUS_META[selected.state.status].badgeClass
                }`}
              >
                <p className="text-xs font-bold uppercase">
                  Statut actuel (v{selected.state.version}) :{" "}
                  {STATUS_META[selected.state.status].labelFr}
                </p>
                <p className="mt-1 text-xs">
                  {STATUS_META[selected.state.status].descFr}
                </p>
              </div>

              {/* Overlap Warning */}
              {selected.evidence.overlapPlanifId && (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <p className="font-bold">
                    Conflit de créneau détecté ({selected.evidence.overlapCreneau})
                  </p>
                  <p className="mt-0.5">
                    {selected.evidence.technicienId} est déjà en cours sur{" "}
                    <span className="font-mono font-semibold">
                      {selected.evidence.overlapPlanifId}
                    </span>{" "}
                    ({selected.evidence.overlapClientNom},{" "}
                    {selected.evidence.overlapPriorite}).
                  </p>
                </div>
              )}

              {/* Pre-departure Strict Evidence Card */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <p className="font-bold text-slate-900">
                  Preuve avant départ — {selected.evidence.equipementId} (
                  {selected.evidence.equipementType})
                </p>
                <ul className="mt-2 space-y-1.5 text-slate-700">
                  <li>
                    <span className="font-semibold">Origine :</span>{" "}
                    <span className="font-mono">{selected.evidence.interventionOrigine}</span> (
                    {selected.evidence.origineDate}) — {selected.evidence.origineSymptome}
                  </li>
                  <li>
                    <span className="font-semibold">Pièce attendue :</span>{" "}
                    <span className="font-mono">{selected.evidence.pieceAttendue}</span> (
                    {selected.evidence.pieceLibelle})
                  </li>
                  {selected.evidence.hasStrictProof ? (
                    <li className="rounded-lg bg-emerald-50 p-2 text-emerald-900">
                      <span className="font-bold">Résolution ultérieure vérifiée :</span>{" "}
                      <span className="font-mono font-semibold">
                        {selected.evidence.subsequentResolvedId}
                      </span>{" "}
                      ({selected.evidence.subsequentResolvedDate}, tech{" "}
                      {selected.evidence.subsequentResolvedTech}) — pièce posée :{" "}
                      <span className="font-mono font-semibold">
                        {selected.evidence.subsequentInstalledParts.join(", ")}
                      </span>
                      .
                      {selected.evidence.subsequentNoteFr && (
                        <span className="mt-1 block italic">
                          « {selected.evidence.subsequentNoteFr} »
                        </span>
                      )}
                    </li>
                  ) : (
                    <li className="rounded-lg bg-amber-50 p-2 text-amber-900">
                      <span className="font-bold">Aucune preuve stricte :</span> aucune
                      intervention résolue avec pose de la même pièce. Le déplacement reste
                      maintenu par défaut.
                    </li>
                  )}
                </ul>
              </div>

              {/* Typed / Optional AI Intent Helper (Never Authorizes Writes) */}
              <div className="mt-4 rounded-xl border border-slate-200 p-3">
                <label
                  htmlFor="terrain-note"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Retour rapide technicien (texte libre — sans micro requis)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="terrain-note"
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Ex. : Panne revenue ce matin / Client confirme OK"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={runIntentHelper}
                    disabled={busy || !noteInput.trim()}
                    className="shrink-0 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200 disabled:opacity-50"
                  >
                    Analyser
                  </button>
                </div>
                {intentSuggestion && (
                  <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-xs text-indigo-950">
                    <p className="font-bold">
                      Suggestion ({intentSuggestion.source}) : {intentSuggestion.labelFr}
                    </p>
                    <p className="mt-0.5">{intentSuggestion.rationaleFr}</p>
                    <p className="mt-1 text-[11px] text-indigo-800">
                      Lecture seule : aucune écriture automatique. Cliquez un bouton ci-dessous.
                    </p>
                  </div>
                )}
              </div>

              {/* Explicit Deterministic Action Buttons */}
              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    sendDecision(selected, "technicien", "signal_recurrence", noteInput)
                  }
                  className="w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Récidive / Panne revenue → Maintenir le déplacement
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    sendDecision(selected, "technicien", "signal_uncertainty", noteInput)
                  }
                  className="w-full rounded-xl border border-amber-400 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                >
                  Doute / À vérifier → Maintenir par sécurité
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    sendDecision(selected, "technicien", "propose_release", noteInput)
                  }
                  className="w-full rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-50"
                >
                  Confirmé résolu → Proposer libération au dispatch
                </button>
                <p className="text-center text-[11px] text-slate-500">
                  Le technicien ne libère jamais un créneau seul : le dispatch doit valider.
                </p>
              </div>
            </div>
          </div>

          {/* Right Context Panel: Evidence Details & Rules */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Détail de la preuve & règle déterministe
                </h3>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {selected.evidence.sourceLabelFr}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-700">{selected.evidence.summaryFr}</p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-500">Récidive</p>
                  <p className="mt-1 text-sm font-bold text-rose-700">→ Maintenir (keep)</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-500">Doute / sans preuve</p>
                  <p className="mt-1 text-sm font-bold text-amber-800">
                    → Vérifier & maintenir
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-500">
                    Preuve stricte confirmée
                  </p>
                  <p className="mt-1 text-sm font-bold text-sky-800">
                    → Proposition → Validation dispatch
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold text-slate-900">
                Journal d&apos;audit de la session ({data?.events.length ?? 0} événements)
              </h3>
              <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
                {(data?.events ?? []).map((ev) => (
                  <div
                    key={ev.eventId}
                    className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {ev.caseId} · v{ev.expectedVersion}→v{ev.newVersion}
                      </span>
                      <span className="text-slate-500">
                        {ev.actor} · {ev.action}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-700">{ev.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FRENCH DISPATCHER VIEW */}
      {tab === "dispatch" && data && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  File d&apos;arbitrage Dispatch — Revue stricte ({data.bundle.strictReviewCandidates}
                  /{data.bundle.totalRevisites} candidats)
                </h2>
                <p className="text-xs text-slate-600">
                  Écriture atomique contrôlée par version (optimistic concurrency). Seule votre
                  validation explicite libère un créneau en bac à sable.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchCases(sessionId)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Rafraîchir maintenant
              </button>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {data.cases.map((item) => {
                const meta = STATUS_META[item.state.status];
                const canApprove =
                  item.state.status === "release_proposed" && item.evidence.hasStrictProof;
                return (
                  <div
                    key={item.evidence.caseId}
                    className="flex flex-col justify-between gap-4 py-4 md:flex-row md:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {item.evidence.caseId}
                        </span>
                        <span className="text-sm font-semibold text-slate-800">
                          {item.evidence.clientNom}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                        >
                          {meta.labelFr} (v{item.state.version})
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {item.evidence.sourceLabelFr}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {item.evidence.agence} · {item.evidence.creneauPrevu} · Tech{" "}
                        {item.evidence.technicienId} · {item.evidence.equipementId} · Pièce{" "}
                        <span className="font-mono">{item.evidence.pieceAttendue}</span>
                        {item.evidence.subsequentResolvedId
                          ? ` · Résolu via ${item.evidence.subsequentResolvedId}`
                          : " · Aucune preuve de pose ultérieure"}
                      </p>
                      {item.evidence.overlapPlanifId && (
                        <p className="text-xs font-semibold text-amber-800">
                          Chevauchement actif : {item.evidence.overlapPlanifId} (
                          {item.evidence.overlapClientNom}) sur {item.evidence.overlapCreneau}
                        </p>
                      )}
                      <p className="text-xs text-slate-500">
                        Dernière note ({item.state.lastActor}) : {item.state.lastNote}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          sendDecision(
                            item,
                            "dispatch",
                            "dispatcher_approve_release",
                            "Validation explicite dispatch en bac à sable.",
                          )
                        }
                        className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                          canApprove
                            ? "bg-emerald-700 text-white hover:bg-emerald-800"
                            : "border border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200"
                        }`}
                      >
                        Valider libération créneau
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          sendDecision(
                            item,
                            "dispatch",
                            "dispatcher_keep",
                            "Arbitrage dispatch : maintien du déplacement.",
                          )
                        }
                        className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
                      >
                        Maintenir le trajet
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SAFEGUARD-COMPLIANT CEO OFFER */}
      {tab === "offre" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-900">
                OFFRE COMPATIBLE PROCÉDURE DE SAUVEGARDE (SEUIL &lt; 10 000 € CAPEX)
              </span>
              <h2 className="mt-2 text-xl font-bold text-slate-900">
                Proposition commerciale Brévane 2.0 — Avant Départ (Paris &amp; Lyon)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Conçue pour 150 collaborateurs (62 techniciens, 4 planificateurs) sous
                contrainte stricte zéro embauche / zéro licenciement.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Déploiement Phase 1 (14 jours)
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">9 500 € HT</p>
              <p className="mt-1 text-xs text-slate-600">
                Structuré sous le plafond de 10 000 € de l&apos;administratrice judiciaire :
                connecteurs lecture seule Sellsy/Sage + EBP/Lyon, contrôle avant départ.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Abonnement exploitation (Paris + Lyon)
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">3 900 € HT / mois</p>
              <p className="mt-1 text-xs text-slate-600">
                Couvre les 62 techniciens (téléphone existant, sans licence app additionnelle)
                et les 2 agences, pour moins qu&apos;un seul recrutement bloqué.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Périmètre vérifié (sans économies inventées)
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">21 / 95 revisites</p>
              <p className="mt-1 text-xs text-slate-600">
                Candidats à une revue stricte avant départ sur la semaine du 01–05/12/2026
                (dont PLAN-2026-0064 en chevauchement P1 avec PLAN-2026-0147).
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <p className="font-bold">Garde-fous contractuels &amp; opérationnels</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              <li>
                Aucune annulation automatique : récidive = maintien, doute = maintien, seule
                une validation explicite du dispatch libère un créneau.
              </li>
              <li>
                Zéro recrutement, zéro licenciement, zéro matériel spécifique (téléphone
                existant du technicien).
              </li>
              <li>
                Auditabilité complète de chaque décision (journal versionné immuable).
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
