"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

export type Locale = "fr" | "en";

type DemoPosition = { s: string; view: string; case?: string };
type NavigationState = {
  landingPlayed: RefObject<boolean>;
  language?: Locale;
  setLanguage: (language: Locale) => void;
  position?: DemoPosition;
  setPosition: (position: DemoPosition) => void;
};

const NavigationContext = createContext<NavigationState | null>(null);

// One tab, one place to resume, even when Back restores the original landing URL.
// A freshly opened shared link always takes its initial state from its own URL.
export function DemoNavigation({ children }: { children: ReactNode }) {
  const landingPlayed = useRef(false);
  const [language, setLanguage] = useState<Locale>();
  const [position, setPosition] = useState<DemoPosition>();
  return (
    <NavigationContext.Provider value={{ landingPlayed, language, setLanguage, position, setPosition }}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useDemoNavigation(initialLocale?: Locale) {
  const { language, setLanguage, position, setPosition } = useContext(NavigationContext)!;
  const locale = language ?? initialLocale ?? "fr";
  const search = useSearchParams();

  useEffect(() => {
    if (!language) {
      let preferred = initialLocale;
      try {
        const saved = window.localStorage.getItem("brevane_locale");
        if (!preferred && (saved === "fr" || saved === "en")) preferred = saved;
      } catch {
        // Language still works without persistent storage.
      }
      setLanguage(preferred ?? "fr");
      return;
    }
    document.documentElement.lang = language === "fr" ? "fr-FR" : "en";
    try {
      window.localStorage.setItem("brevane_locale", language);
    } catch {
      // The URL also carries the current language.
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get("lang") !== language) {
      url.searchParams.set("lang", language);
      window.history.replaceState(null, "", url);
    }
  }, [initialLocale, language, search, setLanguage]);

  const home = { pathname: "/", query: {
    lang: locale, resume: position?.s, view: position?.view, resumeCase: position?.case,
  } };
  return { locale, switchLanguage: setLanguage, position, setPosition, home, search };
}

export function ClaspHeader({ locale, onChange, home, children }: {
  locale: Locale;
  onChange: (locale: Locale) => void;
  home?: ReturnType<typeof useDemoNavigation>["home"];
  children?: ReactNode;
}) {
  return (
    <header className="app-bar">
      <div className="frame">
        <div className="brand-context">
          <Wordmark locale={locale} home={home} />
          {home && <span className="workspace-name">Brévane · {locale === "en" ? "Demo" : "Démo"}</span>}
        </div>
        {children}
        <LanguagePicker locale={locale} onChange={onChange} />
        {home && (
          <div className="demo-persona">
            <span aria-hidden="true" className="person-mark">D</span>
            {locale === "en" ? "Demo dispatcher" : "Planificateur démo"}
          </div>
        )}
      </div>
    </header>
  );
}

function LanguagePicker({ locale, onChange }: {
  locale: Locale;
  onChange: (locale: Locale) => void;
}) {
  return (
    <div className="languages" role="group" aria-label="Langue / Language">
      {(["fr", "en"] as const).map(lang => (
        <button key={lang} type="button" lang={lang} aria-pressed={locale === lang}
          onClick={() => onChange(lang)}>{lang.toUpperCase()}</button>
      ))}
    </div>
  );
}

function Wordmark({ locale, home }: { locale: Locale; home?: ReturnType<typeof useDemoNavigation>["home"] }) {
  const mark = <Image src="/clasp/clasp-small.svg" width={120} height={52} alt="Clasp" unoptimized priority />;
  if (!home) return <div className="wordmark">{mark}</div>;
  return (
    <Link className="wordmark" href={home}
      aria-label={locale === "en" ? "Clasp home" : "Accueil Clasp"} prefetch={false}>
      {mark}
    </Link>
  );
}

export function closeClasp(mark: HTMLSpanElement | null) {
  if (!mark || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
  const image = mark.querySelector("img");
  if (image && !image.complete) {
    image.addEventListener("load", () => closeClasp(mark), { once: true });
    return;
  }
  mark.dataset.close = "";
}

// The first image is the complete mark and remains the static fallback.
export function ClaspLock({ confirmationRef }: { confirmationRef?: RefObject<HTMLSpanElement | null> }) {
  const { landingPlayed } = useContext(NavigationContext)!;
  return (
    <span ref={confirmationRef} aria-hidden="true"
      className={confirmationRef ? "clasp-lock clasp-confirmed" : "clasp-lock clasp-hero"}
      onAnimationEnd={event => { delete event.currentTarget.dataset.close; }}>
      <Image src="/clasp/clasp-hero.png" alt="" unoptimized loading="eager" priority={!confirmationRef}
        width={2048} height={2048} onLoad={event => {
          if (!confirmationRef && !landingPlayed.current) {
            landingPlayed.current = true;
            closeClasp(event.currentTarget.parentElement);
          }
        }} />
    </span>
  );
}
