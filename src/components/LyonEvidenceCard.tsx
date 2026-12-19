"use client";

import React, { useEffect, useRef, useState } from "react";
import type { LyonCase, LyonReview, ValidatedLyonAssessment } from "@/lib/lyon-reader";
import {
  FIELD_UPDATE_MAX_CHARS,
  parseFieldUpdate,
  reviewWithFieldUpdates,
  type FieldUpdate,
} from "@/lib/lyon-field-update";
import {
  DICTATION_LANG,
  createDictationSession,
  detectOnDeviceDictation,
  dictationMessage,
  failureFromError,
  mergeTranscript,
  type SpeechRecognitionLike,
} from "@/lib/lyon-dictation";
import { isSelectedCaseReady, setDraftFor, type LyonLoadState } from "@/lib/lyon-case-selection";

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
  const [loadState, setLoadState] = useState<LyonLoadState>("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const currentIdRef = useRef(planifId);
  currentIdRef.current = planifId;
  const readerAbortRef = useRef<AbortController | null>(null);
  const [anthropicConfigured, setAnthropicConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [assessment, setAssessment] = useState<ValidatedLyonAssessment | null>(null);
  const [decision, setDecision] = useState<ReviewerDecision>("pending");
  // Session-only preview: kept in memory, never sent or stored.
  const [updatesByCase, setUpdatesByCase] = useState<Record<string, FieldUpdate[]>>({});
  // Note drafts are kept per case ID, never carried over to another case.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draft = drafts[planifId] ?? "";
  const setDraft = (text: string) => setDrafts((prev) => setDraftFor(prev, planifId, text));
  const [updateMessage, setUpdateMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Optional on-device dictation: fills the textbox only, never submits, never records.
  const [dictation, setDictation] = useState<"idle" | "checking" | "listening">("idle");
  const [dictationNote, setDictationNote] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cancelledRef = useRef(false);
  const sessionRef = useRef(createDictationSession());

  // Leaving the view: no pending check may start the microphone later.
  useEffect(() => {
    const session = sessionRef.current;
    return () => {
      session.invalidate();
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, []);

  const stopRecognition = (cancel: boolean) => {
    cancelledRef.current = cancel;
    const rec = recognitionRef.current;
    if (!rec) return;
    if (cancel) rec.abort();
    else rec.stop();
  };

  const startDictation = async () => {
    const ownerId = planifId;
    const session = sessionRef.current;
    const token = session.begin();
    setDictationNote(null);
    setDictation("checking");
    const { support, ctor } = await detectOnDeviceDictation(
      typeof window === "undefined" ? undefined : (window as unknown as { SpeechRecognition?: unknown }),
    );
    // Case changed, view left or a newer attempt started while the pack check was pending.
    if (!session.isCurrent(token)) return;
    if (support !== "on_device" || !ctor) {
      setDictation("idle");
      setDictationNote(dictationMessage(support, isEn));
      return;
    }
    const rec = new ctor();
    rec.lang = DICTATION_LANG;
    rec.processLocally = true;
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    cancelledRef.current = false;
    rec.onresult = (event) => {
      if (cancelledRef.current || !session.isCurrent(token)) return;
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ");
      if (!transcript.trim()) return;
      setDrafts((prev) =>
        setDraftFor(prev, ownerId, mergeTranscript(prev[ownerId] ?? "", transcript, FIELD_UPDATE_MAX_CHARS)),
      );
      setDictationNote(
        isEn
          ? "Transcript added to the text. Read and edit it, then tap “Add to review”."
          : "Transcription ajoutée au texte. Relisez-la et corrigez-la, puis touchez « Ajouter à la revue »."
      );
    };
    rec.onerror = (event) => {
      if (cancelledRef.current || !session.isCurrent(token) || event.error === "aborted") return;
      setDictationNote(dictationMessage(failureFromError(event.error), isEn));
    };
    rec.onend = () => {
      if (recognitionRef.current === rec) recognitionRef.current = null;
      if (!session.isCurrent(token)) return;
      setDictation("idle");
      if (cancelledRef.current) {
        setDictationNote(isEn ? "Dictation cancelled. Nothing was added." : "Dictée annulée. Rien n’a été ajouté.");
      }
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setDictation("listening");
    } catch {
      recognitionRef.current = null;
      setDictation("idle");
      setDictationNote(dictationMessage("error", isEn));
    }
  };

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoadState("loading");
    setAssessment(null);
    setLoading(false);
    readerAbortRef.current?.abort();
    readerAbortRef.current = null;
    setDecision("pending");
    setUpdateMessage(null);
    setDictationNote(null);
    setDictation("idle");
    sessionRef.current.invalidate();
    cancelledRef.current = true;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    fetch(`/api/lyon-evidence?planifId=${encodeURIComponent(planifId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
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
          if (!json?.case || json.case.planifId !== planifId) {
            setLoadState("error");
            return;
          }
          setCase(json.case);
          setLoadState("ready");
          setReview(json.review ?? null);
          if (json.cases) setCases(json.cases);
          if (typeof json.anthropicConfigured === "boolean") {
            setAnthropicConfigured(json.anthropicConfigured);
          }
        },
      )
      .catch(() => {
        if (active) setLoadState("error");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [planifId, reloadKey]);

  const runReader = async () => {
    if (!c || !ready) return;
    const requestedId = c.planifId;
    readerAbortRef.current?.abort();
    const controller = new AbortController();
    readerAbortRef.current = controller;
    setLoading(true);
    try {
      const res = await fetch("/api/lyon-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planifId: requestedId }),
        signal: controller.signal,
      });
      if (res.ok && currentIdRef.current === requestedId) {
        const json = (await res.json()) as {
          planifId: string;
          assessment: ValidatedLyonAssessment;
          review: LyonReview;
          anthropicConfigured: boolean;
        };
        if (json.planifId === requestedId && currentIdRef.current === requestedId) {
          setAssessment(json.assessment);
          setReview(json.review);
          setAnthropicConfigured(json.anthropicConfigured);
        }
      }
    } catch {
      // Aborted on case change or network error: keep the source evidence as is.
    } finally {
      if (readerAbortRef.current === controller) {
        readerAbortRef.current = null;
        setLoading(false);
      }
    }
  };

  const ready = isSelectedCaseReady(planifId, c?.planifId, loadState);

  const updates = c ? (updatesByCase[c.planifId] ?? []) : [];
  const shownReview = review ? reviewWithFieldUpdates(review, updates) : null;

  const addUpdate = () => {
    if (!c || !ready) return;
    const result = parseFieldUpdate(draft, c, updates);
    if (!result.accepted) {
      setUpdateMessage({ ok: false, text: isEn ? result.reasonEn : result.reasonFr });
      return;
    }
    setUpdatesByCase((prev) => ({ ...prev, [c.planifId]: [...(prev[c.planifId] ?? []), result.update] }));
    setDraft("");
    setUpdateMessage({
      ok: true,
      text: result.update.conflict
        ? isEn
          ? "Added, unverified · conflicts with the source slip: to check"
          : "Ajoutée, non vérifiée · conflit avec le bon source : à vérifier"
        : isEn
          ? "Added, unverified · does not change the review"
          : "Ajoutée, non vérifiée · ne change pas la revue",
    });
  };

  if (!c) {
    return (
      <section className="mt-8 border-t-2 border-[var(--hairline-strong)] pt-6">
        <p className="text-xs text-[var(--ink-muted)]">
          {loadState === "error"
            ? isEn
              ? "Lyon evidence unavailable."
              : "Preuves Lyon indisponibles."
            : isEn
              ? "Loading Lyon evidence…"
              : "Chargement des preuves Lyon…"}
        </p>
        {loadState === "error" ? (
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="pressable mt-2 min-h-[40px] rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--inset)]"
          >
            {isEn ? "Retry" : "Réessayer"}
          </button>
        ) : null}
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

      {!ready ? (
        <div
          role={loadState === "error" ? "alert" : "status"}
          aria-busy={loadState === "loading"}
          className="mt-3 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-4 py-3.5 text-xs sm:px-5"
        >
          <p className="text-[var(--ink)]">
            {loadState === "error"
              ? isEn
                ? `Could not load ${planifId}. No note or dictation is available until it loads.`
                : `Impossible de charger ${planifId}. Aucune note ni dictée tant que le dossier n’est pas chargé.`
              : isEn
                ? `Loading ${planifId}…`
                : `Chargement du dossier ${planifId}…`}
          </p>
          {loadState === "error" ? (
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="pressable mt-2 min-h-[40px] rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--inset)]"
            >
              {isEn ? "Retry" : "Réessayer"}
            </button>
          ) : null}
        </div>
      ) : (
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

        {/* 1b. REVIEW STATUS + FIELD UPDATE ACTIONS (VISIBLE, NO ACCORDION) */}
        <div className="border-b border-[var(--hairline)] px-4 py-3.5 sm:px-5">
          {shownReview ? (
            <div className="rounded-[5px] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2 text-xs leading-relaxed">
              <p className="font-semibold text-[var(--ink)]">
                {shownReview.lane === "planner_confirmation"
                  ? isEn
                    ? "Evidence consistent · Vénissieux planning to confirm"
                    : "Preuves concordantes · à confirmer par la planification Vénissieux"
                  : isEn
                    ? "Manual review required"
                    : "Revue manuelle requise"}
              </p>
              <ul className="mt-1 list-disc pl-4 text-[var(--ink-muted)]">
                {(isEn ? shownReview.reasonsEn : shownReview.reasonsFr).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {dictation === "listening" ? (
              <>
                <button
                  type="button"
                  onClick={() => stopRecognition(false)}
                  className="pressable min-h-[40px] rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--inset)]"
                >
                  {isEn ? "Stop" : "Arrêter"}
                </button>
                <button
                  type="button"
                  onClick={() => stopRecognition(true)}
                  className="pressable min-h-[40px] rounded-[5px] px-3 py-1.5 text-xs text-[var(--ink-muted)] underline-offset-2 hover:underline"
                >
                  {isEn ? "Cancel" : "Annuler"}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void startDictation()}
                disabled={dictation === "checking"}
                aria-describedby="lyon-dictation-status"
                className="pressable min-h-[40px] rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--inset)] disabled:opacity-50"
              >
                {isEn ? "Dictate an update" : "Dicter une mise à jour"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const box = textareaRef.current;
                box?.scrollIntoView({ block: "center" });
                box?.focus();
              }}
              className="pressable min-h-[40px] rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--inset)]"
            >
              {isEn ? "Type a note" : "Saisir une note"}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--ink-subtle)]">
            {isEn
              ? "Dictation runs on this device when the browser supports French on-device recognition; otherwise use your keyboard’s dictation. Either way the text lands in the note box below for you to check."
              : "La dictée fonctionne sur l’appareil si le navigateur prend en charge la reconnaissance française locale ; sinon, utilisez la dictée du clavier. Dans les deux cas, le texte arrive dans la note ci-dessous pour relecture."}
          </p>
          <p className="mt-1">
            <span id="lyon-dictation-status" role="status" aria-live="polite" className="text-[11px] text-[var(--ink-muted)]">
              {dictation === "listening"
                ? isEn
                  ? "Listening on this device… speak in French."
                  : "Écoute sur l’appareil… parlez en français."
                : dictation === "checking"
                  ? isEn
                    ? "Checking on-device dictation…"
                    : "Vérification de la dictée sur l’appareil…"
                  : dictationNote ?? ""}
            </span>
          </p>
        </div>

        {/* 2. SOURCE EVIDENCE EXCERPT (VERBATIM FRENCH) */}
        <div className="border-b border-[var(--hairline)] px-4 py-3.5 sm:px-5">
          <details>
            <summary className="cursor-pointer text-xs font-semibold text-[var(--ink)]">
              {isEn ? "Source slip and evidence" : "Bon source et preuves"}
            </summary>
            <div className="mt-2">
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
          </details>
        </div>

        {/* 2b. NEW FIELD UPDATE · SESSION-ONLY PREVIEW, UNVERIFIED */}
        <div className="border-b border-[var(--hairline)] px-4 py-3.5 sm:px-5">
          <label htmlFor="lyon-field-update" className="text-xs font-semibold text-[var(--ink)]">
            {isEn ? "New technician update (French text)" : "Nouvelle mise à jour technicien (texte)"}
          </label>
          <p className="mt-0.5 text-[11px] text-[var(--ink-subtle)]">
            {isEn
              ? `Local preview for this session only: nothing is sent to the server or a model, nothing is kept. ${FIELD_UPDATE_MAX_CHARS} characters max. An update is never verified and cannot confirm a link or move a visit.`
              : `Aperçu local à cette session : rien n’est envoyé au serveur ni à un modèle, rien n’est conservé. ${FIELD_UPDATE_MAX_CHARS} caractères maximum. Une mise à jour n’est jamais vérifiée et ne peut ni confirmer un lien ni déplacer une visite.`}
          </p>
          <textarea
            id="lyon-field-update"
            ref={textareaRef}
            value={draft}
            maxLength={FIELD_UPDATE_MAX_CHARS}
            rows={2}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={isEn ? "e.g. Client calls back: still not cooling." : "ex. Le client rappelle : ne refroidit toujours pas."}
            className="mt-2 w-full rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3 py-2 text-xs text-[var(--ink)]"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={addUpdate}
              disabled={draft.trim().length === 0}
              className="pressable min-h-[40px] rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--inset)] disabled:opacity-50"
            >
              {isEn ? "Add to review (local preview)" : "Ajouter à la revue (aperçu local)"}
            </button>
            {updateMessage ? (
              <span
                role={updateMessage.ok ? "status" : "alert"}
                className={`text-[11px] ${updateMessage.ok ? "text-[var(--ink-muted)]" : "text-[var(--refusal-ink)]"}`}
              >
                {updateMessage.text}
              </span>
            ) : null}
          </div>
          {updates.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {updates.map((u) => (
                <li key={u.id} className="rounded-[5px] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--ink-subtle)]">
                      {isEn ? "Operator entry · unverified" : "Saisie opérateur · non vérifiée"} ·{" "}
                      {new Intl.DateTimeFormat(isEn ? "en-GB" : "fr-FR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(u.receivedAt))}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        u.conflict
                          ? "bg-[var(--caution-bg)] text-[var(--caution-ink)]"
                          : "bg-[var(--inset)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {u.conflict ? (isEn ? "To check · conflict" : "À vérifier · conflit") : isEn ? "To check" : "À vérifier"}
                    </span>
                  </div>
                  <blockquote className="mt-1 font-[family-name:var(--font-mono)] text-[var(--ink)]">« {u.text} »</blockquote>
                  {u.conflict ? (
                    <p className="mt-1 text-[var(--ink-muted)]">{(isEn ? u.conflictReasonsEn : u.conflictReasonsFr).join(" ")}</p>
                  ) : null}
                </li>
              ))}
            </ul>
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
      )}
    </section>
  );
}
