import { findContradictions } from "./lyon-contradictions";
import type { LyonCase, LyonReview } from "./lyon-reader";

/**
 * Session-only preview of one new technician update for a Lyon case.
 * Parsed in the browser: never sent to the server or a model, never stored, never verified.
 * It can only add reasons for manual review; it cannot upgrade a claim or touch the schedule.
 */

export const FIELD_UPDATE_MIN_CHARS = 8;
export const FIELD_UPDATE_MAX_CHARS = 400;

const SKU_PATTERN = /\b[A-Z]{4,5}-[A-Z]{3}-\d{3}\b/g;
const EQUIPMENT_PATTERN = /\bEQ-\d{6}\b/g;
const PLANIF_PATTERN = /\bPLAN-\d{4}-\d{4}\b/g;

export interface FieldUpdate {
  id: string;
  planifId: string;
  text: string;
  receivedAt: string;
  source: "saisie_operateur";
  skus: string[];
  equipmentIds: string[];
  contradictions: string[];
  conflict: boolean;
  conflictReasonsFr: string[];
  conflictReasonsEn: string[];
  verified: false;
  authorizesScheduleWrite: false;
}

export type FieldUpdateResult =
  | { accepted: true; update: FieldUpdate }
  | { accepted: false; reasonFr: string; reasonEn: string };

function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** NFC, control characters removed, whitespace collapsed. */
export function normalizeUpdateText(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unique(values: Iterable<string>): string[] {
  return [...new Set(values)];
}

function reject(reasonFr: string, reasonEn: string): FieldUpdateResult {
  return { accepted: false, reasonFr, reasonEn };
}

export function parseFieldUpdate(
  raw: unknown,
  c: LyonCase,
  existing: readonly FieldUpdate[],
  now: Date = new Date(),
): FieldUpdateResult {
  if (typeof raw !== "string") {
    return reject("Mise à jour refusée : texte attendu.", "Update refused: text expected.");
  }
  if (raw.length > FIELD_UPDATE_MAX_CHARS * 2) {
    return reject(
      `Mise à jour refusée : ${FIELD_UPDATE_MAX_CHARS} caractères maximum.`,
      `Update refused: ${FIELD_UPDATE_MAX_CHARS} characters maximum.`,
    );
  }
  const text = normalizeUpdateText(raw);
  if (text.length < FIELD_UPDATE_MIN_CHARS) {
    return reject("Mise à jour refusée : texte trop court.", "Update refused: text too short.");
  }
  if (text.length > FIELD_UPDATE_MAX_CHARS) {
    return reject(
      `Mise à jour refusée : ${FIELD_UPDATE_MAX_CHARS} caractères maximum.`,
      `Update refused: ${FIELD_UPDATE_MAX_CHARS} characters maximum.`,
    );
  }

  const upper = text.toUpperCase();
  const otherCases = unique(upper.match(PLANIF_PATTERN) ?? []).filter((id) => id !== c.planifId);
  if (otherCases.length > 0) {
    return reject(
      `Mise à jour refusée : elle cite un autre dossier (${otherCases.join(", ")}).`,
      `Update refused: it names another case (${otherCases.join(", ")}).`,
    );
  }

  const allowed = new Set(c.allowedEquipment.map((e) => e.equipmentId));
  const equipmentIds = unique(upper.match(EQUIPMENT_PATTERN) ?? []);
  const unknownEquipment = equipmentIds.filter((id) => !allowed.has(id));
  if (unknownEquipment.length > 0) {
    return reject(
      `Mise à jour refusée : équipement inconnu sur ce site (${unknownEquipment.join(", ")}).`,
      `Update refused: equipment not on this site (${unknownEquipment.join(", ")}).`,
    );
  }

  const key = fold(text);
  if (existing.some((u) => u.planifId === c.planifId && fold(u.text) === key)) {
    return reject("Mise à jour refusée : doublon d'une saisie déjà ajoutée.", "Update refused: duplicate of an update already added.");
  }

  const skus = unique(upper.match(SKU_PATTERN) ?? []);
  const contradictions = findContradictions(text);
  const fr: string[] = [];
  const en: string[] = [];
  if (contradictions.length > 0) {
    fr.push(`La mise à jour contredit le bon source (${contradictions.join(", ")}).`);
    en.push(`The update contradicts the source slip (${contradictions.join(", ")}).`);
  }
  const otherSkus = skus.filter((s) => s !== c.expectedPartSku.toUpperCase());
  if (otherSkus.length > 0) {
    fr.push(`Autre pièce citée (${otherSkus.join(", ")}).`);
    en.push(`Another part named (${otherSkus.join(", ")}).`);
  }
  const otherMachines = equipmentIds.filter((id) => id !== c.targetEquipmentId.toUpperCase());
  if (otherMachines.length > 0) {
    fr.push(`Autre machine du site citée (${otherMachines.join(", ")}).`);
    en.push(`Another machine on the site named (${otherMachines.join(", ")}).`);
  }

  return {
    accepted: true,
    update: {
      id: `${c.planifId}-${now.getTime()}-${existing.length}`,
      planifId: c.planifId,
      text,
      receivedAt: now.toISOString(),
      source: "saisie_operateur",
      skus,
      equipmentIds,
      contradictions,
      conflict: fr.length > 0,
      conflictReasonsFr: fr,
      conflictReasonsEn: en,
      verified: false,
      authorizesScheduleWrite: false,
    },
  };
}

/** Updates can only push a case to manual review; they never upgrade it. */
export function reviewWithFieldUpdates(review: LyonReview, updates: readonly FieldUpdate[]): LyonReview {
  const conflicts = updates.filter((u) => u.conflict);
  if (conflicts.length === 0) return review;
  const reasonsFr = review.lane === "manual_review" ? [...review.reasonsFr] : [];
  const reasonsEn = review.lane === "manual_review" ? [...review.reasonsEn] : [];
  reasonsFr.push(`${conflicts.length} mise(s) à jour terrain non vérifiée(s) en conflit avec le bon source.`);
  reasonsEn.push(`${conflicts.length} unverified field update(s) conflict with the source slip.`);
  return { lane: "manual_review", reasonsFr, reasonsEn, authorizesScheduleWrite: false };
}
