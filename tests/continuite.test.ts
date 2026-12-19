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
import { getContinuiteSession, mutateContinuiteSession } from "../src/lib/continuite-store";
import { generateSessionId } from "../src/lib/session";

// This test file runs in its own Node test worker. Never touch a live case.
delete process.env.DATABASE_URL;

const checks = ["release_0045", "confirm_part_in_van", "set_arrival_feasible"] as const;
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

test("all three checks are required in every order, and only acceptance replaces Saturday", () => {
  for (const first of checks) {
    for (const second of checks) {
      if (second === first) continue;
      const last = checks.find((a) => a !== first && a !== second)!;
      for (const state of [run(), run(first), run(first, second)]) {
        assert.equal(evaluateEligibility(state).canOfferTuesday, false);
        assert.equal(state.tuesdayOfferStatus, "unavailable");
        assert.equal(state.saturdayStatus, "preserved");
        const refused = applyContinuiteAction(state, "accept_tuesday_offer");
        assert.equal(refused.code, "OFFER_UNAVAILABLE");
        assert.equal(refused.nextState, state);
      }
      const offer = run(first, second, last);
      assert.equal(offer.tuesdayOfferStatus, "offered");
      assert.equal(offer.saturdayStatus, "preserved");
      const accepted = applyContinuiteAction(offer, "accept_tuesday_offer", "Réparation garantie");
      assert.equal(accepted.nextState.saturdayStatus, "replaced_by_confirmed_tuesday");
      assert.match(accepted.reasonFr, /simulation.*pas garantie.*historique reste inchangé/);
      for (const check of checks) {
        const repeated = applyContinuiteAction(accepted.nextState, check);
        assert.equal(repeated.nextState.tuesdayOfferStatus, "confirmed");
        assert.equal(repeated.nextState.saturdayStatus, "replaced_by_confirmed_tuesday");
        assert.equal(applyContinuiteAction(repeated.nextState, "accept_tuesday_offer").code, "DUPLICATE_RESERVATION");
      }
    }
  }
});

for (const [action, reason] of [
  ["recurrence_0045", /Récidive.*PLAN-2026-0045/],
  ["remove_part_from_van", /REGUL-VUL-107.*absente/],
  ["set_arrival_infeasible", /ne peut pas arriver/],
] as const) {
  test(action + " blocks initial offers and invalidates offered and confirmed Tuesday", () => {
    const blocked = run(action);
    assert.equal(blocked.tuesdayOfferStatus, "unavailable");
    assert.equal(blocked.saturdayStatus, "preserved");
    for (const state of [run(...checks), run(...checks, "accept_tuesday_offer")]) {
      const result = applyContinuiteAction(state, action, "Réparation garantie");
      assert.equal(result.nextState.tuesdayOfferStatus, "invalidated");
      assert.equal(result.nextState.saturdayStatus, "preserved");
      assert.equal(result.eligibility.canOfferTuesday, false);
      assert.match(result.reasonFr, reason);
      assert.match(result.reasonFr, /samedi.*maintenu/);
      assert.equal(applyContinuiteAction(result.nextState, action).nextState.tuesdayOfferStatus, "invalidated");
      const denied = applyContinuiteAction(result.nextState, "accept_tuesday_offer");
      assert.equal(denied.code, "OFFER_UNAVAILABLE");
      assert.match(denied.reasonFr, /refusée.*samedi/);
      if (action === "recurrence_0045") {
        assert.equal(applyContinuiteAction(result.nextState, "release_0045").code, "RECURRENCE_BLOCKS_RELEASE");
      } else {
        const restored = applyContinuiteAction(result.nextState,
          action === "remove_part_from_van" ? "confirm_part_in_van" : "set_arrival_feasible");
        assert.equal(restored.nextState.tuesdayOfferStatus, "offered");
        assert.equal(restored.nextState.saturdayStatus, "preserved");
      }
    }
  });
}

test("declared stock cannot substitute for physical confirmation, including after removal", () => {
  assert.equal(evidence.freeingReturn.vanStockDeclaredQty, 1);
  for (const state of [
    run("release_0045", "set_arrival_feasible"),
    run("remove_part_from_van", "release_0045", "set_arrival_feasible"),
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
  assert.equal((await post(sid, "accept_tuesday_offer", 4)).status, 200);
  const stale = await post(sid, "remove_part_from_van", 4);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, "VERSION_CONFLICT");
  const duplicate = await post(sid, "accept_tuesday_offer", 5);
  assert.equal(duplicate.status, 422);
  assert.equal((await duplicate.json()).code, "DUPLICATE_RESERVATION");
  const { state, events } = await getContinuiteSession(sid);
  assert.equal(state.version, 5);
  assert.equal(state.tuesdayOfferStatus, "confirmed");
  assert.equal(events.length, 5);
});

test("competing memory writes at the same version only commit once", async () => {
  const sessionId = generateSessionId();
  const results = await Promise.all(checks.map(action =>
    mutateContinuiteSession({ sessionId, action, expectedVersion: 1 })));
  assert.deepEqual(results.map(r => r.httpStatus).sort(), [200, 409, 409]);
  const { state, events } = await getContinuiteSession(sessionId);
  assert.equal(state.version, 2);
  assert.equal(events.length, 2);
});
