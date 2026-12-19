"use client";

import React, { useEffect, useState } from "react";
import lyonEvidence from "@/data/lyon-evidence.json";
import type { ValidatedLyonAssessment } from "@/lib/lyon-reader";

type ReviewerDecision = "pending" | "confirmed_link" | "rejected_link";

export function LyonEvidenceCard({ locale = "fr" }: { locale?: "fr" | "en" }) {
  const isEn = locale === "en";
  const c = lyonEvidence.case;

  const [anthropicConfigured, setAnthropicConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [assessment, setAssessment] = useState<ValidatedLyonAssessment | null>(null);
  const [decision, setDecision] = useState<ReviewerDecision>("pending");

  useEffect(() => {
    let active = true;
    fetch("/api/lyon-evidence", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { anthropicConfigured?: boolean } | null) => {
        if (active && json && typeof json.anthropicConfigured === "boolean") {
          setAnthropicConfigured(json.anthropicConfigured);
        }
      })
      .catch(() => {
        if (active) setAnthropicConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const runReader = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/lyon-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          assessment: ValidatedLyonAssessment;
          anthropicConfigured: boolean;
        };
        setAssessment(json.assessment);
        setAnthropicConfigured(json.anthropicConfigured);
      }
    } finally {
      setLoading(false);
    }
  };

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
            {isEn ? "Fri 4 Dec · 08:00–10:00" : "Ven. 4 déc. · 08h00–10h00"} ·{" "}
            <span className="font-[family-name:var(--font-mono)]">{c.targetEquipmentId}</span> (
            {c.targetEquipmentLabel}) ·{" "}
            <span className="font-[family-name:var(--font-mono)]">{c.expectedPartSku}</span>
          </p>
        </header>

        {/* 2. SOURCE EVIDENCE EXCERPT (VERBATIM FRENCH) */}
        <div className="border-b border-[var(--hairline)] px-4 py-3.5 sm:px-5">
          <p className="text-xs font-semibold text-[var(--ink)]">
            {isEn
              ? `Source return slip (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · RETOUR · resolu)`
              : `Bon retour source (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · RETOUR · resolu)`}
          </p>
          <blockquote className="mt-2 border-l-2 border-[var(--workshop)] bg-[var(--paper)] px-3 py-2 font-[family-name:var(--font-mono)] text-xs leading-relaxed text-[var(--ink)]">
            Matériel : {c.candidateReturnSlip.materiel}
            <br />« {c.candidateReturnSlip.observations} »
          </blockquote>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ink-subtle)]">
            {isEn
              ? `Origin slip ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel: "${c.originSlip.materiel}"). Missing from pieces_utilisees.csv and no origin-link column in Lyon EBP.`
              : `Bon d’origine ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel : « ${c.originSlip.materiel} »). Absent de pieces_utilisees.csv et sans colonne intervention_origine dans EBP Lyon.`}
          </p>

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
                ? "Read-only review: confirming never cancels PLAN-2026-0006 or frees a slot."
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
