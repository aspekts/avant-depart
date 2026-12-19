import React from "react";

interface VentMastheadProps {
  title: string;
  subtitle: string;
  storageLabel: string;
  rightSlot?: React.ReactNode;
}

/**
 * Single static dithered refrigeration vent motif strictly confined to the masthead.
 * Never placed under interactive controls.
 */
export function VentMasthead({
  title,
  subtitle,
  storageLabel,
  rightSlot,
}: VentMastheadProps) {
  return (
    <header className="border-b border-[var(--hairline)] bg-[var(--sheet)]">
      {/* Static 1-bit dithered louver vent strip — decorative only, aria-hidden */}
      <div
        aria-hidden="true"
        className="h-5 w-full overflow-hidden border-b border-[var(--hairline)] bg-[var(--paper)]"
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
              {/* Louver bar */}
              <rect x="2" y="4" width="24" height="3" fill="#1F4D3A" opacity="0.22" />
              {/* Static 1-bit stipple dither dots below louver */}
              <rect x="4" y="9" width="2" height="2" fill="#1F4D3A" opacity="0.32" />
              <rect x="10" y="9" width="2" height="2" fill="#1F4D3A" opacity="0.22" />
              <rect x="16" y="9" width="2" height="2" fill="#1F4D3A" opacity="0.32" />
              <rect x="22" y="9" width="2" height="2" fill="#1F4D3A" opacity="0.22" />
              <rect x="7" y="13" width="2" height="2" fill="#1F4D3A" opacity="0.18" />
              <rect x="13" y="13" width="2" height="2" fill="#1F4D3A" opacity="0.14" />
              <rect x="19" y="13" width="2" height="2" fill="#1F4D3A" opacity="0.18" />
              <rect x="25" y="13" width="2" height="2" fill="#1F4D3A" opacity="0.14" />
            </pattern>
          </defs>
          <rect width="640" height="20" fill="url(#brevane-dither-vent)" />
        </svg>
      </div>

      <div className="mx-auto flex max-w-5xl flex-wrap items-start justify-between gap-4 px-4 py-5 sm:px-6">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--workshop)]">
            Brévane Continuité
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-[28px]">
            {title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
            {subtitle}
          </p>
          <p className="mt-2 text-xs text-[var(--ink-subtle)]">
            Bac à sable uniquement · Aucun client contacté · {storageLabel}
          </p>
        </div>
        {rightSlot ? <div className="flex shrink-0 flex-wrap items-center gap-2">{rightSlot}</div> : null}
      </div>
    </header>
  );
}
