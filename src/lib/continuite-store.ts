import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";
import continuiteEvidence from "@/data/continuite-evidence.json";
import {
  applyContinuiteAction,
  createInitialContinuiteState,
  evaluateEligibility,
  type ContinuiteAction,
  type ContinuiteState,
  type OfferEligibility,
} from "./continuite-engine";
import type { StorageMode } from "./store";

const CONTINUITE_CASE_ID = "CONTINUITE-0094";

export interface ContinuiteEventRecord {
  eventId: string;
  action: string;
  actor: string;
  version: number;
  noteFr: string;
  createdAt: string;
}

interface MemoryContinuiteSession {
  state: ContinuiteState;
  events: ContinuiteEventRecord[];
}

const memoryContinuite = new Map<string, MemoryContinuiteSession>();

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  return neon(url);
}

function mapStatusForDb(
  status: ContinuiteState["tuesdayOfferStatus"],
): "keep" | "review_and_keep" | "release_proposed" | "released" {
  if (status === "confirmed" || status === "incident_dispatch_required") return "released";
  if (status === "offered") return "release_proposed";
  if (status === "invalidated") return "keep";
  return "review_and_keep";
}

function serializeState(state: ContinuiteState): string {
  return JSON.stringify({
    source0045Status: state.source0045Status,
    partStatus: state.partStatus,
    arrivalFeasible: state.arrivalFeasible,
    accessConfirmed: state.accessConfirmed,
    tuesdayOfferStatus: state.tuesdayOfferStatus,
    saturdayStatus: state.saturdayStatus,
    lastActor: state.lastActor,
    lastNoteFr: state.lastNoteFr,
  });
}

export function deserializeState(
  sessionId: string,
  version: number,
  updatedAt: string,
  rawNote: string,
): ContinuiteState {
  try {
    const parsed = JSON.parse(rawNote) as Partial<ContinuiteState>;
    const base = createInitialContinuiteState(sessionId);
    const state: ContinuiteState = {
      ...base,
      version,
      updatedAt,
      source0045Status: parsed.source0045Status ?? base.source0045Status,
      partStatus: parsed.partStatus ?? base.partStatus,
      accessConfirmed: parsed.accessConfirmed === true,
      arrivalFeasible:
        typeof parsed.arrivalFeasible === "boolean"
          ? parsed.arrivalFeasible
          : base.arrivalFeasible,
      tuesdayOfferStatus: parsed.tuesdayOfferStatus ?? base.tuesdayOfferStatus,
      saturdayStatus: parsed.saturdayStatus ?? base.saturdayStatus,
      lastActor: parsed.lastActor ?? base.lastActor,
      lastNoteFr: parsed.lastNoteFr ?? base.lastNoteFr,
    };
    // Pre-v3 releases carry no evidence of technician confirmation or access.
    if (typeof parsed.accessConfirmed !== "boolean") {
      if (state.source0045Status === "released") state.source0045Status = "review_and_keep";
      if (state.tuesdayOfferStatus === "confirmed" || state.tuesdayOfferStatus === "incident_dispatch_required") {
        state.tuesdayOfferStatus = "incident_dispatch_required";
        state.saturdayStatus = "replaced_by_confirmed_tuesday";
        state.lastNoteFr = "Incident · dispatch requis. Le rendez-vous de mardi reste réservé.";
      } else {
        if (state.tuesdayOfferStatus === "offered") state.tuesdayOfferStatus = "invalidated";
        state.lastNoteFr = "Contrôles à renouveler avant de proposer mardi. Le rendez-vous de samedi est maintenu.";
      }
    }
    return state;
  } catch {
    return {
      ...createInitialContinuiteState(sessionId),
      version,
      updatedAt,
    };
  }
}

export async function getContinuiteSession(sessionId: string): Promise<{
  storageMode: StorageMode;
  evidence: typeof continuiteEvidence;
  state: ContinuiteState;
  eligibility: OfferEligibility;
  events: ContinuiteEventRecord[];
}> {
  const sql = getSql();
  if (!sql) {
    let sess = memoryContinuite.get(sessionId);
    if (!sess) {
      const initial = createInitialContinuiteState(sessionId);
      sess = {
        state: initial,
        events: [
          {
            eventId: crypto.randomUUID(),
            action: "init",
            actor: "systeme",
            version: 1,
            noteFr: initial.lastNoteFr,
            createdAt: initial.updatedAt,
          },
        ],
      };
      memoryContinuite.set(sessionId, sess);
    }
    return {
      storageMode: "memory_sandbox",
      evidence: continuiteEvidence,
      state: sess.state,
      eligibility: evaluateEligibility(sess.state),
      events: [...sess.events].reverse().slice(0, 25),
    };
  }

  const initial = createInitialContinuiteState(sessionId);
  await sql`
    INSERT INTO demo_cases (
      session_id, case_id, status, version, has_strict_proof, last_actor, last_note
    )
    VALUES (
      ${sessionId},
      ${CONTINUITE_CASE_ID},
      'review_and_keep',
      1,
      true,
      'systeme',
      ${serializeState(initial)}
    )
    ON CONFLICT (session_id, case_id) DO NOTHING
  `;

  const rows = (await sql`
    SELECT version, last_note, updated_at
    FROM demo_cases
    WHERE session_id = ${sessionId} AND case_id = ${CONTINUITE_CASE_ID}
    LIMIT 1
  `) as Array<{ version: number; last_note: string; updated_at: string }>;

  const row = rows[0];
  const state = row
    ? deserializeState(
        sessionId,
        Number(row.version),
        new Date(row.updated_at).toISOString(),
        row.last_note,
      )
    : initial;

  const evRows = (await sql`
    SELECT event_id, action, actor, new_version, note, created_at
    FROM decision_events
    WHERE session_id = ${sessionId} AND case_id = ${CONTINUITE_CASE_ID}
    ORDER BY created_at DESC
    LIMIT 25
  `) as Array<{
    event_id: string;
    action: string;
    actor: string;
    new_version: number;
    note: string;
    created_at: string;
  }>;

  return {
    storageMode: "neon_postgres",
    evidence: continuiteEvidence,
    state,
    eligibility: evaluateEligibility(state),
    events: evRows.map((e) => ({
      eventId: e.event_id,
      action: e.action,
      actor: e.actor,
      version: Number(e.new_version),
      noteFr: e.note,
      createdAt: new Date(e.created_at).toISOString(),
    })),
  };
}

function resetTransition(current: ContinuiteState) {
  const nextState = createInitialContinuiteState(current.sessionId);
  nextState.version = current.version + 1;
  return {
    allowed: true as const,
    nextState,
    reasonFr: nextState.lastNoteFr,
    eligibility: evaluateEligibility(nextState),
  };
}

interface MutationParams {
  sessionId: string;
  action: ContinuiteAction;
  expectedVersion: number;
  note?: string;
  sourcePlanifId?: string;
}

export function resetContinuiteSession(sessionId: string, expectedVersion?: number) {
  return commitContinuiteSession({ sessionId, action: "reset", expectedVersion });
}

export function mutateContinuiteSession(params: MutationParams) {
  return commitContinuiteSession(params);
}

async function commitContinuiteSession(params: MutationParams | {
  sessionId: string;
  action: "reset";
  expectedVersion?: number;
}): Promise<{
  ok: boolean;
  httpStatus: number;
  code: string;
  reasonFr: string;
  state?: ContinuiteState;
  eligibility?: OfferEligibility;
}> {
  const { sessionId, action } = params;
  const loaded = await getContinuiteSession(sessionId);
  const current = loaded.state;
  const expectedVersion = params.expectedVersion ?? current.version;

  if (current.version !== expectedVersion) {
    return {
      ok: false,
      httpStatus: 409,
      code: "VERSION_CONFLICT",
      reasonFr: `Conflit de version (attendue v${expectedVersion}, actuelle v${current.version}). L'état a changé entre-temps.`,
      state: current,
      eligibility: loaded.eligibility,
    };
  }

  const transition = action === "reset"
    ? resetTransition(current)
    : applyContinuiteAction(current, action, params.note, params.sourcePlanifId);
  if (!transition.allowed) {
    return {
      ok: false,
      httpStatus: transition.httpStatus,
      code: transition.code,
      reasonFr: transition.reasonFr,
      state: current,
      eligibility: transition.eligibility,
    };
  }

  const sql = getSql();
  if (!sql) {
    const sess = memoryContinuite.get(sessionId);
    // Another request may have committed while getContinuiteSession was awaited.
    if (!sess || sess.state !== current) {
      return {
        ok: false,
        httpStatus: 409,
        code: "VERSION_CONFLICT",
        reasonFr: "Le dossier a changé. Rechargez avant de confirmer.",
        state: sess?.state,
        eligibility: sess && evaluateEligibility(sess.state),
      };
    }
    sess.state = transition.nextState;
    sess.events.push({
      eventId: crypto.randomUUID(),
      action,
      actor: transition.nextState.lastActor,
      version: transition.nextState.version,
      noteFr: transition.reasonFr,
      createdAt: transition.nextState.updatedAt,
    });
    return {
      ok: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: transition.reasonFr,
      state: transition.nextState,
      eligibility: transition.eligibility,
    };
  }

  // Map actor/action cleanly to existing decision_events CHECK constraints
  const dbActor =
    transition.nextState.lastActor === "technicien"
      ? "technicien"
      : transition.nextState.lastActor === "systeme"
        ? "systeme"
        : "dispatch";
  const dbAction = action === "reset" ? "seed" :
    action === "recurrence_0045" || action === "remove_part_from_van"
      ? "signal_recurrence"
      : action === "accept_tuesday_offer"
        ? "dispatcher_approve_release"
        : action === "release_0045" || action === "confirm_part_in_van" ||
          action === "confirm_0045_resolved" || action === "confirm_access" || action === "set_arrival_feasible"
          ? "propose_release"
          : "signal_uncertainty";

  const dbStatus = mapStatusForDb(transition.nextState.tuesdayOfferStatus);
  const serialized = serializeState(transition.nextState);
  const eventId = crypto.randomUUID();
  const auditNote = `[${action}] ${transition.reasonFr}`;

  const updated = (await sql`
    WITH prev AS (
      SELECT status, version
      FROM demo_cases
      WHERE session_id = ${sessionId}
        AND case_id = ${CONTINUITE_CASE_ID}
        AND version = ${expectedVersion}
    ),
    upd AS (
      UPDATE demo_cases
      SET status = ${dbStatus},
          version = version + 1,
          last_actor = ${dbActor},
          last_note = ${serialized},
          updated_at = NOW()
      WHERE session_id = ${sessionId}
        AND case_id = ${CONTINUITE_CASE_ID}
        AND version = ${expectedVersion}
      RETURNING version, last_note, updated_at
    ),
    ins AS (
      INSERT INTO decision_events (
        event_id, session_id, case_id, actor, action,
        from_status, to_status, expected_version, new_version, note
      )
      SELECT
        ${eventId},
        ${sessionId},
        ${CONTINUITE_CASE_ID},
        ${dbActor},
        ${dbAction},
        prev.status,
        ${dbStatus},
        prev.version,
        upd.version,
        ${auditNote}
      FROM upd, prev
      RETURNING event_id
    )
    SELECT upd.version, upd.last_note, upd.updated_at
    FROM upd, ins
  `) as Array<{ version: number; last_note: string; updated_at: string }>;

  if (updated.length === 0) {
    return {
      ok: false,
      httpStatus: 409,
      code: "VERSION_CONFLICT",
      reasonFr:
        "Modification concurrente détectée : la version du dossier a changé. Rechargez avant de confirmer.",
    };
  }

  const persisted = deserializeState(
    sessionId,
    Number(updated[0].version),
    new Date(updated[0].updated_at).toISOString(),
    updated[0].last_note,
  );

  return {
    ok: true,
    httpStatus: 200,
    code: "OK",
    reasonFr: transition.reasonFr,
    state: persisted,
    eligibility: evaluateEligibility(persisted),
  };
}
