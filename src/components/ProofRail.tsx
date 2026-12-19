"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type continuiteEvidence from "@/data/continuite-evidence.json";
import type { ContinuiteAction, ContinuiteState } from "@/lib/continuite-engine";

export type SegmentState = "pending" | "partial" | "ready" | "broken";
export type Locale = "fr" | "en";

interface ProofRailProps {
  state: ContinuiteState;
  evidence: typeof continuiteEvidence;
  locale: Locale;
  busy: boolean;
  onAction: (action: ContinuiteAction) => void;
  actionShelf: ReactNode;
}

interface GateModel {
  num: string;
  label: string;
  state: SegmentState;
  statusWord: string;
  sourceLines: string[];
  disruptions: Array<{ label: string; action: ContinuiteAction }>;
}

function buildGates(
  state: ContinuiteState,
  evidence: typeof continuiteEvidence,
  locale: Locale,
): GateModel[] {
  const isEn = locale === "en";

  let g1: SegmentState = "pending";
  let g1Word = isEn ? "To check" : "À vérifier";
  if (state.source0045Status === "recurrence_keep") {
    g1 = "broken";
    g1Word = isEn ? "Recurrence" : "Récidive";
  } else if (state.source0045Status === "released") {
    g1 = "ready";
    g1Word = isEn ? "Released" : "Libéré";
  } else if (state.source0045Status === "tech_confirmed_resolved") {
    g1 = "partial";
    g1Word = isEn ? "Tech OK" : "Terrain OK";
  }

  let g2: SegmentState = "pending";
  let g2Word = isEn ? "To check" : "À vérifier";
  if (state.partStatus === "missing_removed") {
    g2 = "broken";
    g2Word = isEn ? "Missing" : "Absente";
  } else if (state.partStatus === "confirmed_in_van") {
    g2 = "ready";
    g2Word = isEn ? "In hand" : "En main";
  }

  const both3 = state.arrivalFeasible && state.accessConfirmed;
  const one3 = state.arrivalFeasible !== state.accessConfirmed;
  const lost3 =
    !both3 &&
    (state.tuesdayOfferStatus === "invalidated" ||
      state.tuesdayOfferStatus === "incident_dispatch_required");

  let g3: SegmentState = "pending";
  let g3Word = isEn ? "To check" : "À vérifier";
  if (both3) {
    g3 = "ready";
    g3Word = isEn ? "OK" : "Validés";
  } else if (
    lost3 &&
    state.source0045Status === "released" &&
    state.partStatus === "confirmed_in_van"
  ) {
    g3 = "broken";
    g3Word = !state.arrivalFeasible
      ? isEn
        ? "No route"
        : "Trajet KO"
      : isEn
        ? "No access"
        : "Accès KO";
  } else if (one3) {
    g3 = "partial";
    g3Word = state.arrivalFeasible
      ? isEn
        ? "Access?"
        : "Accès ?"
      : isEn
        ? "Route?"
        : "Trajet ?";
  }

  return [
    {
      num: "1",
      label: isEn ? "Return" : "Retour",
      state: g1,
      statusWord: g1Word,
      sourceLines: [
        `${evidence.freeingReturn.planifId} · Collectivia Paris-15e (${evidence.freeingReturn.equipementId})`,
        `Technicienne : Émilie Breton (${evidence.freeingReturn.techId})`,
        `Réparation antérieure : ${evidence.freeingReturn.resolvedId} (${evidence.freeingReturn.resolvedDate}, ${evidence.freeingReturn.resolvedTechId}, ${evidence.freeingReturn.expectedPartRef})`,
        evidence.freeingReturn.resolvedNoteFr,
      ],
      disruptions: [
        {
          label: isEn ? "Report recurrence" : "Signaler récidive",
          action: "recurrence_0045",
        },
      ],
    },
    {
      num: "2",
      label: isEn ? "Part" : "Pièce",
      state: g2,
      statusWord: g2Word,
      sourceLines: [
        `${evidence.target.partRef} — ${evidence.target.partLibelle}`,
        `Stock camion (${evidence.freeingReturn.techId}) : ${evidence.freeingReturn.vanStockDeclaredQty} (nov.) · Dépôts : ${evidence.target.warehouseGennevilliersQty}/${evidence.target.warehouseVenissieuxQty}`,
      ],
      disruptions: [
        {
          label: isEn ? "Part missing" : "Pièce absente",
          action: "remove_part_from_van",
        },
      ],
    },
    {
      num: "3",
      label: isEn ? "Route + access" : "Trajet + accès",
      state: g3,
      statusWord: g3Word,
      sourceLines: [
        `${evidence.target.clientNom}, ${evidence.target.adresse} (${evidence.target.contactNom})`,
        `Contrat ${evidence.target.contratId} · Dossier ${evidence.target.planifId} / ${evidence.target.equipementId}`,
        `Garde-fou : ${evidence.collisionGuard.reasonFr}`,
      ],
      disruptions: [
        {
          label: isEn ? "Route impossible" : "Trajet impossible",
          action: "set_arrival_infeasible",
        },
        {
          label: isEn ? "Access blocked" : "Accès bloqué",
          action: "revoke_access",
        },
      ],
    },
  ];
}

function GateGlyph({ state, changed = false }: { state: SegmentState; changed?: boolean }) {
  const cue = changed && (state === "ready" || state === "partial") ? "proof-changed-cue" : "";
  if (state === "ready") {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--workshop)] text-[11px] font-bold text-[var(--paper)] ${cue}`}
      >
        ✓
      </span>
    );
  }
  if (state === "broken") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--refusal-ink)] text-[11px] font-bold text-[var(--paper)]"
      >
        ✕
      </span>
    );
  }
  if (state === "partial") {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-[var(--ink)] bg-[var(--paper)] ${cue}`}
      >
        <span className="h-2 w-2 rounded-full bg-[var(--ink)]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-block h-5 w-5 shrink-0 rounded-full border-2 border-dashed border-[var(--hairline-strong)]"
    />
  );
}

/**
 * Chunky one-color evergreen workshop silhouette: perforated ghost-shaped service ticket
 * with sparse ordered-dot pattern (purely decorative, DOM text carries all meaning).
 */
function GhostTicketMark({ released = false }: { released?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 56 64"
      fill="none"
      className={`h-12 w-11 shrink-0 sm:h-14 sm:w-12 ${
        released ? "opacity-35" : "text-[var(--workshop)]"
      }`}
    >
      <defs>
        <pattern id="brevane-ghost-dots" width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.85" fill="currentColor" opacity="0.28" />
        </pattern>
      </defs>
      {/* Ghost-ticket body with scalloped bottom hem */}
      <path
        d="M6 18C6 9.5 13 4 28 4C43 4 50 9.5 50 18V56L43 50.5L36 56L28 50.5L20 56L13 50.5L6 56V18Z"
        fill="url(#brevane-ghost-dots)"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* Top ticket perforation line */}
      <line
        x1="9"
        y1="20"
        x2="47"
        y2="20"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
      {/* Two workshop punch-holes (subtle ghost eyes) */}
      <circle cx="20.5" cy="31" r="2.6" fill="currentColor" />
      <circle cx="35.5" cy="31" r="2.6" fill="currentColor" />
      {/* Printed ticket line */}
      <line x1="16" y1="41" x2="40" y2="41" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Chunky one-color evergreen dithered service van (side/rear view) with open rear doors
 * revealing the regulator REGUL-VUL-107 in ink outline. Never a CTA, never replaces text.
 */
function ServiceVanMark({ partStatus }: { partStatus: ContinuiteState["partStatus"] }) {
  const isMissing = partStatus === "missing_removed";
  const isConfirmed = partStatus === "confirmed_in_van";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 84 44"
      fill="none"
      className={`h-9 w-[68px] shrink-0 sm:h-10 sm:w-[76px] ${
        isMissing ? "text-[var(--refusal-ink)]" : "text-[var(--workshop)]"
      }`}
    >
      <defs>
        <pattern id="brevane-van-dots" width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.85" fill="currentColor" opacity="0.24" />
        </pattern>
      </defs>
      {/* Utility van body (side/cab left + open rear bay right) */}
      <path
        d="M4 33V20L12 10H48V33H4Z"
        fill="url(#brevane-van-dots)"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Cab window */}
      <path d="M13 13H23V20H9L13 13Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.6" />
      {/* Open rear cargo bay frame */}
      <rect
        x="48"
        y="10"
        width="26"
        height="23"
        fill="var(--paper)"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      {/* Swung-open rear door leaf */}
      <path d="M74 10L81 7V36L74 33" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      {/* Wheels */}
      <circle cx="18" cy="35" r="5" fill="var(--paper)" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="18" cy="35" r="1.5" fill="currentColor" />
      <circle cx="56" cy="35" r="5" fill="var(--paper)" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="56" cy="35" r="1.5" fill="currentColor" />

      {/* Regulator REGUL-VUL-107 inside rear bay */}
      {isMissing ? (
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <line x1="54" y1="15" x2="68" y2="28" />
          <line x1="68" y1="15" x2="54" y2="28" />
        </g>
      ) : isConfirmed ? (
        <g>
          <rect
            x="53"
            y="14"
            width="16"
            height="14"
            rx="1.5"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M57 21.5L60 24.5L65.5 18"
            stroke="var(--paper)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : (
        <g>
          {/* Dashed outline regulator: awaiting physical verification */}
          <rect
            x="53"
            y="14"
            width="16"
            height="14"
            rx="1.5"
            fill="var(--paper)"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeDasharray="3 2"
          />
          <circle cx="58" cy="21" r="1.8" stroke="currentColor" strokeWidth="1.4" />
          <line x1="62" y1="19" x2="66" y2="19" stroke="currentColor" strokeWidth="1.4" />
          <line x1="62" y1="23" x2="66" y2="23" stroke="currentColor" strokeWidth="1.4" />
        </g>
      )}
    </svg>
  );
}

export function ProofRail({
  state,
  evidence,
  locale,
  busy,
  onAction,
  actionShelf,
}: ProofRailProps) {
  const isEn = locale === "en";
  const gates = buildGates(state, evidence, locale);

  const satActive = state.saturdayStatus === "preserved";
  const tueStatus = state.tuesdayOfferStatus;
  const isIncident = tueStatus === "incident_dispatch_required";
  const tueConfirmed = tueStatus === "confirmed";
  const tueOffered = tueStatus === "offered";
  const tueWithdrawn = tueStatus === "invalidated";

  // Accurate calendar delta (5 Dec - 1 Dec = 4 days) — shown ONLY after confirmed
  const targetDay = new Date(`${evidence.target.date}T12:00:00Z`);
  const earlierDay = new Date(`${evidence.freeingReturn.date}T12:00:00Z`);
  const daysEarlier = Math.round((targetDay.getTime() - earlierDay.getTime()) / 86_400_000);

  // Authoritative state-change cues (zero animation on initial mount or polling)
  const gateSig = gates.map((g) => g.state);
  const prevGateRef = useRef<SegmentState[]>(gateSig);
  const [changedMask, setChangedMask] = useState<[boolean, boolean, boolean]>([false, false, false]);

  const prevOfferRef = useRef(tueStatus);
  const [justConfirmed, setJustConfirmed] = useState(false);

  useEffect(() => {
    const prev = prevGateRef.current;
    const nextMask: [boolean, boolean, boolean] = [
      prev[0] !== gateSig[0] && (gateSig[0] === "ready" || gateSig[0] === "partial"),
      prev[1] !== gateSig[1] && (gateSig[1] === "ready" || gateSig[1] === "partial"),
      prev[2] !== gateSig[2] && (gateSig[2] === "ready" || gateSig[2] === "partial"),
    ];
    prevGateRef.current = gateSig;
    if (nextMask[0] || nextMask[1] || nextMask[2]) {
      setChangedMask(nextMask);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateSig[0], gateSig[1], gateSig[2]]);

  useEffect(() => {
    const prev = prevOfferRef.current;
    prevOfferRef.current = tueStatus;
    if (prev === "offered" && tueStatus === "confirmed") {
      setJustConfirmed(true);
    } else if (tueStatus !== "confirmed") {
      setJustConfirmed(false);
    }
  }, [tueStatus]);

  const withdrawnReasonShort =
    state.source0045Status === "recurrence_keep"
      ? isEn
        ? "Recurrence at Collectivia"
        : "Récidive Collectivia"
      : state.partStatus === "missing_removed"
        ? isEn
          ? "Part missing"
          : "Pièce absente"
        : !state.arrivalFeasible
          ? isEn
            ? "Route infeasible"
            : "Trajet impossible"
          : isEn
            ? "Access blocked"
            : "Accès bloqué";

  return (
    <section
      aria-label={isEn ? "Dispatch board" : "Tableau de planification"}
      className="space-y-4"
    >
      {/* IMMEDIATE POST-COMMIT INCIDENT BAR (AS-IS) */}
      {isIncident ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 bg-[var(--safety-orange)] px-4 py-3 text-[var(--ink)]"
        >
          <span aria-hidden="true" className="text-sm font-bold">
            ▲
          </span>
          <p className="text-sm font-bold leading-snug">
            {isEn
              ? "Incident after booking · Tuesday stays reserved · Planner takes over."
              : "Incident après réservation · Mardi reste retenu · Reprise planification."}
          </p>
        </div>
      ) : null}

      {/* CONFIRMED-ONLY RESTRAINED WORKSHOP INK STAMP ("4 JOURS PLUS TÔT") */}
      {tueConfirmed ? (
        <div
          data-testid="confirmed-delta"
          className={`flex flex-wrap items-center justify-between gap-3 py-1 ${
            justConfirmed ? "booking-confirmed-cue" : ""
          }`}
        >
          <div className="ink-stamp inline-flex items-center gap-2 bg-[var(--paper)] px-3.5 py-1.5 text-[var(--workshop)]">
            <span className="font-display text-lg font-bold uppercase tracking-wider sm:text-xl">
              ← {daysEarlier} {isEn ? "days earlier" : "jours plus tôt"}
            </span>
          </div>
          <span className="font-[family-name:var(--font-mono)] text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            {isEn ? "Same technician · sandbox confirmed" : "Même équipe · confirmé en essai"}
          </span>
        </div>
      ) : null}

      {/* ONE LARGE VISUAL 2-DATE DISPATCH BOARD (TUESDAY LEFT -> SATURDAY RIGHT) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_44px_1fr] sm:items-stretch sm:gap-2">
        {/* LEFT COLUMN: TUESDAY 1 DEC · 13h30–15h30 */}
        <div className="flex flex-col">
          <div className="flex items-baseline justify-between border-b-2 border-[var(--ink)] pb-1.5">
            <span className="font-display text-base font-bold uppercase tracking-tight text-[var(--ink)] sm:text-xl">
              {isEn ? "Tue 1 Dec" : "Mar. 1er déc."}
            </span>
            <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[var(--ink-muted)] tabular-nums sm:text-sm">
              13h30–15h30
            </span>
          </div>

          {/* TUESDAY SLOT TILE — VISUALLY TRANSFORMS BY AUTHORITATIVE SERVER STATE */}
          {tueConfirmed ? (
            <div
              data-booking-confirmed={justConfirmed ? "true" : undefined}
              className={`mt-2.5 flex min-h-[172px] flex-1 flex-col justify-between rounded-[6px] bg-[var(--workshop)] p-4 text-[var(--paper)] sm:min-h-[196px] sm:p-5 ${
                justConfirmed ? "booking-confirmed-cue" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[var(--paper)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--workshop)]">
                  ■ {isEn ? "Confirmed" : "Confirmé"}
                </span>
                <span className="font-[family-name:var(--font-mono)] text-[11px] opacity-85">
                  P1
                </span>
              </div>
              <div className="my-2">
                <p className="font-display text-2xl font-bold leading-tight sm:text-3xl">
                  Sushi Kumo
                </p>
                <p className="mt-1 text-xs opacity-90">Émilie Breton · Nanterre</p>
              </div>
              <p className="text-[11px] opacity-80 line-through">Collectivia</p>
            </div>
          ) : isIncident ? (
            <div className="mt-2.5 flex min-h-[172px] flex-1 flex-col justify-between rounded-[6px] border-2 border-[var(--safety-orange)] bg-[var(--ink)] p-4 text-[var(--paper)] sm:min-h-[196px] sm:p-5">
              <span className="inline-flex w-fit items-center gap-1.5 rounded bg-[var(--safety-orange)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--ink)]">
                ▲ {isEn ? "Held · incident" : "Retenu · incident"}
              </span>
              <div className="my-2">
                <p className="font-display text-2xl font-bold leading-tight sm:text-3xl">
                  Sushi Kumo
                </p>
                <p className="mt-1 text-xs text-[#d6d4cc]">{withdrawnReasonShort}</p>
              </div>
              <p className="text-[11px] font-medium text-[#ffb496]">
                {isEn ? "Planner call required" : "Appel planification requis"}
              </p>
            </div>
          ) : tueOffered ? (
            <div className="mt-2.5 flex min-h-[172px] flex-1 flex-col justify-between rounded-[6px] border-2 border-dashed border-[var(--workshop)] bg-[var(--workshop-wash)] p-4 text-[var(--ink)] sm:min-h-[196px] sm:p-5">
              <span className="inline-flex w-fit items-center gap-1.5 rounded border border-[var(--workshop)] bg-[var(--sheet)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--workshop)]">
                ◧ {isEn ? "Proposed" : "Proposé"}
              </span>
              <div className="my-2">
                <p className="font-display text-2xl font-bold leading-tight text-[var(--workshop)] sm:text-3xl">
                  ← Sushi Kumo ?
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Émilie Breton · {isEn ? "awaiting client" : "attente client"}
                </p>
              </div>
              <p className="text-[11px] text-[var(--ink-subtle)] line-through">Collectivia</p>
            </div>
          ) : tueWithdrawn ? (
            <div className="hatch-withdrawn mt-2.5 flex min-h-[172px] flex-1 flex-col justify-between rounded-[6px] border-2 border-[var(--refusal-ink)] bg-[var(--sheet)] p-4 text-[var(--refusal-ink)] sm:min-h-[196px] sm:p-5">
              <span className="inline-flex w-fit items-center gap-1.5 rounded bg-[var(--refusal-ink)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--paper)]">
                ✕ {isEn ? "Withdrawn" : "Retiré"}
              </span>
              <div className="my-2">
                <p className="font-display text-xl font-bold leading-tight sm:text-2xl">
                  {withdrawnReasonShort}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  {isEn ? "Saturday stays booked" : "Samedi reste maintenu"}
                </p>
              </div>
              <p className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-subtle)]">
                Émilie Breton
              </p>
            </div>
          ) : (
            /* WAITING / BLOCKED: PERFORATED GHOST-SHAPED SERVICE TICKET (EVERGREEN INK ON CREAM) */
            <div
              data-testid="ghost-service-ticket"
              className="workshop-dots mt-2.5 flex min-h-[172px] flex-1 flex-col justify-between rounded-[6px] border-2 border-[var(--workshop)] bg-[var(--sheet)] p-3.5 text-[var(--ink)] sm:min-h-[196px] sm:p-5"
            >
              {/* Perforated ticket stub header */}
              <div className="flex items-start justify-between gap-2 border-b border-dashed border-[var(--workshop)] pb-2">
                <span className="inline-flex items-center gap-1.5 rounded border border-[var(--workshop)] bg-[var(--paper)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--workshop)]">
                  {state.source0045Status === "recurrence_keep"
                    ? isEn
                      ? "Recurrence"
                      : "Récidive"
                    : state.source0045Status === "released"
                      ? isEn
                        ? "Slot open"
                        : "Libre"
                      : isEn
                        ? "Return to check"
                        : "Retour à vérifier"}
                </span>
                <GhostTicketMark released={state.source0045Status === "released"} />
              </div>

              <div className="my-1.5">
                <p
                  className={`font-display text-2xl font-bold leading-tight sm:text-3xl ${
                    state.source0045Status === "released"
                      ? "text-[var(--ink-subtle)] line-through"
                      : "text-[var(--ink)]"
                  }`}
                >
                  Collectivia
                </p>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">Émilie Breton</p>
              </div>

              <p className="font-[family-name:var(--font-mono)] text-[11px] font-medium text-[var(--workshop)]">
                {state.source0045Status === "released"
                  ? isEn
                    ? "Waiting part / route"
                    : "Attente pièce / trajet"
                  : isEn
                    ? "Ghost return · blocks Tue"
                    : "Retour fantôme · bloque mardi"}
              </p>
            </div>
          )}
        </div>

        {/* CENTER DIRECTIONAL ARROW (DESKTOP) */}
        <div
          aria-hidden="true"
          className="hidden flex-col items-center justify-center pt-8 sm:flex"
        >
          <span
            className={`font-display text-3xl font-bold leading-none ${
              tueConfirmed
                ? "text-[var(--workshop)]"
                : tueOffered
                  ? "text-[var(--workshop)]"
                  : tueWithdrawn
                    ? "text-[var(--refusal-ink)]"
                    : "text-[var(--hairline-strong)]"
            }`}
          >
            {tueWithdrawn ? "✕" : "←"}
          </span>
          {tueConfirmed ? (
            <span className="mt-1 font-[family-name:var(--font-mono)] text-[11px] font-bold text-[var(--workshop)]">
              -{daysEarlier}j
            </span>
          ) : null}
        </div>

        {/* RIGHT COLUMN: SATURDAY 5 DEC · 15h30–17h30 */}
        <div className="flex flex-col">
          <div className="flex items-baseline justify-between border-b-2 border-[var(--ink)] pb-1.5">
            <span className="font-display text-base font-bold uppercase tracking-tight text-[var(--ink)] sm:text-xl">
              {isEn ? "Sat 5 Dec" : "Sam. 5 déc."}
            </span>
            <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[var(--ink-muted)] tabular-nums sm:text-sm">
              15h30–17h30
            </span>
          </div>

          {/* SATURDAY TILE: SOLID DARK INK UNTIL CONFIRMED -> GHOST OUTLINE AFTER CONFIRM */}
          {satActive ? (
            <div className="mt-2.5 flex min-h-[172px] flex-1 flex-col justify-between rounded-[6px] bg-[var(--ink)] p-4 text-[var(--paper)] sm:min-h-[196px] sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[var(--paper)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--ink)]">
                  ■ {isEn ? "Booked" : "Maintenu"}
                </span>
                <span className="font-[family-name:var(--font-mono)] text-[11px] text-[#c8ccc4]">
                  P1
                </span>
              </div>
              <div className="my-2">
                <p className="font-display text-2xl font-bold leading-tight sm:text-3xl">
                  Sushi Kumo
                </p>
                <p className="mt-1 text-xs text-[#c8ccc4]">Premium · Nanterre</p>
              </div>
              <p className="text-[11px] text-[#c8ccc4]">
                {tueOffered
                  ? isEn
                    ? "Kept until accepted"
                    : "Fixé jusqu'à accord"
                  : isEn
                    ? "Current slot"
                    : "Créneau actuel"}
              </p>
            </div>
          ) : (
            <div className="mt-2.5 flex min-h-[172px] flex-1 flex-col justify-between rounded-[6px] border-2 border-dashed border-[var(--hairline-strong)] bg-transparent p-4 text-[var(--ink-subtle)] sm:min-h-[196px] sm:p-5">
              <span className="inline-flex w-fit items-center gap-1 rounded border border-[var(--hairline-strong)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--ink-subtle)]">
                — {isEn ? "Replaced" : "Remplacé"}
              </span>
              <div className="my-2">
                <p className="font-display text-2xl font-bold leading-tight line-through sm:text-3xl">
                  Sushi Kumo
                </p>
                <p className="mt-1 text-xs">
                  {isEn ? "Moved to Tuesday" : "Déplacé au mardi"}
                </p>
              </div>
              <p className="text-[11px]">{isEn ? "Sandbox only" : "Simulation"}</p>
            </div>
          )}
        </div>
      </div>

      {/* 3 HIGH-CONTRAST IN-PLACE GATES (WITH DITHERED SERVICE VAN + REGUL-VUL-107 IN GATE 2) */}
      <div
        aria-label={isEn ? "Three verification gates" : "Trois verrous de vérification"}
        className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.45fr_1fr]"
      >
        {gates.map((g, idx) => (
          <div
            key={g.num}
            className={`flex items-center justify-between gap-2.5 rounded-[6px] border px-3 py-2 sm:px-3.5 sm:py-2.5 ${
              g.state === "ready"
                ? "border-[var(--workshop)] bg-[var(--workshop-wash)]"
                : g.state === "broken"
                  ? "border-[var(--refusal-ink)] bg-[var(--refusal-bg)]"
                  : "border-[var(--hairline-strong)] bg-[var(--sheet)]"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <GateGlyph state={g.state} changed={changedMask[idx]} />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold leading-tight text-[var(--ink)] sm:text-sm">
                  {g.num} · {g.label}
                </p>
                <p
                  className={`truncate text-[11px] font-semibold leading-tight ${
                    g.state === "ready"
                      ? "text-[var(--workshop)]"
                      : g.state === "broken"
                        ? "text-[var(--refusal-ink)]"
                        : "text-[var(--ink-subtle)]"
                  }`}
                >
                  {g.statusWord}
                  {g.num === "2" ? ` · ${evidence.target.partRef}` : ""}
                </p>
              </div>
            </div>
            {g.num === "2" ? <ServiceVanMark partStatus={state.partStatus} /> : null}
          </div>
        ))}
      </div>

      {/* ONE DOMINANT 56PX ACTION SHELF */}
      {actionShelf}

      {/* EXPANDABLE DETAILS BELOW THE FOLD: ALL SOURCE PROOFS & DISRUPTION SCENARIOS */}
      <details className="border-t border-[var(--hairline)] pt-3 text-xs text-[var(--ink-subtle)]">
        <summary className="cursor-pointer select-none font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]">
          {isEn
            ? "Source proofs & disruption controls (recurrence, missing part, route, access)"
            : "Preuves sources & scénarios d’échec (récidive, pièce, trajet, accès)"}
        </summary>
        <div className="mt-3 divide-y divide-[var(--hairline)] border-t border-[var(--hairline)]">
          {gates.map((g) => (
            <div key={g.num} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[var(--ink)]">
                  {g.num} · {g.label} — {g.statusWord}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {g.disruptions.map((d) => (
                    <button
                      key={d.action}
                      type="button"
                      disabled={busy}
                      onClick={() => onAction(d.action)}
                      className="pressable min-h-[36px] cursor-pointer rounded-[4px] border border-[var(--hairline-strong)] bg-[var(--sheet)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--refusal-ink)] hover:text-[var(--refusal-ink)] disabled:opacity-50"
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
              <ul className="mt-1.5 space-y-0.5 font-[family-name:var(--font-mono)] text-[11px] leading-relaxed text-[var(--ink-muted)]">
                {g.sourceLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
