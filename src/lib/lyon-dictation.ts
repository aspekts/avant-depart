/**
 * Optional French dictation for the Lyon field-update box.
 * Only on-device recognition is used (standard SpeechRecognition with processLocally and an
 * installed French pack). The prefixed webkitSpeechRecognition is never used: it may send audio
 * to a vendor service. Anything else falls back to the phone keyboard's own dictation.
 * No audio is recorded, uploaded or kept; the transcript only fills the editable textbox.
 */

export const DICTATION_LANG = "fr-FR";


export type DictationSupport =
  | "on_device"
  | "unsupported"
  | "pack_unavailable";

export type DictationFailure = DictationSupport | "permission_denied" | "no_speech" | "error";

type AvailabilityFn = (options: { langs: string[]; processLocally: boolean }) => Promise<string>;

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionCtor = (new () => SpeechRecognitionLike) & { available?: AvailabilityFn };

/**
 * Invalidation guard for one dictation attempt. Any case change, unmount or new attempt makes
 * older tokens stale, so a slow availability check or a late result can never start the
 * microphone afterwards or write into another case.
 */
export function createDictationSession() {
  let current = 0;
  return {
    begin(): number {
      current += 1;
      return current;
    },
    invalidate(): void {
      current += 1;
    },
    isCurrent(token: number): boolean {
      return token === current;
    },
  };
}

/** Returns the on-device recognizer constructor only when French runs locally. */
export async function detectOnDeviceDictation(
  win: { SpeechRecognition?: unknown } | undefined,
): Promise<{ support: DictationSupport; ctor: SpeechRecognitionCtor | null }> {
  const ctor = win?.SpeechRecognition as SpeechRecognitionCtor | undefined;
  if (typeof ctor !== "function" || typeof ctor.available !== "function") {
    return { support: "unsupported", ctor: null };
  }
  try {
    const status = await ctor.available({ langs: [DICTATION_LANG], processLocally: true });
    if (status === "available") return { support: "on_device", ctor };
    return { support: "pack_unavailable", ctor: null };
  } catch {
    return { support: "unsupported", ctor: null };
  }
}

export function failureFromError(error: string): DictationFailure {
  if (error === "not-allowed" || error === "service-not-allowed") return "permission_denied";
  if (error === "language-not-supported") return "pack_unavailable";
  if (error === "no-speech") return "no_speech";
  return "error";
}

/** Appends a transcript to the editable draft without exceeding the box limit. */
export function mergeTranscript(draft: string, transcript: string, max: number): string {
  const t = transcript.replace(/\s+/g, " ").trim();
  if (!t) return draft;
  const joined = draft.trim() ? `${draft.trimEnd()} ${t}` : t;
  return joined.slice(0, max);
}

export function dictationMessage(reason: DictationFailure, isEn: boolean): string {
  const keyboard = isEn
    ? "You can use your phone keyboard's dictation instead: tap the microphone on the keyboard (iPhone or Gboard on Android), set to French. Depending on the phone, that dictation may go through the maker's servers."
    : "Vous pouvez utiliser la dictée du clavier du téléphone : touchez le micro du clavier (iPhone ou Gboard sur Android), en français. Selon le téléphone, cette dictée peut passer par les serveurs du fabricant.";
  const lead: Record<DictationFailure, [string, string]> = {
    on_device: ["", ""],
    unsupported: [
      "Dictée sur l'appareil non disponible dans ce navigateur.",
      "On-device dictation is not available in this browser.",
    ],
    pack_unavailable: [
      "Le pack de reconnaissance française n'est pas installé sur cet appareil.",
      "The French recognition pack is not installed on this device.",
    ],
    permission_denied: [
      "Accès au micro refusé. Autorisez-le dans les réglages du navigateur, ou :",
      "Microphone access denied. Allow it in the browser settings, or:",
    ],
    no_speech: ["Aucune parole détectée.", "No speech detected."],
    error: ["La dictée s'est arrêtée.", "Dictation stopped."],
  };
  const [fr, en] = lead[reason];
  return `${isEn ? en : fr} ${keyboard}`.trim();
}
