"use client";

import React, { useEffect, useState } from "react";
import type { LyonCase, LyonReview, ValidatedLyonAssessment } from "@/lib/lyon-reader";

type ReviewerDecision = "pending" | "confirmed_link" | "rejected_link";

type CaseSummary = { planifId: string; clientNom: string; datePrevue: string; creneauPrevu: string };

const DEFAULT_PLANIF_ID = "PLAN-2026-0006";

function formatVisit(datePrevue: string, creneau: string, isEn: boolean): string {
  const d = new Date(`${datePrevue}T12:00:00Z`);
  const day = new Intl.DateTimeFormat(isEn ? "en-GB" : "fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(d);
  const slot = isEn ? creneau.replace("-", "–") : creneau.replace(/:/g, "h").replace("-", "–");
  return `${day} · ${slot}`;
}

export function LyonEvidenceCard({ locale = "fr" }: { locale?: "fr" | "en" }) {
  const isEn = locale === "en";

  const [planifId, setPlanifId] = useState(DEFAULT_PLANIF_ID);
  const [c, setCase] = useState<LyonCase | null>(null);
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [review, setReview] = useState<LyonReview | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [anthropicConfigured, setAnthropicConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [assessment, setAssessment] = useState<ValidatedLyonAssessment | null>(null);
  const [decision, setDecision] = useState<ReviewerDecision>("pending");

  useEffect(() => {
    let active = true;
    setAssessment(null);
    setDecision("pending");
    fetch(`/api/lyon-evidence?planifId=${encodeURIComponent(planifId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          json: {
            case?: LyonCase;
            cases?: CaseSummary[];
            review?: LyonReview;
            anthropicConfigured?: boolean;
          } | null,
        ) => {
          if (!active) return;
          if (!json?.case) {
            setLoadFailed(true);
            return;
          }
          setLoadFailed(false);
          setCase(json.case);
          setReview(json.review ?? null);
          if (json.cases) setCases(json.cases);
          if (typeof json.anthropicConfigured === "boolean") {
            setAnthropicConfigured(json.anthropicConfigured);
          }
        },
      )
      .catch(() => {
        if (active) {
          setLoadFailed(true);
          setAnthropicConfigured(false);
        }
      });
    return () => {
      active = false;
    };
  }, [planifId]);

  const runReader = async () => {
    if (!c) return;
    setLoading(true);
    try {
      const res = await fetch("/api/lyon-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planifId: c.planifId }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          planifId: string;
          assessment: ValidatedLyonAssessment;
          review: LyonReview;
          anthropicConfigured: boolean;
        };
        if (json.planifId === c.planifId) {
          setAssessment(json.assessment);
          setReview(json.review);
          setAnthropicConfigured(json.anthropicConfigured);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  if (!c) {
    return (
      <section className="mt-8 border-t-2 border-[var(--hairline-strong)] pt-6">
        <p className="text-xs text-[var(--ink-muted)]">
          {loadFailed
            ? isEn
              ? "Lyon evidence unavailable."
              : "Preuves Lyon indisponibles."
            : isEn
              ? "Loading Lyon evidence…"
              : "Chargement des preuves Lyon…"}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="lyon-evidence-heading"
      className="mt-8 border-t-2 border-[var(--hairline-strong)] pt-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-subtle)] uppercase">
          {isEn
            ? "Lyon (Vénissieux) · Read-only evidence reader"
            : "Lyon (Vénissieux) · Lecteur de preuves en lecture seule"}
        </p>
        <span className="rounded-full bg-[var(--inset)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
          {isEn
            ? "No validated Lyon slot on this export"
            : "Aucun créneau validé à Lyon sur cet export"}
        </span>
      </div>

      {cases.length > 1 ? (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
          <span className="font-semibold text-[var(--ink)]">
            {isEn ? `Lyon case (${cases.length} to review)` : `Dossier Lyon (${cases.length} à vérifier)`}
          </span>
          <select
            value={planifId}
            onChange={(e) => setPlanifId(e.target.value)}
            className="min-h-[40px] rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-2 font-[family-name:var(--font-mono)] text-xs text-[var(--ink)]"
          >
            {cases.map((s) => (
              <option key={s.planifId} value={s.planifId}>
                {s.planifId} · {s.clientNom}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <article className="mt-3 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--sheet)]">
        {/* 1. VISITE ENCORE PRÉVUE */}
        <header className="border-b border-[var(--hairline)] px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--paper)]">
              {isEn ? "Visit still scheduled" : "Visite encore prévue"}
            </span>
            <span className="font-[family-name:var(--font-mono)] text-xs text-[var(--ink-muted)]">
              {c.planifId} · {c.priorite} · {c.agence}
            </span>
          </div>

          <h3
            id="lyon-evidence-heading"
            className="mt-2 font-display text-lg font-bold text-[var(--ink)]"
          >
            {c.clientNom}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {formatVisit(c.datePrevue, c.creneauPrevu, isEn)} ·{" "}
            <span className="font-[family-name:var(--font-mono)]">{c.targetEquipmentId}</span>
            {c.targetEquipmentLabel ? ` (${c.targetEquipmentLabel})` : ""} ·{" "}
            <span className="font-[family-name:var(--font-mono)]">{c.expectedPartSku}</span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {c.contratId
              ? isEn
                ? `Contract ${c.contratId}`
                : `Contrat ${c.contratId}`
              : isEn
                ? "No maintenance contract covers this machine"
                : "Aucun contrat de maintenance sur cette machine"}
          </p>
        </header>

        {/* 2. SOURCE EVIDENCE EXCERPT (VERBATIM FRENCH) */}
        <div className="border-b border-[var(--hairline)] px-4 py-3.5 sm:px-5">
          <p className="text-xs font-semibold text-[var(--ink)]">
            {isEn
              ? `Source return slip (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · ${c.candidateReturnSlip.type} · ${c.candidateReturnSlip.resultat})`
              : `Bon retour source (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · ${c.candidateReturnSlip.type} · ${c.candidateReturnSlip.resultat})`}
          </p>
          <blockquote className="mt-2 border-l-2 border-[var(--workshop)] bg-[var(--paper)] px-3 py-2 font-[family-name:var(--font-mono)] text-xs leading-relaxed text-[var(--ink)]">
            Matériel : {c.candidateReturnSlip.materiel ?? "—"}
            <br />« {c.candidateReturnSlip.observations} »
          </blockquote>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ink-subtle)]">
            {isEn
              ? `Origin slip ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel: "${c.originSlip.materiel ?? "—"}"). Lyon EBP has no origin-link column.`
              : `Bon d’origine ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel : « ${c.originSlip.materiel ?? "—"} »). Pas de colonne intervention_origine dans EBP Lyon.`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-subtle)]">
            {c.piecesLogPresent
              ? isEn
                ? `Return slip found in the parts log (pieces_utilisees.csv).`
                : `Bon retour présent dans le journal des pièces (pieces_utilisees.csv).`
              : isEn
                ? `Return slip missing from the parts log (pieces_utilisees.csv): the part appears only in the Observations.`
                : `Bon retour absent du journal des pièces (pieces_utilisees.csv) : la pièce n’apparaît que dans les Observations.`}
          </p>
          {review ? (
            <div className="mt-2 rounded-[5px] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2 text-xs leading-relaxed">
              <p className="font-semibold text-[var(--ink)]">
                {review.lane === "planner_confirmation"
                  ? isEn
                    ? "Evidence consistent · Vénissieux planning to confirm"
                    : "Preuves concordantes · à confirmer par la planification Vénissieux"
                  : isEn
                    ? "Manual review required"
                    : "Revue manuelle requise"}
              </p>
              <ul className="mt-1 list-disc pl-4 text-[var(--ink-muted)]">
                {(isEn ? review.reasonsEn : review.reasonsFr).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* ANTHROPIC BOUNDED READER OR HONEST MANUAL FALLBACK */}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void runReader()}
              className="pressable min-h-[40px] rounded-[5px] border border-[var(--workshop)] bg-[var(--sheet)] px-3.5 py-1.5 text-xs font-semibold text-[var(--workshop)] hover:bg-[var(--workshop)] hover:text-[var(--paper)] disabled:opacity-50"
            >
              {loading
                ? isEn
                  ? "Checking excerpt…"
                  : "Lecture en cours…"
                : isEn
                  ? "Check link against allowed equipment"
                  : "Vérifier le lien sur l’extrait source"}
            </button>
            <span className="text-[11px] text-[var(--ink-subtle)]">
              {anthropicConfigured === true
                ? isEn
                  ? "Anthropic server check ready · read-only, server-validated IDs & quotes"
                  : "Lecteur Anthropic prêt côté serveur · IDs et citations vérifiés par le serveur"
                : isEn
                  ? "Manual evidence mode · no model call on this environment"
                  : "Mode preuve manuelle · aucun appel modèle sur cet environnement"}
            </span>
          </div>

          {assessment ? (
            <div
              role="status"
              className="mt-3 rounded-[5px] border border-[var(--hairline)] bg-[var(--paper)] px-3.5 py-2.5 text-xs leading-relaxed"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ink)]">
                  {assessment.mode === "anthropic_verified"
                    ? isEn
                      ? `Server-validated reading (${assessment.modelUsed})`
                      : `Lecture vérifiée par le serveur (${assessment.modelUsed})`
                    : isEn
                      ? "Manual evidence only (no model claim)"
                      : "Preuve manuelle uniquement (aucune analyse modèle)"}
                </span>
                {assessment.verdict ? (
                  <span
                    className={`rounded-full px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase ${
                      assessment.verdict === "yes"
                        ? "bg-[var(--workshop-wash)] text-[var(--workshop)]"
                        : assessment.verdict === "no"
                          ? "bg-[var(--refusal-bg)] text-[var(--refusal-ink)]"
                          : "bg-[var(--caution-bg)] text-[var(--caution-ink)]"
                    }`}
                  >
                    {assessment.verdict}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[var(--ink-muted)]">{assessment.reasonFr}</p>
              {assessment.exactQuote ? (
                <p className="mt-1 font-[family-name:var(--font-mono)] text-[11px] text-[var(--workshop)]">
                  {assessment.matchedEquipmentId} · « {assessment.exactQuote} »
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* 3. LIEN À CONFIRMER · PLANIFICATION VÉNISSIEUX (ISOLATED SANDBOX ONLY, NO SLOT WRITE) */}
        <footer className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
          <div>
            <p className="text-xs font-semibold text-[var(--ink)]">
              {decision === "confirmed_link"
                ? isEn
                  ? "Link noted in sandbox · Visit stays scheduled"
                  : "Lien confirmé en bac à sable · Visite toujours maintenue"
                : decision === "rejected_link"
                  ? isEn
                    ? "Link rejected in sandbox · Visit stays scheduled"
                    : "Lien rejeté en bac à sable · Visite toujours maintenue"
                  : isEn
                    ? "Link to confirm · Vénissieux planning"
                    : "Lien à confirmer · Planification Vénissieux"}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--ink-subtle)]">
              {isEn
                ? `Read-only review: confirming never cancels ${c.planifId} or frees a slot.`
                : "Revue isolée : aucune annulation ni libération automatique de créneau."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={decision === "confirmed_link"}
              onClick={() => setDecision("confirmed_link")}
              className={`pressable min-h-[38px] rounded-[5px] border px-3 py-1.5 text-xs font-semibold ${
                decision === "confirmed_link"
                  ? "border-[var(--workshop)] bg-[var(--workshop)] text-[var(--paper)]"
                  : "border-[var(--hairline-strong)] bg-[var(--sheet)] text-[var(--ink)] hover:bg-[var(--inset)]"
              }`}
            >
              {isEn ? "Confirm link" : "Confirmer le lien"}
            </button>
            <button
              type="button"
              aria-pressed={decision === "rejected_link"}
              onClick={() => setDecision("rejected_link")}
              className={`pressable min-h-[38px] rounded-[5px] border px-3 py-1.5 text-xs font-semibold ${
                decision === "rejected_link"
                  ? "border-[var(--refusal-ink)] bg-[var(--refusal-bg)] text-[var(--refusal-ink)]"
                  : "border-[var(--hairline-strong)] bg-[var(--sheet)] text-[var(--ink)] hover:bg-[var(--inset)]"
              }`}
            >
              {isEn ? "Reject" : "Rejeter"}
            </button>
          </div>
        </footer>
      </article>
    </section>
  );
}
