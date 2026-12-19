import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "../src/app/api/continuite/route";
import evidence from "../src/data/continuite-evidence.json";
import {
  applyContinuiteAction,
  createInitialContinuiteState,
  evaluateEligibility,
  type ContinuiteAction,
} from "../src/lib/continuite-engine";
import { deserializeState, getContinuiteSession, mutateContinuiteSession } from "../src/lib/continuite-store";
import { generateSessionId } from "../src/lib/session";

// This test file runs in its own Node test worker. Never touch a live case.
delete process.env.DATABASE_URL;

const checks = ["confirm_0045_resolved", "release_0045", "confirm_part_in_van", "set_arrival_feasible", "confirm_access"] as const;
function run(...actions: ContinuiteAction[]) {
  return actions.reduce((state, action) => {
    const result = applyContinuiteAction(state, action);
    assert.ok(result.allowed, result.reasonFr);
    return result.nextState;
  }, createInitialContinuiteState(generateSessionId()));
}

test("Sushi Kumo target and the separate return have distinct equipment and appointments", () => {
  const { target, freeingReturn: source } = evidence;
  assert.deepEqual(
    [target.contratId, target.equipementId, target.planifId, target.date, target.saturdaySlotFr, target.partRef],
    ["CT-IDF-0188", "EQ-111478", "PLAN-2026-0094", "2026-12-05", "15h30 – 17h30", "REGUL-VUL-107"],
  );
  assert.deepEqual(
    [source.planifId, source.techId, source.techNom, source.date, source.slotFr],
    ["PLAN-2026-0045", "E064", "Émilie Breton", "2026-12-01", "13h30 – 15h30"],
  );
  assert.notEqual(source.equipementId, target.equipementId);
  assert.notEqual(source.clientRef, target.clientRef);
});

test("all five checks are required in every valid order before acceptance replaces Saturday", () => {
  function visit(state: ReturnType<typeof run>, remaining: readonly ContinuiteAction[]) {
    assert.equal(state.saturdayStatus, "preserved");
    assert.equal(evaluateEligibility(state).canOfferTuesday, !remaining.length);
    if (!remaining.length) {
      assert.equal(state.tuesdayOfferStatus, "offered");
      const accepted = applyContinuiteAction(state, "accept_tuesday_offer", "Réparation garantie");
      assert.equal(accepted.nextState.saturdayStatus, "replaced_by_confirmed_tuesday");
      assert.match(accepted.reasonFr, /simulation.*pas garantie.*historique reste inchangé/);
      for (const check of checks) {
        const repeated = applyContinuiteAction(accepted.nextState, check);
        assert.equal(repeated.nextState.tuesdayOfferStatus, "confirmed");
        assert.equal(repeated.nextState.saturdayStatus, "replaced_by_confirmed_tuesday");
        assert.equal(applyContinuiteAction(repeated.nextState, "accept_tuesday_offer").code, "DUPLICATE_RESERVATION");
      }
      return;
    }
    assert.equal(state.tuesdayOfferStatus, "unavailable");
    const refused = applyContinuiteAction(state, "accept_tuesday_offer");
    assert.equal(refused.code, "OFFER_UNAVAILABLE");
    assert.equal(refused.nextState, state);
    for (const action of remaining) {
      const result = applyContinuiteAction(state, action);
      if (action === "release_0045" && remaining.includes("confirm_0045_resolved")) {
        assert.equal(result.code, "TECH_CONFIRMATION_REQUIRED");
        assert.equal(result.nextState, state);
        continue;
      }
      assert.ok(result.allowed);
      visit(result.nextState, remaining.filter(a => a !== action));
    }
  }
  visit(run(), checks);
});

test("dispatch needs a fresh technician confirmation after recurrence", () => {
  const tech = run("confirm_0045_resolved");
  assert.equal(tech.source0045Status, "tech_confirmed_resolved");
  assert.equal(tech.lastActor, "technicien");
  const released = applyContinuiteAction(tech, "release_0045").nextState;
  assert.equal(released.lastActor, "dispatch");
  assert.equal(released.source0045Status, "released");
  for (const state of [run(), released, run("confirm_0045_resolved", "recurrence_0045")]) {
    const refused = applyContinuiteAction(state, "release_0045", "Résolu");
    assert.equal(refused.httpStatus, 422);
    assert.equal(refused.code, "TECH_CONFIRMATION_REQUIRED");
    assert.equal(refused.nextState, state);
  }
});

test("access and arrival start false and are independent", () => {
  assert.equal(run().accessConfirmed, false);
  assert.equal(run().arrivalFeasible, false);
  assert.equal(run("confirm_access").arrivalFeasible, false);
  assert.equal(run("set_arrival_feasible").accessConfirmed, false);
  assert.deepEqual(evaluateEligibility(run(...checks, "revoke_access")).refusalReasonsFr,
    ["Accès au site de Nanterre non confirmé."]);
});

for (const [action, reason, recovery] of [
  ["recurrence_0045", /Récidive.*PLAN-2026-0045/, ["confirm_0045_resolved", "release_0045"]],
  ["remove_part_from_van", /REGUL-VUL-107.*absente/, ["confirm_part_in_van"]],
  ["set_arrival_infeasible", /ne peut pas arriver/, ["set_arrival_feasible"]],
  ["revoke_access", /Accès.*non confirmé/, ["confirm_access"]],
] as const) {
  test(action + " withdraws only unreserved offers", () => {
    assert.equal(run(action).tuesdayOfferStatus, "unavailable");
    assert.equal(run(action).saturdayStatus, "preserved");
    const withdrawn = run(...checks, action, action);
    assert.equal(withdrawn.tuesdayOfferStatus, "invalidated");
    assert.equal(withdrawn.saturdayStatus, "preserved");
    assert.match(withdrawn.lastNoteFr, reason);
    assert.match(withdrawn.lastNoteFr, /samedi.*maintenu/);
    const denied = applyContinuiteAction(withdrawn, "accept_tuesday_offer");
    assert.equal(denied.code, "OFFER_UNAVAILABLE");
    assert.match(denied.reasonFr, /refusée.*samedi/);
    assert.equal(run(...checks, action, ...recovery).tuesdayOfferStatus, "offered");
  });

  test(action + " latches an incident even after the missing checks recover", () => {
    let state = run(...checks, "accept_tuesday_offer");
    for (const step of [action, action, ...recovery]) {
      const result = applyContinuiteAction(state, step, "Samedi maintenu");
      assert.ok(result.allowed);
      state = result.nextState;
      assert.equal(state.tuesdayOfferStatus, "incident_dispatch_required");
      assert.equal(state.saturdayStatus, "replaced_by_confirmed_tuesday");
      assert.equal(result.eligibility.canOfferTuesday, false);
      assert.deepEqual(result.eligibility, evaluateEligibility(state));
      assert.match(result.reasonFr, /Incident · dispatch requis/);
      assert.doesNotMatch(result.reasonFr, /samedi/i);
      const denied = applyContinuiteAction(state, "accept_tuesday_offer");
      assert.equal(denied.httpStatus, 422);
      assert.equal(denied.code, "INCIDENT_DISPATCH_REQUIRED");
      assert.doesNotMatch(denied.reasonFr, /samedi/i);
      assert.equal(denied.nextState, state);
    }
    assert.equal(evaluateEligibility(state).refusalReasonsFr.length, 1);
  });
}

test("declared stock cannot substitute for physical confirmation, including after removal", () => {
  assert.equal(evidence.freeingReturn.vanStockDeclaredQty, 1);
  for (const state of [
    run("confirm_0045_resolved", "release_0045", "set_arrival_feasible", "confirm_access"),
    run("remove_part_from_van", "confirm_0045_resolved", "release_0045", "set_arrival_feasible", "confirm_access"),
  ]) {
    assert.match(evaluateEligibility(state).refusalReasonsFr[0], /REGUL-VUL-107.*E064/);
    assert.equal(state.tuesdayOfferStatus, "unavailable");
  }
});

function post(sessionId: string, action: ContinuiteAction, expectedVersion: number, extra = {}) {
  return POST(new NextRequest("http://localhost/api/continuite", {
    method: "POST",
    body: JSON.stringify({ sessionId, action, expectedVersion, ...extra }),
  }));
}

test("API refuses E085's 08:00–10:00 overlap without releasing 0045", async () => {
  const sid = generateSessionId();
  const guard = evidence.collisionGuard;
  assert.deepEqual([guard.planifId, guard.overlapPlanifId, guard.techId, guard.slotFr],
    ["PLAN-2026-0064", "PLAN-2026-0147", "E085", "Mardi 1er déc. · 08h00 – 10h00"]);
  for (const sourcePlanifId of [guard.planifId, guard.overlapPlanifId]) {
    const response = await post(sid, "release_0045", 1, { sourcePlanifId });
    assert.equal(response.status, 422);
    const result = await response.json();
    assert.equal(result.code, "SLOT_COLLISION");
    assert.match(result.reasonFr, /0064.*E085.*0147/);
  }
  assert.equal((await post(sid, "release_0045", 1, { techId: "E085" })).status, 400);
  const { state } = await getContinuiteSession(sid);
  assert.equal(state.version, 1);
  assert.equal(state.source0045Status, "review_and_keep");
});

test("API rejects stale updates (409) and duplicate reservations (422) without extra events", async () => {
  const sid = generateSessionId();
  for (const [i, action] of checks.entries()) {
    assert.equal((await post(sid, action, i + 1)).status, 200);
  }
  assert.equal((await post(sid, "accept_tuesday_offer", 6)).status, 200);
  const stale = await post(sid, "remove_part_from_van", 6);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, "VERSION_CONFLICT");
  const duplicate = await post(sid, "accept_tuesday_offer", 7);
  assert.equal(duplicate.status, 422);
  assert.equal((await duplicate.json()).code, "DUPLICATE_RESERVATION");
  const { state, events } = await getContinuiteSession(sid);
  assert.equal(state.version, 7);
  assert.equal(state.tuesdayOfferStatus, "confirmed");
  assert.equal(events.length, 7);
});

test("competing memory writes at the same version only commit once", async () => {
  const sessionId = generateSessionId();
  const results = await Promise.all(checks.filter(a => a !== "release_0045").map(action =>
    mutateContinuiteSession({ sessionId, action, expectedVersion: 1 })));
  assert.deepEqual(results.map(r => r.httpStatus).sort(), [200, 409, 409, 409]);
  const { state, events } = await getContinuiteSession(sessionId);
  assert.equal(state.version, 2);
  assert.equal(events.length, 2);
});

test("API persists incidents and guards both reset formats against stale writes", async () => {
  const sid = generateSessionId();
  const reset = (extra = {}) => POST(new NextRequest("http://localhost/api/continuite", {
    method: "POST",
    body: JSON.stringify({ sessionId: sid, reset: true, ...extra }),
  }));
  const early = await post(sid, "release_0045", 1);
  assert.equal(early.status, 422);
  assert.equal((await early.json()).code, "TECH_CONFIRMATION_REQUIRED");
  let version = 1;
  for (const action of [...checks, "accept_tuesday_offer", "revoke_access", "confirm_access"] as const) {
    assert.equal((await post(sid, action, version++)).status, 200);
  }
  const refused = await post(sid, "accept_tuesday_offer", version);
  assert.equal(refused.status, 422);
  assert.equal((await refused.json()).code, "INCIDENT_DISPATCH_REQUIRED");
  for (const extra of [{ expectedVersion: 0 }, { expectedVersion: null }, { expectedVersion: 1.2 },
    { expectedVersion: "1" }, { action: "release_0045" }]) {
    assert.equal((await reset(extra)).status, 400);
  }
  const stale = await reset({ expectedVersion: version - 1 });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, "VERSION_CONFLICT");
  assert.equal((await getContinuiteSession(sid)).state.tuesdayOfferStatus, "incident_dispatch_required");
  for (const extra of [{ expectedVersion: version }, {}]) {
    const response = await reset(extra);
    assert.equal(response.status, 200);
    const { state, events, eligibility } = await response.json();
    assert.equal(state.version, ++version);
    assert.equal(state.accessConfirmed, false);
    assert.equal(state.arrivalFeasible, false);
    assert.equal(state.source0045Status, "review_and_keep");
    assert.equal(state.tuesdayOfferStatus, "unavailable");
    assert.equal(state.saturdayStatus, "preserved");
    assert.equal(eligibility.canOfferTuesday, false);
    assert.equal(events[0].version, version);
    assert.equal((await post(sid, "confirm_access", version - 1)).status, 409);
  }
  const race = await Promise.all([reset({ expectedVersion: version }), post(sid, "confirm_access", version)]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
});

test("legacy Neon releases require renewed checks and preserve existing reservations", () => {
  for (const status of ["offered", "confirmed"] as const) {
    const legacy = { ...run(...checks), accessConfirmed: undefined, tuesdayOfferStatus: status };
    const state = deserializeState(legacy.sessionId, 9, legacy.updatedAt, JSON.stringify(legacy));
    assert.equal(state.version, 9);
    assert.equal(state.source0045Status, "review_and_keep");
    assert.equal(state.accessConfirmed, false);
    assert.equal(state.tuesdayOfferStatus, status === "confirmed" ? "incident_dispatch_required" : "invalidated");
    assert.equal(state.saturdayStatus, status === "confirmed" ? "replaced_by_confirmed_tuesday" : "preserved");
    assert.equal(evaluateEligibility(state).canOfferTuesday, false);
  }
  const current = run(...checks, "accept_tuesday_offer", "remove_part_from_van");
  assert.deepEqual(deserializeState(current.sessionId, current.version, current.updatedAt, JSON.stringify(current)), current);
});
