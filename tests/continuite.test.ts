import assert from "node:assert/strict";
import test from "node:test";
import continuiteEvidence from "../src/data/continuite-evidence.json";
import {
  applyContinuiteAction,
  createInitialContinuiteState,
  evaluateEligibility,
} from "../src/lib/continuite-engine";
import { getContinuiteSession, mutateContinuiteSession } from "../src/lib/continuite-store";
import { generateSessionId } from "../src/lib/session";

test("Sushi Kumo full path: Saturday preserved -> release 0045 -> confirm REGUL-VUL-107 -> conditional Tuesday -> invalidate by removing part", () => {
  const s0 = createInitialContinuiteState("test-session-001");
  assert.equal(s0.saturdayStatus, "preserved");
  assert.equal(s0.tuesdayOfferStatus, "unavailable");
  assert.equal(evaluateEligibility(s0).canOfferTuesday, false);

  // Cannot accept Tuesday before releasing 0045 and confirming part
  const earlyAccept = applyContinuiteAction(s0, "accept_tuesday_offer");
  assert.equal(earlyAccept.allowed, false);
  assert.equal(earlyAccept.code, "OFFER_UNAVAILABLE");

  // Step 1: Explicit release of PLAN-2026-0045 frees E064, still blocked on physical part check
  const r1 = applyContinuiteAction(s0, "release_0045");
  assert.equal(r1.allowed, true);
  assert.equal(r1.nextState.source0045Status, "released");
  assert.equal(r1.eligibility.canOfferTuesday, false);
  assert.equal(r1.nextState.saturdayStatus, "preserved");

  // Step 2: Physical confirmation of REGUL-VUL-107 enables conditional Tuesday offer while preserving Saturday
  const r2 = applyContinuiteAction(r1.nextState, "confirm_part_in_van");
  assert.equal(r2.allowed, true);
  assert.equal(r2.eligibility.canOfferTuesday, true);
  assert.equal(r2.nextState.tuesdayOfferStatus, "offered");
  assert.equal(r2.nextState.saturdayStatus, "preserved");

  // Step 3: Invalidate by removing the part -> honest refusal & Saturday remains preserved
  const r3 = applyContinuiteAction(r2.nextState, "remove_part_from_van");
  assert.equal(r3.allowed, true);
  assert.equal(r3.nextState.tuesdayOfferStatus, "invalidated");
  assert.equal(r3.nextState.saturdayStatus, "preserved");
  assert.equal(r3.eligibility.canOfferTuesday, false);
  assert.match(r3.eligibility.refusalReasonsFr[0] ?? "", /REGUL-VUL-107/);

  // Attempting to accept after part removal fails with honest refusal
  const acceptAfterRemoval = applyContinuiteAction(r3.nextState, "accept_tuesday_offer");
  assert.equal(acceptAfterRemoval.allowed, false);
  assert.equal(acceptAfterRemoval.code, "OFFER_UNAVAILABLE");
});

test("recurrence on PLAN-2026-0045 blocks release and preserves Saturday", () => {
  const s0 = createInitialContinuiteState("test-session-002");
  const rec = applyContinuiteAction(s0, "recurrence_0045");
  assert.equal(rec.allowed, true);
  assert.equal(rec.nextState.source0045Status, "recurrence_keep");
  assert.equal(rec.nextState.saturdayStatus, "preserved");

  const blockedRelease = applyContinuiteAction(rec.nextState, "release_0045");
  assert.equal(blockedRelease.allowed, false);
  assert.equal(blockedRelease.code, "RECURRENCE_BLOCKS_RELEASE");
});

test("infeasible arrival blocks Tuesday offer and preserves Saturday", () => {
  const s0 = createInitialContinuiteState("test-session-003");
  const r1 = applyContinuiteAction(s0, "release_0045");
  const r2 = applyContinuiteAction(r1.nextState, "confirm_part_in_van");
  assert.equal(r2.nextState.tuesdayOfferStatus, "offered");

  const r3 = applyContinuiteAction(r2.nextState, "set_arrival_infeasible");
  assert.equal(r3.nextState.tuesdayOfferStatus, "invalidated");
  assert.equal(r3.nextState.saturdayStatus, "preserved");
  assert.equal(r3.eligibility.canOfferTuesday, false);
});

test("stale version (409) and duplicate reservation (422) are rejected in store", async () => {
  delete process.env.DATABASE_URL;
  const sid = generateSessionId();
  const init = await getContinuiteSession(sid);
  assert.equal(init.state.version, 1);

  const step1 = await mutateContinuiteSession({
    sessionId: sid,
    action: "release_0045",
    expectedVersion: 1,
  });
  assert.equal(step1.ok, true);
  assert.equal(step1.state?.version, 2);

  // Stale update using version 1 must return 409
  const stale = await mutateContinuiteSession({
    sessionId: sid,
    action: "confirm_part_in_van",
    expectedVersion: 1,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.httpStatus, 409);
  assert.equal(stale.code, "VERSION_CONFLICT");

  // Confirm part (v2 -> v3) and accept Tuesday (v3 -> v4)
  const step2 = await mutateContinuiteSession({
    sessionId: sid,
    action: "confirm_part_in_van",
    expectedVersion: 2,
  });
  assert.equal(step2.ok, true);

  const accept = await mutateContinuiteSession({
    sessionId: sid,
    action: "accept_tuesday_offer",
    expectedVersion: 3,
  });
  assert.equal(accept.ok, true);
  assert.equal(accept.state?.tuesdayOfferStatus, "confirmed");
  assert.equal(accept.state?.version, 4);

  // Duplicate reservation must return 422 DUPLICATE_RESERVATION
  const dup = await mutateContinuiteSession({
    sessionId: sid,
    action: "accept_tuesday_offer",
    expectedVersion: 4,
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.httpStatus, 422);
  assert.equal(dup.code, "DUPLICATE_RESERVATION");
});

test("0064 / 0147 collision guard evidence is present and verified", () => {
  assert.equal(continuiteEvidence.collisionGuard.planifId, "PLAN-2026-0064");
  assert.equal(continuiteEvidence.collisionGuard.overlapPlanifId, "PLAN-2026-0147");
  assert.equal(continuiteEvidence.collisionGuard.techId, "E085");
  assert.equal(continuiteEvidence.target.contratId, "CT-IDF-0188");
  assert.equal(continuiteEvidence.target.equipementId, "EQ-111478");
  assert.equal(continuiteEvidence.target.planifId, "PLAN-2026-0094");
});
