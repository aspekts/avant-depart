import type { IntentSuggestion } from "./types";

const RECURRENCE_PATTERNS = [
  /r[eé]cidiv/i,
  /revenu/i,
  /retomb[eé]/i,
  /encore en panne/i,
  /toujours en panne/i,
  /fuit/i,
  /ne refroidit/i,
  /pas r[eé]solu/i,
  /alarme/i,
  /reprendre/i,
];

const RESOLVED_PATTERNS = [
  /d[eé]j[aà]\s*(pos[eé]|chang[eé]|remplac[eé]|r[eé]solu|fait|r[eé]par[eé])/i,
  /fonctionne\s*(bien|normalement|ok)/i,
  /tout\s*va\s*bien/i,
  /client\s*confirme/i,
  /lib[eé]r/i,
  /plus\s*besoin/i,
];

/**
 * Deterministic French intent helper (works 100% offline, never authorizes writes).
 */
export function classifyFrenchIntentDeterministic(
  text: string,
  hasStrictProof: boolean,
): IntentSuggestion {
  const clean = text.trim();
  if (!clean) {
    return {
      suggestedAction: "signal_uncertainty",
      labelFr: "Doute / à vérifier (maintien)",
      rationaleFr: "Message vide : maintien par défaut jusqu'à vérification.",
      confidence: "faible",
      source: "rules",
      authorizesWrite: false,
    };
  }

  if (RECURRENCE_PATTERNS.some((re) => re.test(clean))) {
    return {
      suggestedAction: "signal_recurrence",
      labelFr: "Récidive détectée → Maintenir",
      rationaleFr:
        "Le texte signale une panne toujours présente ou revenue : le déplacement doit être maintenu.",
      confidence: "haute",
      source: "rules",
      authorizesWrite: false,
    };
  }

  if (RESOLVED_PATTERNS.some((re) => re.test(clean))) {
    if (!hasStrictProof) {
      return {
        suggestedAction: "signal_uncertainty",
        labelFr: "Vérifier et maintenir (preuve stricte absente)",
        rationaleFr:
          "Le texte évoque une résolution mais aucune preuve stricte (même pièce posée) n'existe : maintien par sécurité.",
        confidence: "moyenne",
        source: "rules",
        authorizesWrite: false,
      };
    }
    return {
      suggestedAction: "propose_release",
      labelFr: "Résolu avec preuve → Proposer libération au dispatch",
      rationaleFr:
        "Confirmation cohérente avec la preuve stricte : proposition au dispatch (jamais de libération automatique).",
      confidence: "haute",
      source: "rules",
      authorizesWrite: false,
    };
  }

  return {
    suggestedAction: "signal_uncertainty",
    labelFr: "Incertitude → Vérifier et maintenir",
    rationaleFr:
      "Intention ambiguë : aucune action automatique, maintien par défaut.",
    confidence: "moyenne",
    source: "rules",
    authorizesWrite: false,
  };
}

/**
 * Optional read-only gpt-5.4-mini structured French intent suggestion.
 * Never writes to DB and never authorizes slot release; falls back cleanly to rules.
 */
export async function suggestFrenchIntent(
  text: string,
  hasStrictProof: boolean,
): Promise<IntentSuggestion> {
  const fallback = classifyFrenchIntentDeterministic(text, hasStrictProof);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !text.trim()) {
    return fallback;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-5.4-mini",
        input: [
          {
            role: "system",
            content:
              "Tu classes un court message terrain français pour un technicien frigoriste. Réponds UNIQUEMENT en JSON strict: {\"suggestedAction\":\"signal_recurrence\"|\"signal_uncertainty\"|\"propose_release\",\"rationaleFr\":\"phrase courte\"}. Si le moindre doute existe, choisis signal_uncertainty. Ne propose jamais une action d'écriture directe.",
          },
          {
            role: "user",
            content: `Preuve stricte disponible=${hasStrictProof}. Message: ${text.slice(0, 400)}`,
          },
        ],
        text: { format: { type: "json_object" } },
      }),
    });
    clearTimeout(timer);

    if (!res.ok) return fallback;
    const data = (await res.json()) as { output_text?: string };
    if (!data.output_text) return fallback;
    const parsed = JSON.parse(data.output_text) as {
      suggestedAction?: string;
      rationaleFr?: string;
    };

    if (
      parsed.suggestedAction !== "signal_recurrence" &&
      parsed.suggestedAction !== "signal_uncertainty" &&
      parsed.suggestedAction !== "propose_release"
    ) {
      return fallback;
    }

    const safeAction =
      parsed.suggestedAction === "propose_release" && !hasStrictProof
        ? "signal_uncertainty"
        : parsed.suggestedAction;

    const labelMap: Record<IntentSuggestion["suggestedAction"], string> = {
      signal_recurrence: "Récidive détectée → Maintenir",
      signal_uncertainty: "Incertitude → Vérifier et maintenir",
      propose_release: "Résolu avec preuve → Proposer libération au dispatch",
    };

    return {
      suggestedAction: safeAction,
      labelFr: labelMap[safeAction],
      rationaleFr:
        typeof parsed.rationaleFr === "string" && parsed.rationaleFr.trim()
          ? parsed.rationaleFr.trim()
          : fallback.rationaleFr,
      confidence: "moyenne",
      source: "gpt-5.4-mini",
      authorizesWrite: false,
    };
  } catch {
    return fallback;
  }
}
