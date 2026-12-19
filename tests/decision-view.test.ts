import test from "node:test";
import assert from "node:assert/strict";
import { applyContinuiteAction, createInitialContinuiteState, type ContinuiteAction } from "../src/lib/continuite-engine";
import { decisionFor } from "../src/lib/decision-view";

function after(...actions: ContinuiteAction[]) {
  return actions.reduce((state, action) => {
    const result = applyContinuiteAction(state, action);
    assert.ok(result.allowed);
    return result.nextState;
  }, createInitialContinuiteState("decision-view-test"));
}

const checks: ContinuiteAction[] = ["confirm_0045_resolved", "confirm_part_in_van", "set_arrival_feasible", "confirm_access", "release_0045"];
test("the five checks lead to an offer, never automatic acceptance", () => {
  const poses = ["review", "inventory", "route", "access", "awaiting-release", "offered"];
  const next = ["terrain", "terrain", "set_arrival_feasible", "confirm_access", "release_0045", "client"];
  poses.forEach((pose, i) => {
    const state = after(...checks.slice(0, i));
    for (const locale of ["fr", "en"] as const) {
      assert.equal(decisionFor(state, locale).pose, pose);
      assert.equal(decisionFor(state, locale).next, next[i]);
      assert.equal(state.saturdayStatus, "preserved");
    }
  });
  assert.equal(decisionFor(after(...checks, "accept_tuesday_offer"), "fr").pose, "confirmed");
});

test("withdrawal routes to the missing check and incidents stay with planning", () => {
  for (const [action, next] of [
    ["recurrence_0045", "terrain"], ["remove_part_from_van", "terrain"],
    ["revoke_access", "confirm_access"], ["set_arrival_infeasible", "set_arrival_feasible"],
  ] as const) {
    const withdrawn = decisionFor(after(...checks, action), "fr");
    assert.equal(withdrawn.pose, "withdrawn");
    assert.equal(withdrawn.next, next);
    const incident = decisionFor(after(...checks, "accept_tuesday_offer", action), "en");
    assert.equal(incident.pose, "incident");
    assert.equal(incident.owner, "Planning");
  }
});
