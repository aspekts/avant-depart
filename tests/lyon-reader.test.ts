import assert from "node:assert/strict";
import test from "node:test";
import lyonEvidence from "../src/data/lyon-evidence.json";
import {
  LYON_ANTHROPIC_MODEL,
  assessLyonEvidenceWithAnthropic,
  evaluateLyonShortlist,
  isAnthropicConfigured,
  validateModelAssessment,
} from "../src/lib/lyon-reader";

const c = lyonEvidence.case;
const baseCtx = {
  targetEquipmentId: c.targetEquipmentId,
  expectedPartSku: c.expectedPartSku,
  allowedEquipmentIds: c.allowedEquipment.map((e) => e.equipmentId),
  sourceMateriel: c.candidateReturnSlip.materiel,
  sourceObservations: c.candidateReturnSlip.observations,
  modelUsed: LYON_ANTHROPIC_MODEL,
};

test("PLAN-2026-0006 programmatic shortlist passes on verified LY26-5516 with missing parts log", () => {
  const s = evaluateLyonShortlist(c);
  assert.equal(s.passed, true);
  assert.equal(s.sameCustomer, true);
  assert.equal(s.laterReturnResolved, true);
  assert.equal(s.expectedSkuInText, true);
  assert.equal(s.missingPartsLog, true);
});

test("validateModelAssessment accepts grounded EQ-261322 + verbatim quote + FLUID-UNI-149 and never authorizes writes", () => {
  const res = validateModelAssessment(
    {
      verdict: "yes",
      matched_equipment_id: "EQ-261322",
      exact_quote: "Changé (FLUID-UNI-149). RAS.",
      part_sku_found: "FLUID-UNI-149",
      reason_fr: "Bon retour LY26-5516 mentionne EQ-261322 et FLUID-UNI-149.",
    },
    baseCtx,
  );
  assert.equal(res.verdict, "yes");
  assert.equal(res.matchedEquipmentId, "EQ-261322");
  assert.equal(res.exactQuote, "Changé (FLUID-UNI-149). RAS.");
  assert.equal(res.partSkuFound, "FLUID-UNI-149");
  assert.equal(res.authorizesScheduleWrite, false);
  assert.equal(res.serverGuardNotes.length, 0);
});

test("validateModelAssessment rejects wrong equipment (EQ-261334 cave vitrine) as 'no'", () => {
  const res = validateModelAssessment(
    {
      verdict: "yes",
      matched_equipment_id: "EQ-261334",
      exact_quote: "Changé (FLUID-UNI-149). RAS.",
      part_sku_found: "FLUID-UNI-149",
      reason_fr: "Match proposé sur EQ-261334.",
    },
    baseCtx,
  );
  assert.equal(res.verdict, "no");
  assert.ok(res.serverGuardNotes.some((n) => n.includes("EQ-261334")));
});

test("validateModelAssessment downgrades hallucinated ID or non-verbatim quote to 'unknown'", () => {
  const badId = validateModelAssessment(
    {
      verdict: "yes",
      matched_equipment_id: "EQ-999999",
      exact_quote: "Changé (FLUID-UNI-149). RAS.",
      part_sku_found: "FLUID-UNI-149",
      reason_fr: "Hallucinated ID",
    },
    baseCtx,
  );
  assert.equal(badId.verdict, "unknown");
  assert.equal(badId.matchedEquipmentId, null);

  const badQuote = validateModelAssessment(
    {
      verdict: "yes",
      matched_equipment_id: "EQ-261322",
      exact_quote: "Pièce remplacée avec succès.",
      part_sku_found: "FLUID-UNI-149",
      reason_fr: "Fabricated quote",
    },
    baseCtx,
  );
  assert.equal(badQuote.verdict, "unknown");
  assert.equal(badQuote.exactQuote, null);
});

test("validateModelAssessment downgrades ambiguous/missing part SKU to 'unknown'", () => {
  const ambiguous = validateModelAssessment(
    {
      verdict: "yes",
      matched_equipment_id: "EQ-261322",
      exact_quote: "RAS.",
      part_sku_found: null,
      reason_fr: "RAS sans référence pièce.",
    },
    {
      ...baseCtx,
      sourceObservations: "Vérifié sur place. RAS.",
    },
  );
  assert.equal(ambiguous.verdict, "unknown");
});

test("isAnthropicConfigured rejects empty or Vercel [SENSITIVE] placeholder and falls back to manual_evidence_only", async () => {
  assert.equal(isAnthropicConfigured({ ANTHROPIC_API_KEY: "" }), false);
  assert.equal(isAnthropicConfigured({ ANTHROPIC_API_KEY: "[SENSITIVE]" }), false);
  const prev = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "[SENSITIVE]";
  try {
    const res = await assessLyonEvidenceWithAnthropic();
    assert.equal(res.mode, "manual_evidence_only");
    assert.equal(res.modelUsed, null);
    assert.equal(res.verdict, null);
    assert.equal(res.authorizesScheduleWrite, false);
  } finally {
    if (prev === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prev;
  }
});
