import lyonEvidence from "@/data/lyon-evidence.json";

export type LyonEvidenceDataset = typeof lyonEvidence;
export type LyonVerdict = "yes" | "no" | "unknown";

export interface RawModelProposal {
  verdict: LyonVerdict;
  matched_equipment_id: string | null;
  exact_quote: string | null;
  part_sku_found: string | null;
  reason_fr: string;
}

export interface ValidatedLyonAssessment {
  mode: "anthropic_verified" | "manual_evidence_only";
  modelUsed: string | null;
  verdict: LyonVerdict | null;
  matchedEquipmentId: string | null;
  exactQuote: string | null;
  partSkuFound: string | null;
  reasonFr: string;
  serverGuardNotes: string[];
  authorizesScheduleWrite: false;
}

export interface LyonShortlistCheck {
  passed: boolean;
  sameCustomer: boolean;
  laterReturnResolved: boolean;
  expectedSkuInText: boolean;
  missingPartsLog: boolean;
}

export const LYON_ANTHROPIC_MODEL = "claude-haiku-4-5-20251001";

export function isAnthropicConfigured(env: Record<string, string | undefined> = process.env): boolean {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) return false;
  if (key === "[SENSITIVE]" || key.startsWith("your_") || key.length < 20) return false;
  return true;
}

/**
 * Deterministic programmatic shortlist before any model call.
 * Checks same customer, later resolved RETOUR date, and expected SKU in text.
 */
export function evaluateLyonShortlist(
  c: LyonEvidenceDataset["case"] = lyonEvidence.case,
): LyonShortlistCheck {
  const sameCustomer = Boolean(c.clientRef);
  const laterReturnResolved =
    c.candidateReturnSlip.type.toUpperCase() === "RETOUR" &&
    c.candidateReturnSlip.etat.toUpperCase() === "TERMINEE" &&
    c.candidateReturnSlip.resultat.toLowerCase() === "resolu" &&
    c.candidateReturnSlip.dateInterv !== c.originSlip.dateInterv;
  const expectedSkuInText = c.candidateReturnSlip.observations
    .toUpperCase()
    .includes(c.expectedPartSku.toUpperCase());
  const missingPartsLog = !c.piecesLogPresent;

  return {
    passed: sameCustomer && laterReturnResolved && expectedSkuInText,
    sameCustomer,
    laterReturnResolved,
    expectedSkuInText,
    missingPartsLog,
  };
}

/**
 * Server-side enforcement over any model proposal:
 * - Enforces allowed equipment IDs from parc_equipements.
 * - Enforces exact verbatim quote present in source Matériel/Observations.
 * - Enforces expected SKU match and target equipment match.
 * - Never authorizes booking cancellation or slot release.
 */
export function validateModelAssessment(
  proposal: RawModelProposal,
  context: {
    targetEquipmentId: string;
    expectedPartSku: string;
    allowedEquipmentIds: readonly string[];
    sourceMateriel: string;
    sourceObservations: string;
    modelUsed: string;
  },
): ValidatedLyonAssessment {
  const notes: string[] = [];
  const allowedSet = new Set(context.allowedEquipmentIds);
  const combinedSource = `${context.sourceMateriel}\n${context.sourceObservations}`;

  let verdict: LyonVerdict =
    proposal.verdict === "yes" || proposal.verdict === "no" || proposal.verdict === "unknown"
      ? proposal.verdict
      : "unknown";
  let matchedEquipmentId = proposal.matched_equipment_id?.trim() || null;
  let exactQuote = proposal.exact_quote?.trim() || null;
  let partSkuFound = proposal.part_sku_found?.trim() || null;

  // 1. Enforce allowed equipment IDs
  if (matchedEquipmentId && !allowedSet.has(matchedEquipmentId)) {
    notes.push(`ID équipement hors liste autorisée rejeté (${matchedEquipmentId}).`);
    matchedEquipmentId = null;
    if (verdict === "yes") verdict = "unknown";
  }

  // 2. Enforce verbatim quote in source text
  if (exactQuote && !combinedSource.includes(exactQuote)) {
    notes.push("Citation non littérale rejetée par le serveur.");
    exactQuote = null;
    if (verdict === "yes") verdict = "unknown";
  }

  // 3. Enforce target equipment match
  if (matchedEquipmentId && matchedEquipmentId !== context.targetEquipmentId) {
    notes.push(
      `Équipement différent du dossier cible (${matchedEquipmentId} ≠ ${context.targetEquipmentId}).`,
    );
    verdict = "no";
  }

  // 4. Enforce expected SKU presence for a "yes" verdict
  const skuMatchesExpected =
    Boolean(partSkuFound) &&
    partSkuFound!.toUpperCase() === context.expectedPartSku.toUpperCase() &&
    combinedSource.toUpperCase().includes(context.expectedPartSku.toUpperCase());

  if (verdict === "yes") {
    if (!matchedEquipmentId || matchedEquipmentId !== context.targetEquipmentId) {
      notes.push("Équipement cible non confirmé : rétrogradé en « incertain ».");
      verdict = "unknown";
    } else if (!exactQuote) {
      notes.push("Aucune citation littérale vérifiée : rétrogradé en « incertain ».");
      verdict = "unknown";
    } else if (!skuMatchesExpected) {
      notes.push(
        `Pièce attendue (${context.expectedPartSku}) non confirmée dans l'extrait : rétrogradé en « incertain ».`,
      );
      partSkuFound = null;
      verdict = "unknown";
    }
  }

  const reasonFr =
    proposal.reason_fr?.trim() ||
    (verdict === "yes"
      ? "Correspondance équipement et pièce relevée dans l'extrait source — à confirmer par la planification Vénissieux."
      : verdict === "no"
        ? "L'extrait source ne correspond pas à l'équipement ou à la pièce du dossier."
        : "Preuve insuffisante ou ambiguë dans l'extrait source — vérification manuelle requise.");

  return {
    mode: "anthropic_verified",
    modelUsed: context.modelUsed,
    verdict,
    matchedEquipmentId,
    exactQuote,
    partSkuFound: skuMatchesExpected ? context.expectedPartSku : partSkuFound,
    reasonFr: notes.length > 0 ? `${reasonFr} (${notes.join(" ")})` : reasonFr,
    serverGuardNotes: notes,
    authorizesScheduleWrite: false,
  };
}

function extractJsonObject(text: string): RawModelProposal | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as Partial<RawModelProposal>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      verdict:
        parsed.verdict === "yes" || parsed.verdict === "no" || parsed.verdict === "unknown"
          ? parsed.verdict
          : "unknown",
      matched_equipment_id:
        typeof parsed.matched_equipment_id === "string" ? parsed.matched_equipment_id : null,
      exact_quote: typeof parsed.exact_quote === "string" ? parsed.exact_quote : null,
      part_sku_found: typeof parsed.part_sku_found === "string" ? parsed.part_sku_found : null,
      reason_fr: typeof parsed.reason_fr === "string" ? parsed.reason_fr : "",
    };
  } catch {
    return null;
  }
}

/**
 * Calls Anthropic Messages API (server-side only) with bounded synthetic excerpts,
 * strict timeout, and deterministic server-side validation.
 * Falls back honestly to `manual_evidence_only` when ANTHROPIC_API_KEY is unavailable.
 */
export async function assessLyonEvidenceWithAnthropic(options?: {
  sourceMateriel?: string;
  sourceObservations?: string;
}): Promise<ValidatedLyonAssessment> {
  const c = lyonEvidence.case;
  const sourceMateriel = options?.sourceMateriel ?? c.candidateReturnSlip.materiel;
  const sourceObservations = options?.sourceObservations ?? c.candidateReturnSlip.observations;

  if (!isAnthropicConfigured()) {
    return {
      mode: "manual_evidence_only",
      modelUsed: null,
      verdict: null,
      matchedEquipmentId: null,
      exactQuote: null,
      partSkuFound: null,
      reasonFr:
        "Clé Anthropic non active sur cet environnement : lecture manuelle des preuves sources uniquement (aucun modèle appelé).",
      serverGuardNotes: [],
      authorizesScheduleWrite: false,
    };
  }

  const allowedList = c.allowedEquipment
    .map((e) => `- ${e.equipmentId}: ${e.label}`)
    .join("\n");

  const systemPrompt =
    "Tu es un lecteur de preuves techniques en lecture seule pour Brévane Vénissieux. " +
    "Tu compares un bon d'intervention retour (Matériel + Observations) à un dossier cible. " +
    "Réponds UNIQUEMENT par un objet JSON strict avec les clés : " +
    'verdict ("yes"|"no"|"unknown"), matched_equipment_id (un ID de la liste autorisée ou null), ' +
    "exact_quote (une sous-chaîne LITTÉRALE exacte de Matériel ou Observations, ou null), " +
    "part_sku_found (le SKU exact trouvé ou null), reason_fr (une phrase courte en français). " +
    "Ne devine jamais un équipement absent. En cas de doute, réponds unknown.";

  const userPrompt = [
    `Dossier cible : ${c.planifId}`,
    `Équipement cible : ${c.targetEquipmentId} (${c.targetEquipmentLabel})`,
    `Pièce attendue : ${c.expectedPartSku}`,
    `Équipements autorisés sur ce site :\n${allowedList}`,
    `Extrait du bon retour (${c.candidateReturnSlip.bonId}, ${c.candidateReturnSlip.dateInterv}) :`,
    `Matériel : ${sourceMateriel}`,
    `Observations : ${sourceObservations}`,
  ].join("\n");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY!.trim(),
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: LYON_ANTHROPIC_MODEL,
        max_tokens: 256,
        temperature: 0,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        mode: "manual_evidence_only",
        modelUsed: null,
        verdict: null,
        matchedEquipmentId: null,
        exactQuote: null,
        partSkuFound: null,
        reasonFr: `Service Anthropic indisponible (HTTP ${res.status}) : preuves sources affichées pour revue manuelle.`,
        serverGuardNotes: [],
        authorizesScheduleWrite: false,
      };
    }

    const body = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = body.content?.find((b) => b.type === "text")?.text ?? "";
    const proposal = extractJsonObject(text);
    if (!proposal) {
      return {
        mode: "manual_evidence_only",
        modelUsed: null,
        verdict: null,
        matchedEquipmentId: null,
        exactQuote: null,
        partSkuFound: null,
        reasonFr:
          "Réponse modèle non structurée : ignorée au profit de la revue manuelle des preuves sources.",
        serverGuardNotes: [],
        authorizesScheduleWrite: false,
      };
    }

    return validateModelAssessment(proposal, {
      targetEquipmentId: c.targetEquipmentId,
      expectedPartSku: c.expectedPartSku,
      allowedEquipmentIds: c.allowedEquipment.map((e) => e.equipmentId),
      sourceMateriel,
      sourceObservations,
      modelUsed: LYON_ANTHROPIC_MODEL,
    });
  } catch {
    return {
      mode: "manual_evidence_only",
      modelUsed: null,
      verdict: null,
      matchedEquipmentId: null,
      exactQuote: null,
      partSkuFound: null,
      reasonFr:
        "Délai ou erreur réseau lors de l'appel Anthropic : preuves sources affichées pour revue manuelle.",
      serverGuardNotes: [],
      authorizesScheduleWrite: false,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
