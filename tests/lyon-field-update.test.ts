import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { decideLyonReview, getLyonCase } from "../src/lib/lyon-reader";
import {
  FIELD_UPDATE_MAX_CHARS,
  normalizeUpdateText,
  parseFieldUpdate,
  reviewWithFieldUpdates,
  type FieldUpdate,
} from "../src/lib/lyon-field-update";

const clean = getLyonCase("PLAN-2026-0087")!; // exact machine, planner confirmation
const now = new Date("2026-12-01T09:30:00Z");

test("accepted: new consistent update is shown unverified and does not change the lane", () => {
  const r = parseFieldUpdate("  Passé ce matin sur EQ-261728 :\n COMP-INO-100 tient, essais OK. ", clean, [], now);
  assert.equal(r.accepted, true);
  if (!r.accepted) return;
  assert.equal(r.update.text, "Passé ce matin sur EQ-261728 : COMP-INO-100 tient, essais OK.");
  assert.equal(r.update.source, "saisie_operateur");
  assert.equal(r.update.receivedAt, "2026-12-01T09:30:00.000Z");
  assert.equal(r.update.verified, false);
  assert.equal(r.update.conflict, false);
  assert.equal(r.update.authorizesScheduleWrite, false);
  const base = decideLyonReview(clean);
  assert.deepEqual(reviewWithFieldUpdates(base, [r.update]), base);
});

test("accepted with conflict: contradictory update sends the case to manual review", () => {
  const r = parseFieldUpdate("Client rappelle : la cellule ne refroidit toujours pas.", clean, [], now);
  assert.equal(r.accepted, true);
  if (!r.accepted) return;
  assert.equal(r.update.conflict, true);
  const review = reviewWithFieldUpdates(decideLyonReview(clean), [r.update]);
  assert.equal(review.lane, "manual_review");
  assert.equal(review.authorizesScheduleWrite, false);
});

test("accepted with conflict: another part or another machine on the site", () => {
  const part = parseFieldUpdate("Remplacé REGUL-KAL-100 en plus.", clean, [], now);
  assert.ok(part.accepted && part.update.conflict);
  const otherMachine = clean.allowedEquipment.find((e) => e.equipmentId !== clean.targetEquipmentId)!;
  const machine = parseFieldUpdate(`Intervention faite sur ${otherMachine.equipmentId}.`, clean, [], now);
  assert.ok(machine.accepted && machine.update.conflict);
});

test("rejected: unknown equipment, other case, duplicate, size and type", () => {
  assert.equal(parseFieldUpdate("Changé sur EQ-999999, RAS.", clean, [], now).accepted, false);
  assert.equal(parseFieldUpdate("Voir PLAN-2026-0094 plutôt.", clean, [], now).accepted, false);
  assert.equal(parseFieldUpdate("ok", clean, [], now).accepted, false);
  assert.equal(parseFieldUpdate("x".repeat(FIELD_UPDATE_MAX_CHARS + 1), clean, [], now).accepted, false);
  assert.equal(parseFieldUpdate({ text: "Changé" }, clean, [], now).accepted, false);
  const first = parseFieldUpdate("Essais OK après remplacement.", clean, [], now);
  assert.ok(first.accepted);
  const existing: FieldUpdate[] = first.accepted ? [first.update] : [];
  const dup = parseFieldUpdate("  essais ok APRÈS remplacement. ", clean, existing, now);
  assert.equal(dup.accepted, false);
  // Same text on another case is not a duplicate.
  assert.equal(parseFieldUpdate("Essais OK après remplacement.", getLyonCase("PLAN-2026-0001")!, existing, now).accepted, true);
});

test("updates never upgrade a manual-review case", () => {
  const manual = getLyonCase("PLAN-2026-0081")!;
  const base = decideLyonReview(manual);
  assert.equal(base.lane, "manual_review");
  const r = parseFieldUpdate(`Confirmé sur ${manual.targetEquipmentId}, ${manual.expectedPartSku} posé, essais OK.`, manual, [], now);
  assert.ok(r.accepted);
  assert.equal(reviewWithFieldUpdates(base, r.accepted ? [r.update] : []).lane, "manual_review");
});

test("normalization strips control and invisible characters", () => {
  assert.equal(normalizeUpdateText("a\u0000b\u200b c\u202e d"), "a b c d");
});

test("field update module is local only: no network, server, store or model", async () => {
  const src = await readFile("src/lib/lyon-field-update.ts", "utf8");
  assert.doesNotMatch(src, /fetch\(|anthropic|continuite-store|continuite-engine|@\/lib\/store|localStorage|sessionStorage/i);
});
