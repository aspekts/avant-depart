/**
 * Metrics adapter for Screen D « Promesses à rattraper ».
 *
 * Reads Pedro's `public/metrics.json` (served at `/metrics.json`) and validates
 * it field by field. This module never invents numbers: if the file is missing
 * or any field is malformed, it returns `{ status: "missing" | "invalid", reasonFr }`
 * and the UI must show that honestly instead of a count.
 */

/** Same file is served by Next from `public/metrics.json`. */
export const METRICS_URL = "/metrics.json";

/** Hero case opened from Screen D (Sushi Kumo Nanterre). */
export const SUSHI_KUMO_PLAN_ID = "PLAN-2026-0094";

/**
 * The 9 Paris candidate cases documented in `docs/metrics.md` (6 P1 incl. Sushi Kumo,
 * 2 P2, 1 P3): still need a visit and each has a distinct same-branch van stock lead.
 * Still require physical part confirmation, slot release, travel and access checks.
 */
export const DELIVERABLE_PROMISE_IDS = new Set<string>([
  "PLAN-2026-0094",
  "PLAN-2026-0002",
  "PLAN-2026-0018",
  "PLAN-2026-0047",
  "PLAN-2026-0065",
  "PLAN-2026-0067",
  "PLAN-2026-0037",
  "PLAN-2026-0077",
  "PLAN-2026-0050",
]);

export function isDeliverablePromise(c: Pick<PromesseCase, "plan_id">): boolean {
  return DELIVERABLE_PROMISE_IDS.has(c.plan_id);
}

/**
 * Basis of `premium_p1_4h_rate`.
 * - `"calendar"`: wall-clock hours (nights and weekends count). This is the
 *   default and the ONLY assumption when the file says nothing.
 * - `"working_hours"`: only valid when Pedro's file sets
 *   `premium_p1_4h_rate_basis: "working_hours"` explicitly.
 */
export type RateBasis = "calendar" | "working_hours";

export interface PromesseCase {
  plan_id: string;
  agence: string;
  /** Priority label as exported, e.g. "P1", "P2". */
  priorite: string;
  client: string;
  /** Contract tier as exported, e.g. "Premium", "Standard". */
  tier: string;
  /** Expected part for the visit; null when the export has none. */
  part: string | null;
  /**
   * Technician whose van *may* carry the part. This is a lead to check
   * (« piste pièce à vérifier »), never a confirmed stock or a bookable visit.
   */
  van_tech: string | null;
  /** Why the case needs manual review (« motif de revue manuelle »). */
  status_reason: string;
}

export interface MetricsPayload {
  generated_at: string;
  /**
   * Share (0–1) of Premium P1 cases resolved within 4 hours.
   * Calendar clock unless `premium_p1_4h_rate_basis === "working_hours"`.
   * null when the export could not compute it (e.g. no Premium P1 cases).
   */
  premium_p1_4h_rate: number | null;
  premium_p1_4h_rate_basis: RateBasis;
  premium_p1_count: number;
  waiting_parts_total: number;
  /**
   * Cases waiting for a part that another technician's van might hold.
   * These are « pistes pièces à vérifier », NOT deliverable visits: nobody has
   * confirmed the part is physically there or that the visit can be moved.
   */
  waiting_parts_in_other_van: number;
  /**
   * Subset of `waiting_parts_in_other_van` that still need a visit and have a
   * distinct same-branch van part lead (9 in the 1 Dec snapshot; still requires
   * physical confirmation, travel and access). Null when omitted by older exports.
   */
  deliverable_promises: number | null;
  /** All planned return visits across Paris and Lyon (95 in the 1 Dec snapshot). */
  planned_returns_total: number | null;
  ghost_returns_total: number;
  ghost_returns_strict: number;
  ghost_returns_free: number;
  cases: PromesseCase[];
}

export type MetricsLoadResult =
  | { status: "ok"; payload: MetricsPayload }
  | { status: "missing"; reasonFr: string }
  | { status: "invalid"; reasonFr: string };

const COUNT_FIELDS = [
  "premium_p1_count",
  "waiting_parts_total",
  "waiting_parts_in_other_van",
  "ghost_returns_total",
  "ghost_returns_strict",
  "ghost_returns_free",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function invalid(reasonFr: string): MetricsLoadResult {
  return { status: "invalid", reasonFr };
}

function parseCase(raw: unknown, index: number): PromesseCase | string {
  const where = `Dossier n° ${index + 1}`;
  if (!isRecord(raw)) return `${where} : entrée illisible.`;

  for (const key of ["plan_id", "agence", "priorite", "client", "tier", "status_reason"] as const) {
    if (!isNonEmptyString(raw[key])) return `${where} : champ « ${key} » absent ou vide.`;
  }
  for (const key of ["part", "van_tech"] as const) {
    const v = raw[key];
    if (v !== null && v !== undefined && typeof v !== "string") {
      return `${where} : champ « ${key} » au mauvais format.`;
    }
  }

  const optionalText = (v: unknown) => (isNonEmptyString(v) ? v.trim() : null);

  return {
    plan_id: (raw.plan_id as string).trim(),
    agence: (raw.agence as string).trim(),
    priorite: (raw.priorite as string).trim(),
    client: (raw.client as string).trim(),
    tier: (raw.tier as string).trim(),
    part: optionalText(raw.part),
    van_tech: optionalText(raw.van_tech),
    status_reason: (raw.status_reason as string).trim(),
  };
}

/**
 * Validates an unknown JSON value against the metrics schema.
 * Never fills a missing number with a default: any gap makes the whole
 * payload `invalid` with a French reason.
 */
export function parseMetricsPayload(raw: unknown): MetricsLoadResult {
  if (raw === null || raw === undefined) {
    return { status: "missing", reasonFr: "Le fichier metrics.json est vide." };
  }
  if (!isRecord(raw)) return invalid("Le fichier metrics.json n’est pas un objet JSON.");

  if (!isNonEmptyString(raw.generated_at) || Number.isNaN(Date.parse(raw.generated_at))) {
    return invalid("Date de génération « generated_at » absente ou illisible.");
  }

  for (const key of COUNT_FIELDS) {
    if (!isCount(raw[key])) {
      return invalid(`Compteur « ${key} » absent ou non entier : aucun chiffre affiché.`);
    }
  }

  const rate = raw.premium_p1_4h_rate;
  if (rate !== null && (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 1)) {
    return invalid("Taux « premium_p1_4h_rate » hors de l’intervalle 0–1 ou absent.");
  }

  const basisRaw = raw.premium_p1_4h_rate_basis;
  let basis: RateBasis = "calendar";
  if (basisRaw !== undefined) {
    if (basisRaw !== "calendar" && basisRaw !== "working_hours") {
      return invalid("Base du taux « premium_p1_4h_rate_basis » inconnue.");
    }
    basis = basisRaw;
  }

  if (!Array.isArray(raw.cases)) return invalid("Liste « cases » absente.");
  const cases: PromesseCase[] = [];
  for (let i = 0; i < raw.cases.length; i++) {
    const parsed = parseCase(raw.cases[i], i);
    if (typeof parsed === "string") return invalid(parsed);
    cases.push(parsed);
  }

  const optionalCount = (key: "deliverable_promises" | "planned_returns_total"): number | null | string => {
    const v = raw[key];
    if (v === undefined || v === null) return null;
    if (!isCount(v)) return `Compteur « ${key} » non entier : aucun chiffre affiché.`;
    return v;
  };

  const deliverablePromises = optionalCount("deliverable_promises");
  if (typeof deliverablePromises === "string") return invalid(deliverablePromises);
  const plannedReturnsTotal = optionalCount("planned_returns_total");
  if (typeof plannedReturnsTotal === "string") return invalid(plannedReturnsTotal);

  const counts = Object.fromEntries(COUNT_FIELDS.map((k) => [k, raw[k] as number])) as Record<
    (typeof COUNT_FIELDS)[number],
    number
  >;

  return {
    status: "ok",
    payload: {
      generated_at: raw.generated_at,
      premium_p1_4h_rate: rate as number | null,
      premium_p1_4h_rate_basis: basis,
      deliverable_promises: deliverablePromises,
      planned_returns_total: plannedReturnsTotal,
      ...counts,
      cases,
    },
  };
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

export function isPremium(c: Pick<PromesseCase, "tier">): boolean {
  return norm(c.tier) === "premium";
}

export function isP1(c: Pick<PromesseCase, "priorite">): boolean {
  return norm(c.priorite) === "p1";
}

/** Paris (Gennevilliers / IDF) and Lyon (Vénissieux) are the two agencies covered by Screen D. */
export function agenceRank(agence: string): number {
  const a = norm(agence);
  if (
    a.startsWith("paris") ||
    a.startsWith("gennevilliers") ||
    a === "idf" ||
    a.startsWith("ile-de-france") ||
    a.startsWith("ile de france")
  ) {
    return 0;
  }
  if (a.startsWith("lyon") || a.startsWith("venissieux") || a.startsWith("rhone")) {
    return 1;
  }
  return 2;
}

export function isParisOrLyon(c: Pick<PromesseCase, "agence">): boolean {
  return agenceRank(c.agence) < 2;
}

function promiseRank(c: PromesseCase): number {
  const premium = isPremium(c);
  const p1 = isP1(c);
  if (premium && p1) return 0;
  if (premium) return 1;
  if (p1) return 2;
  return 3;
}

function priorityNumber(p: string): number {
  const m = /^p\s*(\d+)$/.exec(norm(p));
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Deterministic queue order:
 * 1. Premium + P1, then Premium, then P1, then the rest;
 * 2. Paris before Lyon, other agencies last;
 * 3. Lower priority number first (P1 < P2 < …);
 * 4. plan_id as final tie-break (code-unit order, locale-independent).
 * Returns a new array; the input is not mutated.
 */
export function sortPromessesCases(cases: readonly PromesseCase[]): PromesseCase[] {
  return [...cases].sort(
    (a, b) =>
      Number(b.plan_id === SUSHI_KUMO_PLAN_ID) - Number(a.plan_id === SUSHI_KUMO_PLAN_ID) ||
      Number(isDeliverablePromise(b)) - Number(isDeliverablePromise(a)) ||
      promiseRank(a) - promiseRank(b) ||
      agenceRank(a.agence) - agenceRank(b.agence) ||
      priorityNumber(a.priorite) - priorityNumber(b.priorite) ||
      cmp(a.plan_id, b.plan_id),
  );
}

/**
 * Fetches and validates `/metrics.json`.
 * 404 → `missing`; bad JSON or schema → `invalid`; network failure → `missing`
 * with a network-specific reason. Never returns placeholder numbers.
 */
export async function loadMetrics(
  url: string = METRICS_URL,
  init?: RequestInit,
): Promise<MetricsLoadResult> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...init });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return {
      status: "missing",
      reasonFr: "Le réseau n’a pas répondu : impossible de lire metrics.json. Aucun chiffre n’est affiché.",
    };
  }

  if (response.status === 404) {
    return {
      status: "missing",
      reasonFr: "Le fichier public/metrics.json n’est pas disponible.",
    };
  }
  if (!response.ok) {
    return {
      status: "missing",
      reasonFr: `Le serveur a répondu ${response.status} en lisant metrics.json.`,
    };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return invalid("metrics.json n’est pas un JSON valide.");
  }
  return parseMetricsPayload(json);
}
