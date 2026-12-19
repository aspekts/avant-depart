"use client";

import React from "react";
import type { ContinuiteState } from "@/lib/continuite-engine";

export type SegmentState = "pending" | "partial" | "ready" | "broken";

interface RailSegment {
  numeral: "I" | "II" | "III";
  label: string;
  sublabel: string;
  state: SegmentState;
  subnodes: Array<"done" | "pending" | "broken">;
}

interface ProofRailProps {
  state: ContinuiteState;
  locale: "fr" | "en";
}

function getSegments(state: ContinuiteState, locale: "fr" | "en"): RailSegment[] {
  const isInvalidated = state.tuesdayOfferStatus === "invalidated";
  const isIncident = state.tuesdayOfferStatus === "incident_dispatch_required";

  // Segment I: 2 subnodes (technician confirmation + dispatch release)
  const techNode: "done" | "pending" | "broken" =
    state.source0045Status === "recurrence_keep"
      ? "broken"
      : state.source0045Status === "tech_confirmed_resolved" ||
          state.source0045Status === "released"
        ? "done"
        : "pending";
  const releaseNode: "done" | "pending" | "broken" =
    state.source0045Status === "recurrence_keep"
      ? "broken"
      : state.source0045Status === "released"
        ? "done"
        : "pending";
  const seg1: SegmentState =
    techNode === "broken"
      ? "broken"
      : releaseNode === "done"
        ? "ready"
        : techNode === "done"
          ? "partial"
          : "pending";

  // Segment II: 1 physical check node
  const partNode: "done" | "pending" | "broken" =
    state.partStatus === "missing_removed"
      ? "broken"
      : state.partStatus === "confirmed_in_van"
        ? "done"
        : "pending";
  const seg2: SegmentState =
    partNode === "broken" ? "broken" : partNode === "done" ? "ready" : "pending";

  // Segment III: 2 independent subnodes (arrival + access)
  const arrivalNode: "done" | "pending" | "broken" = state.arrivalFeasible
    ? "done"
    : isInvalidated || isIncident
      ? "broken"
      : "pending";
  const accessNode: "done" | "pending" | "broken" = state.accessConfirmed
    ? "done"
    : isInvalidated || isIncident
      ? "broken"
      : "pending";
  const seg3: SegmentState =
    arrivalNode === "done" && accessNode === "done"
      ? "ready"
      : arrivalNode === "broken" || accessNode === "broken"
        ? "broken"
        : arrivalNode === "done" || accessNode === "done"
          ? "partial"
          : "pending";

  if (locale === "en") {
    return [
      {
        numeral: "I",
        label: "Relief",
        sublabel:
          seg1 === "ready"
            ? "Verified"
            : seg1 === "partial"
              ? "Field OK · dispatch"
              : seg1 === "broken"
                ? "Recurrence"
                : "Pending",
        state: seg1,
        subnodes: [techNode, releaseNode],
      },
      {
        numeral: "II",
        label: "Part",
        sublabel:
          seg2 === "ready"
            ? "In hand"
            : seg2 === "broken"
              ? "Withdrawn"
              : "Pending",
        state: seg2,
        subnodes: [partNode],
      },
      {
        numeral: "III",
        label: "Trip + Access",
        sublabel:
          seg3 === "ready"
            ? "Verified"
            : seg3 === "broken"
              ? !state.arrivalFeasible && !state.accessConfirmed
                ? "Trip & access blocked"
                : !state.arrivalFeasible
                  ? "Trip blocked"
                  : "Access blocked"
              : state.arrivalFeasible && !state.accessConfirmed
                ? "Access pending"
                : !state.arrivalFeasible && state.accessConfirmed
                  ? "Trip pending"
                  : "Pending",
        state: seg3,
        subnodes: [arrivalNode, accessNode],
      },
    ];
  }

  return [
    {
      numeral: "I",
      label: "Relève",
      sublabel:
        seg1 === "ready"
          ? "Vérifiée"
          : seg1 === "partial"
            ? "Terrain OK · planif."
            : seg1 === "broken"
              ? "Récidive"
              : "En attente",
      state: seg1,
      subnodes: [techNode, releaseNode],
    },
    {
      numeral: "II",
      label: "Pièce",
      sublabel:
        seg2 === "ready"
          ? "En main"
          : seg2 === "broken"
            ? "Retirée"
            : "En attente",
      state: seg2,
      subnodes: [partNode],
    },
    {
      numeral: "III",
      label: "Trajet + accès",
      sublabel:
        seg3 === "ready"
          ? "Validés"
          : seg3 === "broken"
            ? !state.arrivalFeasible && !state.accessConfirmed
              ? "Trajet & accès bloqués"
              : !state.arrivalFeasible
                ? "Trajet bloqué"
                : "Accès bloqué"
            : state.arrivalFeasible && !state.accessConfirmed
              ? "Accès à vérifier"
              : !state.arrivalFeasible && state.accessConfirmed
                ? "Trajet à valider"
                : "En attente",
      state: seg3,
      subnodes: [arrivalNode, accessNode],
    },
  ];
}

/**
 * Pure grayscale-legible 3-shape rail segment with 2+1+2 subnodes:
 * - Solid heavy bar + filled square(s) = verified
 * - Dashed open bar + hollow ring(s) = pending (half-filled for partial)
 * - Angled shear break + X = broken / withdrawn
 */
function SegmentBar({
  state,
  subnodes,
}: {
  state: SegmentState;
  subnodes: Array<"done" | "pending" | "broken">;
}) {
  if (state === "broken") {
    return (
      <svg aria-hidden="true" viewBox="0 0 120 18" className="h-[18px] w-full text-[var(--refusal-ink)]">
        <line x1="0" y1="9" x2="44" y2="9" stroke="currentColor" strokeWidth="3" />
        <line x1="40" y1="16" x2="48" y2="2" stroke="currentColor" strokeWidth="2.4" />
        <line x1="72" y1="16" x2="80" y2="2" stroke="currentColor" strokeWidth="2.4" />
        <line
          x1="76"
          y1="9"
          x2="120"
          y2="9"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="3 4"
        />
        <path
          d="M55 4 L65 14 M65 4 L55 14"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="square"
        />
      </svg>
    );
  }

  const positions = subnodes.length === 1 ? [60] : [38, 82];

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 18"
      className={`h-[18px] w-full ${
        state === "ready"
          ? "text-[var(--workshop)]"
          : state === "partial"
            ? "text-[var(--ink)]"
            : "text-[var(--hairline-strong)]"
      }`}
    >
      <line
        x1="0"
        y1="9"
        x2="120"
        y2="9"
        stroke="currentColor"
        strokeWidth={state === "ready" ? "3.5" : "2"}
        strokeDasharray={state === "ready" ? undefined : "4 4"}
      />
      {subnodes.map((n, idx) => {
        const cx = positions[idx];
        if (n === "done") {
          return (
            <g key={idx}>
              <rect x={cx - 7} y="2" width="14" height="14" fill="currentColor" />
              <path
                d={`M${cx - 3.5} 9.5 L${cx - 1} 12 L${cx + 4} 6.5`}
                fill="none"
                stroke="#f5f4eb"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </g>
          );
        }
        return (
          <circle
            key={idx}
            cx={cx}
            cy="9"
            r="5.5"
            fill="var(--paper)"
            stroke="currentColor"
            strokeWidth="2"
          />
        );
      })}
    </svg>
  );
}

/**
 * « Tableau de relève » — Talon & Coupon Appointment Plate + 3-Segment Proof Rail.
 * Grayscale-legible in 5 seconds:
 * - Left Talon (settled): SOLID INK reversed slab (« sam. 5 déc. · 15 h 30 – 17 h 30 · MAINTENU »)
 * - Perforated cut line between Talon and Coupon
 * - Right Coupon (dominant, open paper with print crop marks): « mar. 1er déc. · 13 h 30 – 15 h 30 »
 *   with the 3-segment proof rail anchored directly beneath its numerals.
 */
export function ProofRail({ state, locale }: ProofRailProps) {
  const segments = getSegments(state, locale);
  const satAnchored = state.saturdayStatus === "preserved";
  const tueStatus = state.tuesdayOfferStatus;
  const isIncident = tueStatus === "incident_dispatch_required";

  const tueWord =
    locale === "en"
      ? tueStatus === "confirmed"
        ? "CONFIRMED · SANDBOX"
        : tueStatus === "offered"
          ? "PROPOSAL READY"
          : isIncident
            ? "INCIDENT · DISPATCH REQUIRED"
            : tueStatus === "invalidated"
              ? "WITHDRAWN · ROUTE BROKEN"
              : "TO VERIFY"
      : tueStatus === "confirmed"
        ? "CONFIRMÉ · SIMULATION"
        : tueStatus === "offered"
          ? "PROPOSITION PRÊTE"
          : isIncident
            ? "INCIDENT · PLANIFICATION REQUISE"
            : tueStatus === "invalidated"
              ? "RETIRÉ · RELÈVE COUPÉE"
              : "À VÉRIFIER";

  return (
    <section
      aria-label={locale === "en" ? "Appointment relay plate" : "Plaque de relève"}
      className="border-b-2 border-[var(--ink)] bg-[var(--paper)] py-3 sm:py-6"
    >
      <div className="grid grid-cols-1 items-stretch md:grid-cols-[minmax(250px,0.82fr)_20px_minmax(0,1.45fr)]">
        {/* TALON (LEFT / TOP): SOLID REVERSED INK SLAB — COMPACT ON 390px */}
        <div
          className={`flex flex-col justify-between p-3.5 sm:p-6 ${
            satAnchored
              ? "bg-[var(--ink)] text-[var(--paper)]"
              : "border border-dashed border-[var(--hairline-strong)] bg-[var(--inset)] text-[var(--ink-subtle)]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-widest uppercase sm:text-xs">
              {satAnchored
                ? locale === "en"
                  ? "■ BOOKED · KEPT"
                  : "■ EN VIGUEUR · MAINTENU"
                : locale === "en"
                  ? "○ REPLACED (SANDBOX)"
                  : "○ REMPLACÉ (SIMULATION)"}
            </span>
            <span className="font-[family-name:var(--font-mono)] text-xs opacity-70">
              0094
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 md:mt-5 md:block">
            <p
              className={`font-display text-3xl font-bold leading-none tracking-tight tabular-nums sm:text-5xl ${
                satAnchored ? "text-[var(--paper)]" : "text-[var(--ink-subtle)] line-through"
              }`}
            >
              {locale === "en" ? "Sat 5 Dec" : "sam. 5 déc."}
            </p>
            <p
              className={`whitespace-nowrap font-display text-lg font-semibold tracking-tight tabular-nums sm:mt-1.5 sm:text-2xl ${
                satAnchored ? "text-[var(--masthead-muted)]" : "text-[var(--ink-subtle)]"
              }`}
            >
              15 h 30 – 17 h 30
            </p>
          </div>

          <p
            className={`mt-3 hidden border-t pt-2 text-xs leading-snug md:block ${
              satAnchored
                ? "border-white/20 text-[var(--masthead-muted)]"
                : "border-[var(--hairline)] text-[var(--ink-subtle)]"
            }`}
          >
            {satAnchored
              ? locale === "en"
                ? "Remains anchored until Tuesday is confirmed."
                : "Reste ancré tant que mardi n’est pas confirmé."
              : locale === "en"
                ? "Replaced in this sandbox only; historical record unchanged."
                : "Remplacé en simulation uniquement ; planning réel inchangé."}
          </p>
        </div>

        {/* PERFORATED COUNTERFOIL LINE */}
        <div
          aria-hidden="true"
          className="flex items-center justify-center py-1.5 md:py-0"
        >
          <div className="h-px w-full border-t-2 border-dotted border-[var(--hairline-strong)] md:h-full md:w-px md:border-l-2 md:border-t-0" />
        </div>

        {/* COUPON (RIGHT / MAIN): OPEN PAPER WITH PRINT CROP MARKS + 3-SEGMENT RAIL */}
        <div
          className={`relative flex flex-col justify-between p-4 sm:p-6 ${
            tueStatus === "confirmed"
              ? "bg-[var(--workshop-wash)]"
              : isIncident
                ? "bg-[var(--caution-bg)]"
                : "bg-[var(--sheet)]"
          }`}
        >
          {/* Four crisp architectural print crop marks (grayscale-legible "open coupon") */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-[var(--ink)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-[var(--ink)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-[var(--ink)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-[var(--ink)]"
          />

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`text-xs font-bold tracking-widest uppercase ${
                  tueStatus === "offered" || tueStatus === "confirmed"
                    ? "text-[var(--workshop)]"
                    : tueStatus === "invalidated"
                      ? "text-[var(--refusal-ink)]"
                      : isIncident
                        ? "text-[var(--caution-ink)]"
                        : "text-[var(--ink-muted)]"
                }`}
              >
                {tueWord}
              </span>
              <span className="text-xs text-[var(--ink-subtle)]">
                Émilie Breton · Nanterre
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p
                className={`font-display text-5xl font-bold leading-none tracking-tight tabular-nums sm:text-[58px] ${
                  tueStatus === "invalidated"
                    ? "text-[var(--ink-subtle)] line-through"
                    : "text-[var(--ink)]"
                }`}
              >
                {locale === "en" ? "Tue 1 Dec" : "mar. 1er déc."}
              </p>
              <p className="whitespace-nowrap font-display text-2xl font-semibold tracking-tight text-[var(--ink-muted)] tabular-nums sm:text-3xl">
                13 h 30 – 15 h 30
              </p>
            </div>
          </div>

          {/* 3-SEGMENT PROOF RAIL ANCHORED TO THE COUPON */}
          <div className="mt-5 border-t border-[var(--hairline)] pt-4">
            <div className="grid grid-cols-[minmax(0,0.82fr)_minmax(0,0.82fr)_minmax(0,1.36fr)] gap-2 sm:grid-cols-3 sm:gap-4">
              {segments.map((seg) => (
                <div key={seg.numeral} className="min-w-0">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-[family-name:var(--font-mono)] text-xs font-bold text-[var(--ink)]">
                      {seg.numeral}
                    </span>
                    <span className="truncate text-xs font-semibold text-[var(--ink)]">
                      {seg.label}
                    </span>
                  </div>
                  <div className="my-1.5">
                    <SegmentBar state={seg.state} subnodes={seg.subnodes} />
                  </div>
                  <p
                    className={`truncate text-xs font-medium ${
                      seg.state === "ready"
                        ? "text-[var(--workshop)]"
                        : seg.state === "broken"
                          ? "text-[var(--refusal-ink)]"
                          : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {seg.sublabel}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
