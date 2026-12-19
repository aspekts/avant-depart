import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";
import evidenceData from "@/data/evidence.json";
import { evaluateDecision } from "./decision-engine";
import type {
  ActorRole,
  CaseState,
  CaseStatus,
  CaseWithEvidence,
  DecisionAction,
  DecisionEvent,
  EvidenceBundle,
  EvidenceRecord,
} from "./types";

const bundle = evidenceData as EvidenceBundle;
const evidenceById = new Map<string, EvidenceRecord>(
  bundle.cases.map((c) => [c.caseId, c]),
);

export type StorageMode = "neon_postgres" | "memory_sandbox";

interface MemorySession {
  cases: Map<string, CaseState>;
  events: DecisionEvent[];
}

const memorySessions = new Map<string, MemorySession>();

export function getEvidenceBundle(): EvidenceBundle {
  return bundle;
}

export function getStorageMode(): StorageMode {
  return process.env.DATABASE_URL ? "neon_postgres" : "memory_sandbox";
}

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  return neon(url);
}

function buildInitialCaseState(sessionId: string, rec: EvidenceRecord): CaseState {
  return {
    sessionId,
    caseId: rec.caseId,
    status: rec.defaultStatus,
    version: 1,
    hasStrictProof: rec.hasStrictProof,
    lastActor: "systeme",
    lastNote: rec.hasStrictProof
      ? "Candidat revue stricte détecté avant départ (attente confirmation)."
      : "Aucune preuve stricte : déplacement maintenu par défaut.",
    updatedAt: new Date().toISOString(),
  };
}

async function ensureSessionSeededMemory(sessionId: string): Promise<MemorySession> {
  let sess = memorySessions.get(sessionId);
  if (!sess) {
    const cases = new Map<string, CaseState>();
    const events: DecisionEvent[] = [];
    for (const rec of bundle.cases) {
      const state = buildInitialCaseState(sessionId, rec);
      cases.set(rec.caseId, state);
      events.push({
        eventId: crypto.randomUUID(),
        sessionId,
        caseId: rec.caseId,
        actor: "systeme",
        action: "seed",
        fromStatus: state.status,
        toStatus: state.status,
        expectedVersion: 0,
        newVersion: 1,
        note: state.lastNote,
        createdAt: state.updatedAt,
      });
    }
    sess = { cases, events };
    memorySessions.set(sessionId, sess);
  }
  return sess;
}

async function ensureSessionSeededNeon(sessionId: string) {
  const sql = getSql();
  if (!sql) return;

  const existing = (await sql`
    SELECT case_id FROM demo_cases WHERE session_id = ${sessionId} LIMIT 1
  `) as Array<{ case_id: string }>;

  if (existing.length > 0) return;

  for (const rec of bundle.cases) {
    const initial = buildInitialCaseState(sessionId, rec);
    await sql`
      INSERT INTO demo_cases (
        session_id, case_id, status, version, has_strict_proof, last_actor, last_note
      )
      VALUES (
        ${sessionId},
        ${rec.caseId},
        ${initial.status},
        1,
        ${rec.hasStrictProof},
        'systeme',
        ${initial.lastNote}
      )
      ON CONFLICT (session_id, case_id) DO NOTHING
    `;
  }
}

export async function listSessionData(sessionId: string): Promise<{
  storageMode: StorageMode;
  bundle: EvidenceBundle;
  cases: CaseWithEvidence[];
  events: DecisionEvent[];
}> {
  const sql = getSql();
  if (!sql) {
    const sess = await ensureSessionSeededMemory(sessionId);
    const cases: CaseWithEvidence[] = bundle.cases.map((ev) => ({
      evidence: ev,
      state: sess.cases.get(ev.caseId) ?? buildInitialCaseState(sessionId, ev),
    }));
    return {
      storageMode: "memory_sandbox",
      bundle,
      cases,
      events: [...sess.events].reverse().slice(0, 40),
    };
  }

  await ensureSessionSeededNeon(sessionId);

  const rows = (await sql`
    SELECT session_id, case_id, status, version, has_strict_proof, last_actor, last_note, updated_at
    FROM demo_cases
    WHERE session_id = ${sessionId}
  `) as Array<{
    session_id: string;
    case_id: string;
    status: CaseStatus;
    version: number;
    has_strict_proof: boolean;
    last_actor: ActorRole;
    last_note: string;
    updated_at: string;
  }>;

  const stateById = new Map<string, CaseState>(
    rows.map((r) => [
      r.case_id,
      {
        sessionId: r.session_id,
        caseId: r.case_id,
        status: r.status,
        version: Number(r.version),
        hasStrictProof: Boolean(r.has_strict_proof),
        lastActor: r.last_actor,
        lastNote: r.last_note,
        updatedAt: new Date(r.updated_at).toISOString(),
      },
    ]),
  );

  const eventRows = (await sql`
    SELECT event_id, session_id, case_id, actor, action, from_status, to_status,
           expected_version, new_version, note, created_at
    FROM decision_events
    WHERE session_id = ${sessionId}
    ORDER BY created_at DESC
    LIMIT 40
  `) as Array<{
    event_id: string;
    session_id: string;
    case_id: string;
    actor: ActorRole;
    action: DecisionAction | "seed";
    from_status: CaseStatus;
    to_status: CaseStatus;
    expected_version: number;
    new_version: number;
    note: string;
    created_at: string;
  }>;

  const cases: CaseWithEvidence[] = bundle.cases.map((ev) => ({
    evidence: ev,
    state: stateById.get(ev.caseId) ?? buildInitialCaseState(sessionId, ev),
  }));

  const events: DecisionEvent[] = eventRows.map((e) => ({
    eventId: e.event_id,
    sessionId: e.session_id,
    caseId: e.case_id,
    actor: e.actor,
    action: e.action,
    fromStatus: e.from_status,
    toStatus: e.to_status,
    expectedVersion: Number(e.expected_version),
    newVersion: Number(e.new_version),
    note: e.note,
    createdAt: new Date(e.created_at).toISOString(),
  }));

  return {
    storageMode: "neon_postgres",
    bundle,
    cases,
    events,
  };
}

export async function resetSession(sessionId: string): Promise<void> {
  const sql = getSql();
  if (!sql) {
    memorySessions.delete(sessionId);
    await ensureSessionSeededMemory(sessionId);
    return;
  }
  await sql`
    DELETE FROM demo_cases
    WHERE session_id = ${sessionId}
      AND case_id <> 'CONTINUITE-0094'
  `;
  await ensureSessionSeededNeon(sessionId);
}

export interface ApplyDecisionParams {
  sessionId: string;
  caseId: string;
  actor: ActorRole;
  action: DecisionAction;
  expectedVersion: number;
  note?: string;
}

export interface ApplyDecisionOutcome {
  ok: boolean;
  httpStatus: number;
  code: string;
  reasonFr: string;
  state?: CaseState;
  event?: DecisionEvent;
}

export async function applyDecision(
  params: ApplyDecisionParams,
): Promise<ApplyDecisionOutcome> {
  const { sessionId, caseId, actor, action, expectedVersion } = params;
  const note = (params.note ?? "").trim().slice(0, 280);
  const evidence = evidenceById.get(caseId);

  if (!evidence) {
    return {
      ok: false,
      httpStatus: 404,
      code: "CASE_NOT_FOUND",
      reasonFr: "Dossier introuvable dans le jeu de démonstration.",
    };
  }

  const sql = getSql();
  if (!sql) {
    const sess = await ensureSessionSeededMemory(sessionId);
    const current = sess.cases.get(caseId);
    if (!current) {
      return {
        ok: false,
        httpStatus: 404,
        code: "CASE_NOT_FOUND",
        reasonFr: "Dossier introuvable dans cette session.",
      };
    }
    if (current.version !== expectedVersion) {
      return {
        ok: false,
        httpStatus: 409,
        code: "VERSION_CONFLICT",
        reasonFr: `Conflit de version (attendue v${expectedVersion}, actuelle v${current.version}). Rechargez avant de valider.`,
        state: current,
      };
    }

    const decision = evaluateDecision({
      currentStatus: current.status,
      hasStrictProof: current.hasStrictProof,
      actor,
      action,
    });

    if (!decision.allowed) {
      return {
        ok: false,
        httpStatus: 422,
        code: decision.code,
        reasonFr: decision.reasonFr,
        state: current,
      };
    }

    const now = new Date().toISOString();
    const updated: CaseState = {
      ...current,
      status: decision.nextStatus,
      version: current.version + 1,
      lastActor: actor,
      lastNote: note || decision.reasonFr,
      updatedAt: now,
    };
    const event: DecisionEvent = {
      eventId: crypto.randomUUID(),
      sessionId,
      caseId,
      actor,
      action,
      fromStatus: current.status,
      toStatus: updated.status,
      expectedVersion,
      newVersion: updated.version,
      note: updated.lastNote,
      createdAt: now,
    };

    sess.cases.set(caseId, updated);
    sess.events.push(event);

    return {
      ok: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: decision.reasonFr,
      state: updated,
      event,
    };
  }

  // Neon Postgres path: read current state, validate deterministically, then execute ONE atomic CTE
  await ensureSessionSeededNeon(sessionId);

  const curRows = (await sql`
    SELECT session_id, case_id, status, version, has_strict_proof, last_actor, last_note, updated_at
    FROM demo_cases
    WHERE session_id = ${sessionId} AND case_id = ${caseId}
    LIMIT 1
  `) as Array<{
    session_id: string;
    case_id: string;
    status: CaseStatus;
    version: number;
    has_strict_proof: boolean;
    last_actor: ActorRole;
    last_note: string;
    updated_at: string;
  }>;

  if (curRows.length === 0) {
    return {
      ok: false,
      httpStatus: 404,
      code: "CASE_NOT_FOUND",
      reasonFr: "Dossier introuvable dans cette session.",
    };
  }

  const cur = curRows[0];
  const currentState: CaseState = {
    sessionId: cur.session_id,
    caseId: cur.case_id,
    status: cur.status,
    version: Number(cur.version),
    hasStrictProof: Boolean(cur.has_strict_proof),
    lastActor: cur.last_actor,
    lastNote: cur.last_note,
    updatedAt: new Date(cur.updated_at).toISOString(),
  };

  if (currentState.version !== expectedVersion) {
    return {
      ok: false,
      httpStatus: 409,
      code: "VERSION_CONFLICT",
      reasonFr: `Conflit de version (attendue v${expectedVersion}, actuelle v${currentState.version}). Rechargez avant de valider.`,
      state: currentState,
    };
  }

  const decision = evaluateDecision({
    currentStatus: currentState.status,
    hasStrictProof: currentState.hasStrictProof,
    actor,
    action,
  });

  if (!decision.allowed) {
    return {
      ok: false,
      httpStatus: 422,
      code: decision.code,
      reasonFr: decision.reasonFr,
      state: currentState,
    };
  }

  const eventId = crypto.randomUUID();
  const finalNote = note || decision.reasonFr;

  // Single atomic CTE: version-checked UPDATE + event INSERT in one HTTP SQL round-trip
  const updatedRows = (await sql`
    WITH prev AS (
      SELECT status, version
      FROM demo_cases
      WHERE session_id = ${sessionId}
        AND case_id = ${caseId}
        AND version = ${expectedVersion}
    ),
    upd AS (
      UPDATE demo_cases
      SET status = ${decision.nextStatus},
          version = version + 1,
          last_actor = ${actor},
          last_note = ${finalNote},
          updated_at = NOW()
      WHERE session_id = ${sessionId}
        AND case_id = ${caseId}
        AND version = ${expectedVersion}
      RETURNING session_id, case_id, status, version, has_strict_proof, last_actor, last_note, updated_at
    ),
    ins AS (
      INSERT INTO decision_events (
        event_id, session_id, case_id, actor, action,
        from_status, to_status, expected_version, new_version, note
      )
      SELECT
        ${eventId},
        upd.session_id,
        upd.case_id,
        ${actor},
        ${action},
        prev.status,
        upd.status,
        prev.version,
        upd.version,
        ${finalNote}
      FROM upd, prev
      RETURNING event_id, created_at
    )
    SELECT upd.*, ins.event_id, ins.created_at AS event_created_at
    FROM upd, ins
  `) as Array<{
    session_id: string;
    case_id: string;
    status: CaseStatus;
    version: number;
    has_strict_proof: boolean;
    last_actor: ActorRole;
    last_note: string;
    updated_at: string;
    event_id: string;
    event_created_at: string;
  }>;

  if (updatedRows.length === 0) {
    return {
      ok: false,
      httpStatus: 409,
      code: "VERSION_CONFLICT",
      reasonFr:
        "Modification concurrente détectée : la version du dossier a changé. Rechargez avant de réessayer.",
    };
  }

  const row = updatedRows[0];
  const updatedState: CaseState = {
    sessionId: row.session_id,
    caseId: row.case_id,
    status: row.status,
    version: Number(row.version),
    hasStrictProof: Boolean(row.has_strict_proof),
    lastActor: row.last_actor,
    lastNote: row.last_note,
    updatedAt: new Date(row.updated_at).toISOString(),
  };

  const event: DecisionEvent = {
    eventId: row.event_id,
    sessionId,
    caseId,
    actor,
    action,
    fromStatus: currentState.status,
    toStatus: updatedState.status,
    expectedVersion,
    newVersion: updatedState.version,
    note: finalNote,
    createdAt: new Date(row.event_created_at).toISOString(),
  };

  return {
    ok: true,
    httpStatus: 200,
    code: "OK",
    reasonFr: decision.reasonFr,
    state: updatedState,
    event,
  };
}
