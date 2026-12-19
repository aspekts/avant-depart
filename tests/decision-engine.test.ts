import assert from "node:assert/strict";
import test from "node:test";
import { evaluateDecision } from "../src/lib/decision-engine";
import { classifyFrenchIntentDeterministic } from "../src/lib/intent";

test("recurrence always keeps the journey even when strict proof exists", () => {
  const res = evaluateDecision({
    currentStatus: "release_proposed",
    hasStrictProof: true,
    actor: "technicien",
    action: "signal_recurrence",
  });
  assert.equal(res.allowed, true);
  assert.equal(res.nextStatus, "keep");
});

test("uncertainty always routes to review_and_keep", () => {
  const res = evaluateDecision({
    currentStatus: "release_proposed",
    hasStrictProof: true,
    actor: "technicien",
    action: "signal_uncertainty",
  });
  assert.equal(res.allowed, true);
  assert.equal(res.nextStatus, "review_and_keep");
});

test("propose_release is refused without strict proof", () => {
  const res = evaluateDecision({
    currentStatus: "review_and_keep",
    hasStrictProof: false,
    actor: "technicien",
    action: "propose_release",
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, "STRICT_PROOF_REQUIRED");
  assert.equal(res.nextStatus, "review_and_keep");
});

test("confirmed resolved with strict proof proposes release, never releases directly", () => {
  const res = evaluateDecision({
    currentStatus: "review_and_keep",
    hasStrictProof: true,
    actor: "technicien",
    action: "propose_release",
  });
  assert.equal(res.allowed, true);
  assert.equal(res.nextStatus, "release_proposed");
});

test("only explicit dispatcher approval on release_proposed with strict proof releases slot", () => {
  const techAttempt = evaluateDecision({
    currentStatus: "release_proposed",
    hasStrictProof: true,
    actor: "technicien",
    action: "dispatcher_approve_release",
  });
  assert.equal(techAttempt.allowed, false);
  assert.equal(techAttempt.code, "ROLE_FORBIDDEN");

  const prematureDispatch = evaluateDecision({
    currentStatus: "review_and_keep",
    hasStrictProof: true,
    actor: "dispatch",
    action: "dispatcher_approve_release",
  });
  assert.equal(prematureDispatch.allowed, false);
  assert.equal(prematureDispatch.code, "APPROVAL_REQUIRES_PROPOSAL");

  const validDispatch = evaluateDecision({
    currentStatus: "release_proposed",
    hasStrictProof: true,
    actor: "dispatch",
    action: "dispatcher_approve_release",
  });
  assert.equal(validDispatch.allowed, true);
  assert.equal(validDispatch.nextStatus, "released");
});

test("deterministic French intent helper never authorizes writes and respects strict proof", () => {
  const rec = classifyFrenchIntentDeterministic("La panne est revenue ce matin", true);
  assert.equal(rec.suggestedAction, "signal_recurrence");
  assert.equal(rec.authorizesWrite, false);

  const okWithProof = classifyFrenchIntentDeterministic("Client confirme, déjà résolu", true);
  assert.equal(okWithProof.suggestedAction, "propose_release");
  assert.equal(okWithProof.authorizesWrite, false);

  const okNoProof = classifyFrenchIntentDeterministic("Client confirme, déjà résolu", false);
  assert.equal(okNoProof.suggestedAction, "signal_uncertainty");
  assert.equal(okNoProof.authorizesWrite, false);
});
