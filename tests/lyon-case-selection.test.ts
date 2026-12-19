import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { isSelectedCaseReady, setDraftFor } from "../src/lib/lyon-case-selection";
import { decideLyonReview, getLyonCase } from "../src/lib/lyon-reader";
import { parseFieldUpdate, reviewWithFieldUpdates } from "../src/lib/lyon-field-update";

test("note controls only act when the selected ID equals the resolved case", () => {
  assert.equal(isSelectedCaseReady("PLAN-2026-0087", "PLAN-2026-0087", "ready"), true);
  // first switch / rapid switching: old case still resolved while the new one loads
  assert.equal(isSelectedCaseReady("PLAN-2026-0087", "PLAN-2026-0006", "loading"), false);
  assert.equal(isSelectedCaseReady("PLAN-2026-0087", "PLAN-2026-0006", "ready"), false);
  // failed request keeps controls hidden until a retry succeeds
  assert.equal(isSelectedCaseReady("PLAN-2026-0087", "PLAN-2026-0006", "error"), false);
  assert.equal(isSelectedCaseReady("PLAN-2026-0087", "PLAN-2026-0087", "error"), false);
  assert.equal(isSelectedCaseReady("PLAN-2026-0006", null, "loading"), false);
});

test("drafts stay with the case that owns them", () => {
  let drafts = setDraftFor({}, "PLAN-2026-0006", "note pour 0006");
  drafts = setDraftFor(drafts, "PLAN-2026-0087", "note pour 0087");
  assert.equal(drafts["PLAN-2026-0006"], "note pour 0006");
  assert.equal(drafts["PLAN-2026-0087"], "note pour 0087");
});

test("demo proof: the same note gives different context-checked outcomes on 0087 and 0006, both unverified", () => {
  const note = "Passé ce matin : COMP-INO-100 remplacé, essais OK.";
  const now = new Date("2026-12-01T09:30:00Z");
  const c87 = getLyonCase("PLAN-2026-0087")!;
  const c06 = getLyonCase("PLAN-2026-0006")!;
  const r87 = parseFieldUpdate(note, c87, [], now);
  const r06 = parseFieldUpdate(note, c06, [], now);
  assert.ok(r87.accepted && r06.accepted);
  if (!r87.accepted || !r06.accepted) return;
  assert.equal(r87.update.conflict, false); // expected part for 0087
  assert.equal(r06.update.conflict, true); // 0006 expects FLUID-UNI-149
  assert.equal(reviewWithFieldUpdates(decideLyonReview(c87), [r87.update]).lane, "planner_confirmation");
  assert.equal(reviewWithFieldUpdates(decideLyonReview(c06), [r06.update]).lane, "manual_review");
  for (const u of [r87.update, r06.update]) {
    assert.equal(u.verified, false);
    assert.equal(u.authorizesScheduleWrite, false);
  }
});

test("card gates note, dictation and reader on the resolved case and aborts stale requests", async () => {
  const src = await readFile("src/components/LyonEvidenceCard.tsx", "utf8");
  assert.match(src, /const ready = isSelectedCaseReady\(planifId, c\?\.planifId, loadState\);/);
  assert.match(src, /\{!ready \? \(/); // actions hidden until ready
  assert.match(src, /if \(!c \|\| !ready\) return;\s*const requestedId/); // reader
  assert.match(src, /const addUpdate = \(\) => \{\s*if \(!c \|\| !ready\) return;/);
  assert.match(src, /controller\.abort\(\);/); // GET aborted on case change
  assert.match(src, /readerAbortRef\.current\?\.abort\(\);/); // model request aborted
  assert.match(src, /setDraftFor\(prev, ownerId,/); // transcript goes to the owning case
  assert.doesNotMatch(src, /continuite-store|\/api\/continuite|demo_cases/); // no schedule writes
});
