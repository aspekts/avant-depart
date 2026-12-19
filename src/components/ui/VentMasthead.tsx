import React from "react";

interface VentMastheadProps {
  title: string;
  subtitle?: string;
  navSlot?: React.ReactNode;
}

/**
 * Industrial masthead with ONE static two-tone dithered refrigeration vent strip.
 * Motif is strictly confined to the top decorative band, never under controls.
 */
export function VentMasthead({ title, subtitle, navSlot }: VentMastheadProps) {
  return (
    <header className="border-b border-[var(--hairline-strong)] bg-[var(--sheet)]">
      {/* Static two-tone dithered vent motif (paper #f5f4eb + evergreen #185444) */}
      <div
        aria-hidden="true"
        className="h-4 w-full overflow-hidden border-b border-[var(--hairline)] bg-[var(--paper)] text-[var(--workshop)]"
      >
        <svg
          className="h-full w-full"
          preserveAspectRatio="none"
          viewBox="0 0 640 16"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern
              id="brevane-dither-vent-v4"
              width="28"
              height="16"
              patternUnits="userSpaceOnUse"
            >
              <rect x="2" y="3" width="20" height="2" fill="currentColor" opacity="0.28" />
              <rect x="4" y="7" width="2" height="2" fill="currentColor" opacity="0.26" />
              <rect x="10" y="7" width="2" height="2" fill="currentColor" opacity="0.18" />
              <rect x="16" y="7" width="2" height="2" fill="currentColor" opacity="0.26" />
              <rect x="7" y="11" width="2" height="2" fill="currentColor" opacity="0.16" />
              <rect x="13" y="11" width="2" height="2" fill="currentColor" opacity="0.12" />
              <rect x="19" y="11" width="2" height="2" fill="currentColor" opacity="0.16" />
            </pattern>
          </defs>
          <rect width="640" height="16" fill="url(#brevane-dither-vent-v4)" />
        </svg>
      </div>

      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight text-[var(--workshop)]">
            {title}
          </p>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-[var(--ink-subtle)]">{subtitle}</p>
          ) : null}
        </div>
        {navSlot ? (
          <nav aria-label="Vues du dossier" className="flex flex-wrap items-center gap-1">
            {navSlot}
          </nav>
        ) : null}
      </div>
    </header>
  );
}
