import React from "react";

interface VentMastheadProps {
  title: string;
  subtitle: string;
  rightSlot?: React.ReactNode;
}

/**
 * Single static dithered refrigeration vent motif strictly confined to the masthead.
 * Never placed under interactive controls. Uses currentColor from workshop green token.
 */
export function VentMasthead({ title, subtitle, rightSlot }: VentMastheadProps) {
  return (
    <header className="border-b border-[var(--hairline)] bg-[var(--sheet)]">
      <div
        aria-hidden="true"
        className="h-5 w-full overflow-hidden border-b border-[var(--hairline)] bg-[var(--paper)] text-[var(--workshop)]"
      >
        <svg
          className="h-full w-full"
          preserveAspectRatio="none"
          viewBox="0 0 640 20"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern
              id="brevane-dither-vent"
              width="32"
              height="20"
              patternUnits="userSpaceOnUse"
            >
              <rect x="2" y="4" width="24" height="3" fill="currentColor" opacity="0.22" />
              <rect x="4" y="9" width="2" height="2" fill="currentColor" opacity="0.32" />
              <rect x="10" y="9" width="2" height="2" fill="currentColor" opacity="0.22" />
              <rect x="16" y="9" width="2" height="2" fill="currentColor" opacity="0.32" />
              <rect x="22" y="9" width="2" height="2" fill="currentColor" opacity="0.22" />
              <rect x="7" y="13" width="2" height="2" fill="currentColor" opacity="0.18" />
              <rect x="13" y="13" width="2" height="2" fill="currentColor" opacity="0.14" />
              <rect x="19" y="13" width="2" height="2" fill="currentColor" opacity="0.18" />
              <rect x="25" y="13" width="2" height="2" fill="currentColor" opacity="0.14" />
            </pattern>
          </defs>
          <rect width="640" height="20" fill="url(#brevane-dither-vent)" />
        </svg>
      </div>

      <div className="mx-auto flex max-w-5xl flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--workshop)]">
            Brévane Continuité
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">
            {title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
            {subtitle}
          </p>
        </div>
        {rightSlot ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{rightSlot}</div>
        ) : null}
      </div>
    </header>
  );
}
