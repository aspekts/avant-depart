"use client";

import React, { useEffect, useRef, useState } from "react";
import type { LyonCase, LyonReview, LyonVerdict, ValidatedLyonAssessment } from "@/lib/lyon-reader";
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
import { ActionButton } from "./ui/Primitives";
import { translateSlipField } from "@/lib/lyon-slip-translations";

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

// Reader verdicts are shown as words with a glyph, never as the raw model value or by color alone.
const VERDICT_LABELS: Record<LyonVerdict, { fr: string; en: string; tone: string }> = {
  yes: {
    fr: "✓ Lien concordant",
    en: "✓ Consistent link",
    tone: "border-[var(--workshop)] bg-[var(--workshop-wash)] text-[var(--workshop)]",
  },
  no: {
    fr: "! Lien non établi",
    en: "! Link not established",
    tone: "border-[var(--refusal-ink)] bg-[var(--refusal-bg)] text-[var(--refusal-ink)]",
  },
  unknown: {
    fr: "– Incertain",
    en: "– Unclear",
    tone: "border-[var(--caution-ink)] bg-[var(--caution-bg)] text-[var(--caution-ink)]",
  },
};

const TAG = "inline-flex items-center rounded-[var(--radius-control)] border px-2 py-0.5 text-xs font-semibold";

export function LyonEvidenceCard({
  locale = "fr",
  layout = "card",
}: {
  locale?: "fr" | "en";
  layout?: "card" | "route";
}) {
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
  const [readerFailed, setReaderFailed] = useState(false);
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
    setReaderFailed(false);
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
    setReaderFailed(false);
    try {
      const res = await fetch("/api/lyon-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planifId: requestedId }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Reader unavailable");
      if (currentIdRef.current === requestedId) {
        const json = (await res.json()) as {
          planifId: string;
          assessment: ValidatedLyonAssessment;
          review: LyonReview;
          anthropicConfigured: boolean;
        };
        if (json.planifId !== requestedId || !json.assessment) throw new Error("Invalid reading");
        if (!controller.signal.aborted && currentIdRef.current === requestedId) {
          setAssessment(json.assessment);
          setReview(json.review);
          setAnthropicConfigured(json.anthropicConfigured);
        }
      }
    } catch {
      if (!controller.signal.aborted && currentIdRef.current === requestedId) setReaderFailed(true);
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
      <section className="mt-2">
        <p className="text-sm text-[var(--ink-muted)]">
          {loadState === "error"
            ? isEn
              ? "Lyon evidence unavailable."
              : "Preuves Lyon indisponibles."
            : isEn
              ? "Loading Lyon evidence…"
              : "Chargement des preuves Lyon…"}
        </p>
        {loadState === "error" ? (
          <ActionButton onClick={() => setReloadKey((k) => k + 1)} className="mt-2">
            {isEn ? "Retry" : "Réessayer"}
          </ActionButton>
        ) : null}
      </section>
    );
  }

  const enObservations = translateSlipField(c.planifId, "returnObservations", c.candidateReturnSlip.observations);
  const enOriginMateriel = translateSlipField(c.planifId, "originMateriel", c.originSlip.materiel);

  if (layout === "route" && ready) {
    const laneTag = shownReview
      ? shownReview.lane === "planner_confirmation"
        ? isEn ? "Rule checks consistent · Dispatcher to confirm" : "Contrôles concordants · À confirmer"
        : isEn ? "Manual review required" : "Revue manuelle requise"
      : null;
    return (
      <section
        aria-label={isEn ? "Lyon review" : "Revue Lyon"}
        className="mt-4 lg:grid lg:grid-cols-[200px_minmax(0,1fr)_340px] lg:items-start lg:gap-6"
      >
        <nav aria-label={isEn ? "Lyon cases" : "Dossiers Lyon"} className="hidden lg:block">
          <p className="text-xs font-semibold text-[var(--ink-muted)]">
            {isEn ? `Lyon cases · ${cases.length} to review` : `Dossiers Lyon · ${cases.length} à vérifier`}
          </p>
          <ul className="mt-2 space-y-0.5">
            {cases.map((s) => (
              <li key={s.planifId}>
                <ActionButton
                  tone="quiet"
                  aria-current={s.planifId === planifId ? "true" : undefined}
                  onClick={() => setPlanifId(s.planifId)}
                  className={`w-full justify-start px-2 text-left leading-snug ${
                    s.planifId === planifId ? "!bg-[var(--inset)] font-semibold !text-[var(--ink)]" : ""
                  }`}
                >
                  <span className="block">
                    <span className="font-[family-name:var(--font-mono)] text-xs">{s.planifId.slice(-4)}</span> · {s.clientNom}
                  </span>
                </ActionButton>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          <div className="lg:hidden">
      {cases.length > 1 ? (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--ink-muted)]">
          <span className="sr-only sm:not-sr-only">
            {isEn ? `Lyon case (${cases.length} to review)` : `Dossier Lyon (${cases.length} à vérifier)`}
          </span>
          <select
            value={planifId}
            onChange={(e) => setPlanifId(e.target.value)}
            className="min-h-[44px] max-w-full rounded-[var(--radius-control)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-2 font-[family-name:var(--font-mono)] text-base text-[var(--ink)]"
          >
            {cases.map((s) => (
              <option key={s.planifId} value={s.planifId}>
                {s.planifId.slice(-4)} · {s.clientNom}
              </option>
            ))}
          </select>
        </label>
      ) : null}
          </div>
          <article className="mt-3 rounded-[var(--radius-sheet)] border border-[var(--hairline-strong)] bg-[var(--sheet)] lg:mt-0">
            <div className="px-4 py-3 sm:px-5">
              <p className="font-[family-name:var(--font-mono)] text-xs text-[var(--ink-muted)]">
                {c.planifId} · {c.agence}
              </p>
              <h2 className="mt-0.5 text-lg font-semibold text-[var(--ink)]">{c.clientNom}</h2>
              <p className="text-sm text-[var(--ink-muted)]">
                {isEn
                  ? "Does the archived slip show this repair is already done?"
                  : "Le bon archivé montre-t-il que cette réparation est déjà faite ?"}
              </p>
              {laneTag ? (
                <p className="mt-2">
                  <span
                    className={`${TAG} ${
                      shownReview?.lane === "planner_confirmation"
                        ? "border-[var(--hairline-strong)] bg-[var(--inset)] text-[var(--ink)]"
                        : "border-[var(--caution-ink)] bg-[var(--caution-bg)] text-[var(--caution-ink)]"
                    }`}
                  >
                    {laneTag}
                  </span>
                </p>
              ) : null}
              <a
                href="#lyon-source"
                className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--workshop)] underline lg:hidden"
              >
                {isEn ? "View the source slip ↓" : "Voir le bon source ↓"}
              </a>
              <div className="mt-2 border-l-2 border-[var(--workshop)] pl-3">
                <p className="text-xs font-semibold text-[var(--ink-muted)]">
                  {isEn ? "AI reading · Anthropic reads the archived slip only" : "Lecture IA · Anthropic lit uniquement le bon archivé"}
                </p>
          <div className="mt-2 flex flex-wrap items-center gap-2" aria-live="polite">
            {anthropicConfigured ? (
              <ActionButton
                title={isEn ? "Anthropic checks the archived slip only" : "Anthropic vérifie uniquement le bon archivé"}
                tone="primary"
                disabled={loading}
                onClick={() => void runReader()}
              >
                {loading
                  ? isEn ? "Reading…" : "Lecture en cours…"
                  : isEn ? "Check slip with AI" : "Vérifier le bon avec l’IA"}
              </ActionButton>
            ) : (
              <span className="text-sm">{isEn ? "AI unavailable · Review manually" : "IA indisponible · Vérification manuelle"}</span>
            )}
          </div>
          {readerFailed && (
            <p role="alert" className="mt-2 text-sm text-[var(--refusal-ink)]">
              {isEn ? "No new result. Any previous reading is unchanged. Retry or check manually." : "Aucun nouveau résultat. La lecture précédente reste inchangée. Réessayez ou vérifiez le bon."}
            </p>
          )}
          {assessment && !loading ? (
            <div
              role="status"
              className="mt-3 border-t border-[var(--hairline)] pt-3 text-sm leading-relaxed"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ink)]">
                  {assessment.mode === "anthropic_verified"
                    ? isEn
                      ? `AI reading checked by server (${assessment.modelUsed})`
                      : `Lecture IA vérifiée par le serveur (${assessment.modelUsed})`
                    : isEn
                      ? "No validated AI result · Review manually"
                      : "Aucun résultat IA validé · Vérification manuelle"}
                </span>
                {assessment.verdict ? (
                  <span className={`${TAG} ${VERDICT_LABELS[assessment.verdict].tone}`}>
                    {isEn ? VERDICT_LABELS[assessment.verdict].en : VERDICT_LABELS[assessment.verdict].fr}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[var(--ink-muted)]" lang="fr">{isEn && "FR · "}{assessment.reasonFr}</p>
              {assessment.exactQuote ? (
                <p lang="fr" className="mt-1 font-[family-name:var(--font-mono)] text-xs text-[var(--workshop)]">
                  « {assessment.exactQuote} »
                </p>
              ) : null}
            </div>
          ) : null}
              </div>
            </div>
            <div className="border-t border-[var(--hairline)] px-4 py-2 sm:px-5">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">
                {isEn ? "Rule checks · no AI" : "Contrôles par règles · sans IA"}
              </p>
          {shownReview ? (
            <div className="border-l-2 border-[var(--hairline-strong)] pl-3 text-sm leading-relaxed">
              <p className="font-semibold text-[var(--ink)]">
                {shownReview.lane === "planner_confirmation"
                  ? isEn
                    ? "Checks consistent · Dispatcher to confirm"
                    : "Preuves concordantes · À confirmer"
                  : isEn
                    ? "Manual review required"
                    : "Revue manuelle requise"}
              </p>
            </div>
          ) : null}
              <div className="text-sm">
          {shownReview ? (
            <ul className="mt-1 list-disc pl-4 text-[var(--ink-muted)]">
              {(isEn ? shownReview.reasonsEn : shownReview.reasonsFr).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
              </div>
            </div>
        {/* Sandbox decision only. No schedule write. */}
        <div className="flex flex-col justify-between gap-2 px-4 pb-2 sm:flex-row sm:items-center sm:px-5">
          <div>
            <p role="status" className="text-sm font-semibold text-[var(--ink)]">
              {decision === "confirmed_link"
                ? isEn
                  ? "Link noted in sandbox · Visit stays scheduled"
                  : "Lien confirmé en bac à sable · Visite toujours maintenue"
                : decision === "rejected_link"
                  ? isEn
                    ? "Link rejected in sandbox · Visit stays scheduled"
                    : "Lien rejeté en bac à sable · Visite toujours maintenue"
                  : isEn
                    ? "Dispatcher decision · Simulation"
                    : "Avis du planning · Simulation"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton
              tone={decision === "confirmed_link" ? "primary" : "secondary"}
              aria-pressed={decision === "confirmed_link"}
              onClick={() => setDecision("confirmed_link")}
            >
              {isEn ? "Confirm link" : "Confirmer le lien"}
            </ActionButton>
            <ActionButton
              tone={decision === "rejected_link" ? "danger" : "secondary"}
              aria-pressed={decision === "rejected_link"}
              onClick={() => setDecision("rejected_link")}
            >
              {isEn ? "Reject" : "Rejeter"}
            </ActionButton>
          </div>
        </div>
        <div className="border-t border-[var(--hairline)] px-4 py-3 sm:px-5">
          <h3 className="text-sm font-semibold">
            {isEn ? "Field note · Local only, never sent to AI" : "Note terrain · Locale, jamais envoyée à l’IA"}
          </h3>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {dictation === "listening" ? (
              <>
                <ActionButton onClick={() => stopRecognition(false)}>
                  {isEn ? "Stop" : "Arrêter"}
                </ActionButton>
                <ActionButton tone="quiet" onClick={() => stopRecognition(true)}>
                  {isEn ? "Cancel" : "Annuler"}
                </ActionButton>
              </>
            ) : (
              <ActionButton
                onClick={() => void startDictation()}
                disabled={dictation === "checking"}
                aria-describedby="lyon-dictation-status"
              >
                {isEn ? "Dictate an update" : "Dicter une mise à jour"}
              </ActionButton>
            )}
            <ActionButton
              onClick={() => {
                const box = textareaRef.current;
                box?.scrollIntoView({ block: "center" });
                box?.focus();
              }}
            >
              {isEn ? "Type a note" : "Saisir une note"}
            </ActionButton>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-subtle)]">
            {isEn
              ? "French dictation requires on-device support. If unavailable, type your note."
              : "La dictée en français nécessite une reconnaissance locale. Si elle est indisponible, saisissez la note."}
          </p>
          <p className="mt-1">
            <span id="lyon-dictation-status" role="status" aria-live="polite" className="text-xs text-[var(--ink-muted)]">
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
          <label htmlFor="lyon-field-update" className="block text-sm font-semibold text-[var(--ink)]">
            {isEn ? "New technician update (French text)" : "Nouvelle mise à jour technicien (texte)"}
          </label>
          <p className="mt-0.5 text-xs text-[var(--ink-subtle)]">
            {isEn ? `Local only · not sent, not saved · ${FIELD_UPDATE_MAX_CHARS} characters max · never confirms a link` : `Local uniquement · ni envoyé ni conservé · ${FIELD_UPDATE_MAX_CHARS} caractères max · ne confirme jamais un lien`}
          </p>
          <textarea
            id="lyon-field-update"
            ref={textareaRef}
            value={draft}
            maxLength={FIELD_UPDATE_MAX_CHARS}
            rows={2}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={isEn ? "e.g. Client calls back: still not cooling." : "ex. Le client rappelle : ne refroidit toujours pas."}
            className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3 py-2 text-base text-[var(--ink)]"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <ActionButton onClick={addUpdate} disabled={draft.trim().length === 0}>
              {isEn ? "Add to review (local preview)" : "Ajouter à la revue (aperçu local)"}
            </ActionButton>
            {updateMessage ? (
              <span
                role={updateMessage.ok ? "status" : "alert"}
                className={`text-xs ${updateMessage.ok ? "text-[var(--ink-muted)]" : "text-[var(--refusal-ink)]"}`}
              >
                {updateMessage.text}
              </span>
            ) : null}
          </div>
          {updates.length > 0 ? (
            <ul className="mt-3 divide-y divide-[var(--hairline)] border-t border-[var(--hairline)]">
              {updates.map((u) => (
                <li key={u.id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[var(--ink-subtle)]">
                      {isEn ? "Operator entry · unverified" : "Saisie opérateur · non vérifiée"} ·{" "}
                      {new Intl.DateTimeFormat(isEn ? "en-GB" : "fr-FR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(u.receivedAt))}
                    </span>
                    <span
                      className={`${TAG} ${
                        u.conflict
                          ? "border-[var(--caution-ink)] bg-[var(--caution-bg)] text-[var(--caution-ink)]"
                          : "border-[var(--hairline-strong)] bg-[var(--inset)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {u.conflict ? (isEn ? "! To check · conflict" : "! À vérifier · conflit") : isEn ? "To check" : "À vérifier"}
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
          </article>
        </div>

        <aside
          id="lyon-source"
          aria-label={isEn ? "Source slip" : "Bon source"}
          className="mt-4 scroll-mt-4 rounded-[var(--radius-sheet)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-4 py-3 lg:sticky lg:top-4 lg:mt-0"
        >
          <h3 className="text-sm font-semibold">
            {isEn ? "Source · Archived return slip" : "Source · Bon retour archivé"}
          </h3>
          <p className="text-sm text-[var(--ink-muted)]">
            {c.targetEquipmentLabel ?? (isEn ? "Scheduled visit" : "Visite prévue")}
          </p>
          {isEn && enObservations ? (
            <p className="mt-2 text-xs font-semibold text-[var(--ink-muted)]">Original slip · French, verbatim</p>
          ) : null}
          <blockquote lang="fr" className="mt-2 border-l-2 border-[var(--workshop)] bg-[var(--paper)] px-3 py-2 font-[family-name:var(--font-mono)] text-sm leading-relaxed text-[var(--ink)]">
            Matériel : {c.candidateReturnSlip.materiel ?? "—"}
            <br />« {c.candidateReturnSlip.observations} »
          </blockquote>
          {isEn && enObservations ? (
            <div lang="en" className="mt-2 border-l-2 border-[var(--hairline-strong)] px-3 py-1 text-sm leading-relaxed text-[var(--ink)]">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">English translation · for reading only, the AI and checks use the French original</p>
              <p className="mt-1">
                Equipment: {translateSlipField(c.planifId, "returnMateriel", c.candidateReturnSlip.materiel) ?? c.candidateReturnSlip.materiel ?? "—"}
                <br />“{enObservations}”
              </p>
            </div>
          ) : null}
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {c.piecesLogPresent
              ? isEn ? "Slip found in the parts log" : "Bon présent dans le journal des pièces"
              : isEn ? "Part mentioned only in the slip notes" : "Pièce citée uniquement dans les observations"}
          </p>
          <div className="mt-3 border-t border-[var(--hairline)] pt-3">
              <header className="mb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`${TAG} border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]`}>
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
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  {formatVisit(c.datePrevue, c.creneauPrevu, isEn)} ·{" "}
                  <span className="font-[family-name:var(--font-mono)]">{c.targetEquipmentId}</span>
                  {c.targetEquipmentLabel ? ` (${c.targetEquipmentLabel})` : ""} ·{" "}
                  <span className="font-[family-name:var(--font-mono)]">{c.expectedPartSku}</span>
                </p>
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  {c.contratId
                    ? isEn
                      ? `Contract ${c.contratId}`
                      : `Contrat ${c.contratId}`
                    : isEn
                      ? "No maintenance contract covers this machine"
                      : "Aucun contrat de maintenance sur cette machine"}
                </p>
              </header>
              <p className="text-sm font-semibold text-[var(--ink)]">
                {isEn
                  ? `Source return slip (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · ${c.candidateReturnSlip.type} · ${c.candidateReturnSlip.resultat})`
                  : `Bon retour source (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · ${c.candidateReturnSlip.type} · ${c.candidateReturnSlip.resultat})`}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-subtle)]">
                {isEn
                  ? `Origin slip ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel: "${c.originSlip.materiel ?? "—"}"${enOriginMateriel ? `, English translation: "${enOriginMateriel}"` : ""}). Lyon EBP has no origin-link column.`
                  : `Bon d’origine ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel : « ${c.originSlip.materiel ?? "—"} »). Pas de colonne intervention_origine dans EBP Lyon.`}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--ink-subtle)]">
                {c.piecesLogPresent
                  ? isEn
                    ? `Return slip found in the parts log (pieces_utilisees.csv).`
                    : `Bon retour présent dans le journal des pièces (pieces_utilisees.csv).`
                  : isEn
                    ? `Return slip missing from the parts log (pieces_utilisees.csv): the part appears only in the Observations.`
                    : `Bon retour absent du journal des pièces (pieces_utilisees.csv) : la pièce n’apparaît que dans les Observations.`}
              </p>
          </div>
        </aside>
      </section>
    );
  }

  return (
    <section
      aria-label={isEn ? "Lyon review" : "Revue Lyon"}
      className="mt-2"
    >
      {cases.length > 1 ? (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--ink-muted)]">
          <span className="sr-only sm:not-sr-only">
            {isEn ? `Lyon case (${cases.length} to review)` : `Dossier Lyon (${cases.length} à vérifier)`}
          </span>
          <select
            value={planifId}
            onChange={(e) => setPlanifId(e.target.value)}
            className="min-h-[44px] max-w-full rounded-[var(--radius-control)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-2 font-[family-name:var(--font-mono)] text-base text-[var(--ink)]"
          >
            {cases.map((s) => (
              <option key={s.planifId} value={s.planifId}>
                {s.planifId.slice(-4)} · {s.clientNom}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {!ready ? (
        <div
          role={loadState === "error" ? "alert" : "status"}
          aria-busy={loadState === "loading"}
          className="mt-3 rounded-[var(--radius-sheet)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-4 py-3.5 text-sm sm:px-5"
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
            <ActionButton onClick={() => setReloadKey((k) => k + 1)} className="mt-2">
              {isEn ? "Retry" : "Réessayer"}
            </ActionButton>
          ) : null}
        </div>
      ) : (
      <article className="mt-3 rounded-[var(--radius-sheet)] border border-[var(--hairline-strong)] bg-[var(--sheet)]">
        <div className="px-4 py-3 sm:px-5">
          <h3 className="text-sm font-semibold">
            {isEn ? "Archived slip · Does it match this machine?" : "Bon archivé · Est-ce la même machine ?"}
          </h3>
          <p className="text-sm text-[var(--ink-muted)]">
            {c.targetEquipmentLabel ?? (isEn ? "Scheduled visit" : "Visite prévue")}
          </p>
          {isEn && enObservations ? (
            <p className="mt-2 text-xs font-semibold text-[var(--ink-muted)]">Original slip · French, verbatim</p>
          ) : null}
          <blockquote lang="fr" className="mt-2 border-l-2 border-[var(--workshop)] bg-[var(--paper)] px-3 py-2 font-[family-name:var(--font-mono)] text-sm leading-relaxed text-[var(--ink)]">
            Matériel : {c.candidateReturnSlip.materiel ?? "—"}
            <br />« {c.candidateReturnSlip.observations} »
          </blockquote>
          {isEn && enObservations ? (
            <div lang="en" className="mt-2 border-l-2 border-[var(--hairline-strong)] px-3 py-1 text-sm leading-relaxed text-[var(--ink)]">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">English translation · for reading only, the AI and checks use the French original</p>
              <p className="mt-1">
                Equipment: {translateSlipField(c.planifId, "returnMateriel", c.candidateReturnSlip.materiel) ?? c.candidateReturnSlip.materiel ?? "—"}
                <br />“{enObservations}”
              </p>
            </div>
          ) : null}
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {c.piecesLogPresent
              ? isEn ? "Slip found in the parts log" : "Bon présent dans le journal des pièces"
              : isEn ? "Part mentioned only in the slip notes" : "Pièce citée uniquement dans les observations"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2" aria-live="polite">
            {anthropicConfigured ? (
              <ActionButton
                title={isEn ? "Anthropic checks the archived slip only" : "Anthropic vérifie uniquement le bon archivé"}
                tone="primary"
                disabled={loading}
                onClick={() => void runReader()}
              >
                {loading
                  ? isEn ? "Reading…" : "Lecture en cours…"
                  : isEn ? "Check slip with AI" : "Vérifier le bon avec l’IA"}
              </ActionButton>
            ) : (
              <span className="text-sm">{isEn ? "AI unavailable · Review manually" : "IA indisponible · Vérification manuelle"}</span>
            )}
          </div>
          {readerFailed && (
            <p role="alert" className="mt-2 text-sm text-[var(--refusal-ink)]">
              {isEn ? "No new result. Any previous reading is unchanged. Retry or check manually." : "Aucun nouveau résultat. La lecture précédente reste inchangée. Réessayez ou vérifiez le bon."}
            </p>
          )}
          {assessment && !loading ? (
            <div
              role="status"
              className="mt-3 border-t border-[var(--hairline)] pt-3 text-sm leading-relaxed"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ink)]">
                  {assessment.mode === "anthropic_verified"
                    ? isEn
                      ? `AI reading checked by server (${assessment.modelUsed})`
                      : `Lecture IA vérifiée par le serveur (${assessment.modelUsed})`
                    : isEn
                      ? "No validated AI result · Review manually"
                      : "Aucun résultat IA validé · Vérification manuelle"}
                </span>
                {assessment.verdict ? (
                  <span className={`${TAG} ${VERDICT_LABELS[assessment.verdict].tone}`}>
                    {isEn ? VERDICT_LABELS[assessment.verdict].en : VERDICT_LABELS[assessment.verdict].fr}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[var(--ink-muted)]" lang="fr">{isEn && "FR · "}{assessment.reasonFr}</p>
              {assessment.exactQuote ? (
                <p lang="fr" className="mt-1 font-[family-name:var(--font-mono)] text-xs text-[var(--workshop)]">
                  « {assessment.exactQuote} »
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="border-t border-[var(--hairline)] px-4 py-2 sm:px-5">
          {shownReview ? (
            <div className="border-l-2 border-[var(--hairline-strong)] pl-3 text-sm leading-relaxed">
              <p className="font-semibold text-[var(--ink)]">
                {shownReview.lane === "planner_confirmation"
                  ? isEn
                    ? "Checks consistent · Dispatcher to confirm"
                    : "Preuves concordantes · À confirmer"
                  : isEn
                    ? "Manual review required"
                    : "Revue manuelle requise"}
              </p>
            </div>
          ) : null}
        </div>
        {/* Sandbox decision only. No schedule write. */}
        <div className="flex flex-col justify-between gap-2 px-4 pb-2 sm:flex-row sm:items-center sm:px-5">
          <div>
            <p role="status" className="text-sm font-semibold text-[var(--ink)]">
              {decision === "confirmed_link"
                ? isEn
                  ? "Link noted in sandbox · Visit stays scheduled"
                  : "Lien confirmé en bac à sable · Visite toujours maintenue"
                : decision === "rejected_link"
                  ? isEn
                    ? "Link rejected in sandbox · Visit stays scheduled"
                    : "Lien rejeté en bac à sable · Visite toujours maintenue"
                  : isEn
                    ? "Dispatcher decision · Simulation"
                    : "Avis du planning · Simulation"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton
              tone={decision === "confirmed_link" ? "primary" : "secondary"}
              aria-pressed={decision === "confirmed_link"}
              onClick={() => setDecision("confirmed_link")}
            >
              {isEn ? "Confirm link" : "Confirmer le lien"}
            </ActionButton>
            <ActionButton
              tone={decision === "rejected_link" ? "danger" : "secondary"}
              aria-pressed={decision === "rejected_link"}
              onClick={() => setDecision("rejected_link")}
            >
              {isEn ? "Reject" : "Rejeter"}
            </ActionButton>
          </div>
        </div>
        <div className="px-4 text-sm sm:px-5">
          {shownReview ? (
            <ul className="mt-1 list-disc pl-4 text-[var(--ink-muted)]">
              {(isEn ? shownReview.reasonsEn : shownReview.reasonsFr).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
          <details>
            <summary className="min-h-[44px] cursor-pointer py-3 text-sm font-semibold text-[var(--ink)]">
              {isEn ? "View source and visit details" : "Voir le bon source et la visite"}
            </summary>
            <div className="mt-2">
              <header className="mb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`${TAG} border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]`}>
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
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  {formatVisit(c.datePrevue, c.creneauPrevu, isEn)} ·{" "}
                  <span className="font-[family-name:var(--font-mono)]">{c.targetEquipmentId}</span>
                  {c.targetEquipmentLabel ? ` (${c.targetEquipmentLabel})` : ""} ·{" "}
                  <span className="font-[family-name:var(--font-mono)]">{c.expectedPartSku}</span>
                </p>
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  {c.contratId
                    ? isEn
                      ? `Contract ${c.contratId}`
                      : `Contrat ${c.contratId}`
                    : isEn
                      ? "No maintenance contract covers this machine"
                      : "Aucun contrat de maintenance sur cette machine"}
                </p>
              </header>
              <p className="text-sm font-semibold text-[var(--ink)]">
                {isEn
                  ? `Source return slip (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · ${c.candidateReturnSlip.type} · ${c.candidateReturnSlip.resultat})`
                  : `Bon retour source (${c.candidateReturnSlip.bonId} · ${c.candidateReturnSlip.dateInterv} · ${c.candidateReturnSlip.type} · ${c.candidateReturnSlip.resultat})`}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-subtle)]">
                {isEn
                  ? `Origin slip ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel: "${c.originSlip.materiel ?? "—"}"${enOriginMateriel ? `, English translation: "${enOriginMateriel}"` : ""}). Lyon EBP has no origin-link column.`
                  : `Bon d’origine ${c.originSlipId} (${c.originSlip.dateInterv}, Matériel : « ${c.originSlip.materiel ?? "—"} »). Pas de colonne intervention_origine dans EBP Lyon.`}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--ink-subtle)]">
                {c.piecesLogPresent
                  ? isEn
                    ? `Return slip found in the parts log (pieces_utilisees.csv).`
                    : `Bon retour présent dans le journal des pièces (pieces_utilisees.csv).`
                  : isEn
                    ? `Return slip missing from the parts log (pieces_utilisees.csv): the part appears only in the Observations.`
                    : `Bon retour absent du journal des pièces (pieces_utilisees.csv) : la pièce n’apparaît que dans les Observations.`}
              </p>
            </div>
          </details>
        </div>
        <div className="border-t border-[var(--hairline)] px-4 py-3 sm:px-5">
          <h3 className="text-sm font-semibold">
            {isEn ? "Field note · Local only, never sent to AI" : "Note terrain · Locale, jamais envoyée à l’IA"}
          </h3>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {dictation === "listening" ? (
              <>
                <ActionButton onClick={() => stopRecognition(false)}>
                  {isEn ? "Stop" : "Arrêter"}
                </ActionButton>
                <ActionButton tone="quiet" onClick={() => stopRecognition(true)}>
                  {isEn ? "Cancel" : "Annuler"}
                </ActionButton>
              </>
            ) : (
              <ActionButton
                onClick={() => void startDictation()}
                disabled={dictation === "checking"}
                aria-describedby="lyon-dictation-status"
              >
                {isEn ? "Dictate an update" : "Dicter une mise à jour"}
              </ActionButton>
            )}
            <ActionButton
              onClick={() => {
                const box = textareaRef.current;
                box?.scrollIntoView({ block: "center" });
                box?.focus();
              }}
            >
              {isEn ? "Type a note" : "Saisir une note"}
            </ActionButton>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-subtle)]">
            {isEn
              ? "French dictation requires on-device support. If unavailable, type your note."
              : "La dictée en français nécessite une reconnaissance locale. Si elle est indisponible, saisissez la note."}
          </p>
          <p className="mt-1">
            <span id="lyon-dictation-status" role="status" aria-live="polite" className="text-xs text-[var(--ink-muted)]">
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
          <label htmlFor="lyon-field-update" className="block text-sm font-semibold text-[var(--ink)]">
            {isEn ? "New technician update (French text)" : "Nouvelle mise à jour technicien (texte)"}
          </label>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-subtle)]">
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
            className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-3 py-2 text-base text-[var(--ink)]"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <ActionButton onClick={addUpdate} disabled={draft.trim().length === 0}>
              {isEn ? "Add to review (local preview)" : "Ajouter à la revue (aperçu local)"}
            </ActionButton>
            {updateMessage ? (
              <span
                role={updateMessage.ok ? "status" : "alert"}
                className={`text-xs ${updateMessage.ok ? "text-[var(--ink-muted)]" : "text-[var(--refusal-ink)]"}`}
              >
                {updateMessage.text}
              </span>
            ) : null}
          </div>
          {updates.length > 0 ? (
            <ul className="mt-3 divide-y divide-[var(--hairline)] border-t border-[var(--hairline)]">
              {updates.map((u) => (
                <li key={u.id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[var(--ink-subtle)]">
                      {isEn ? "Operator entry · unverified" : "Saisie opérateur · non vérifiée"} ·{" "}
                      {new Intl.DateTimeFormat(isEn ? "en-GB" : "fr-FR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(u.receivedAt))}
                    </span>
                    <span
                      className={`${TAG} ${
                        u.conflict
                          ? "border-[var(--caution-ink)] bg-[var(--caution-bg)] text-[var(--caution-ink)]"
                          : "border-[var(--hairline-strong)] bg-[var(--inset)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {u.conflict ? (isEn ? "! To check · conflict" : "! À vérifier · conflit") : isEn ? "To check" : "À vérifier"}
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

      </article>
      )}
    </section>
  );
}
