import assert from "node:assert/strict";
import test from "node:test";
import { generateSessionId, isValidSessionId } from "../src/lib/session";
import { applyDecision, listSessionData } from "../src/lib/store";

test("session IDs are unguessable and isolated", async () => {
  delete process.env.DATABASE_URL;
  const s1 = generateSessionId();
  const s2 = generateSessionId();
  assert.equal(isValidSessionId(s1), true);
  assert.notEqual(s1, s2);

  const d1 = await listSessionData(s1);
  assert.equal(d1.storageMode, "memory_sandbox");
  const hero = d1.cases.find((c) => c.evidence.caseId === "PLAN-2026-0064");
  assert.ok(hero, "PLAN-2026-0064 must be present");
  assert.equal(hero.state.version, 1);

  // Technician proposes release in s1
  const prop = await applyDecision({
    sessionId: s1,
    caseId: "PLAN-2026-0064",
    actor: "technicien",
    action: "propose_release",
    expectedVersion: 1,
    note: "Confirmé par client avant départ",
  });
  assert.equal(prop.ok, true);
  assert.equal(prop.state?.status, "release_proposed");
  assert.equal(prop.state?.version, 2);

  // Stale version fails with 409 VERSION_CONFLICT
  const stale = await applyDecision({
    sessionId: s1,
    caseId: "PLAN-2026-0064",
    actor: "dispatch",
    action: "dispatcher_approve_release",
    expectedVersion: 1,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.httpStatus, 409);
  assert.equal(stale.code, "VERSION_CONFLICT");

  // Dispatcher approves with current version 2 -> released
  const approved = await applyDecision({
    sessionId: s1,
    caseId: "PLAN-2026-0064",
    actor: "dispatch",
    action: "dispatcher_approve_release",
    expectedVersion: 2,
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.state?.status, "released");
  assert.equal(approved.state?.version, 3);

  // Session s2 remains untouched at v1
  const d2 = await listSessionData(s2);
  const hero2 = d2.cases.find((c) => c.evidence.caseId === "PLAN-2026-0064");
  assert.equal(hero2?.state.version, 1);
  assert.equal(hero2?.state.status, "review_and_keep");
});

test("fixture without strict proof refuses release end-to-end", async () => {
  delete process.env.DATABASE_URL;
  const sid = generateSessionId();
  const res = await applyDecision({
    sessionId: sid,
    caseId: "FIXTURE-NO-PROOF-01",
    actor: "technicien",
    action: "propose_release",
    expectedVersion: 1,
  });
  assert.equal(res.ok, false);
  assert.equal(res.httpStatus, 422);
  assert.equal(res.code, "STRICT_PROOF_REQUIRED");
});
