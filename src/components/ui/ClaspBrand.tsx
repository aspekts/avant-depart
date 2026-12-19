"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

export type Locale = "fr" | "en";

export function useLocale(initialLocale?: Locale) {
  const [locale, setLocale] = useState<Locale>(initialLocale ?? "fr");

  useEffect(() => {
    if (initialLocale) return;
    try {
      const saved = window.localStorage.getItem("brevane_locale");
      if (saved === "fr" || saved === "en") setLocale(saved);
    } catch {
      // Browsers can block persistent storage.
    }
  }, [initialLocale]);

  useEffect(() => {
    document.documentElement.lang = locale === "fr" ? "fr-FR" : "en";
    try {
      window.localStorage.setItem("brevane_locale", locale);
    } catch {
      // The URL also carries the current language.
    }
  }, [locale]);

  function switchLanguage(lang: Locale) {
    setLocale(lang);
    const url = new URL(window.location.href);
    url.searchParams.set("lang", lang);
    window.history.replaceState(window.history.state, "", url);
  }

  return { locale, switchLanguage };
}

export function LanguagePicker({ locale, onChange, demo = false }: {
  locale: Locale;
  onChange: (locale: Locale) => void;
  demo?: boolean;
}) {
  return (
    <div className="languages" role="group" aria-label="Langue / Language">
      {demo && <span>{locale === "en" ? "Demo" : "Essai"}</span>}
      {(["fr", "en"] as const).map(lang => (
        <button key={lang} type="button" lang={lang} aria-pressed={locale === lang}
          onClick={() => onChange(lang)}>{lang.toUpperCase()}</button>
      ))}
    </div>
  );
}

export function Wordmark({ locale, sessionId }: { locale: Locale; sessionId?: string }) {
  const mark = <Image src="/clasp/clasp-small.svg" width={120} height={52} alt="Clasp" unoptimized priority />;
  if (sessionId === undefined) return <div className="wordmark">{mark}</div>;
  return (
    <Link className="wordmark" href={{ pathname: "/", query: { lang: locale, resume: sessionId } }}
      aria-label={locale === "en" ? "Clasp home" : "Accueil Clasp"} prefetch={false}>
      {mark}
    </Link>
  );
}
