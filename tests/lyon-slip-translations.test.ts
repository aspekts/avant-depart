import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LYON_SLIP_TRANSLATIONS, translateSlipField } from "../src/lib/lyon-slip-translations";

const fixture = JSON.parse(readFileSync("public/lyon-candidates.json", "utf8")) as {
  cases: Array<{
    planifId: string;
    originSlip: { materiel: string | null; observations: string };
    candidateReturnSlip: { materiel: string | null; observations: string };
  }>;
};
const byId = new Map(fixture.cases.map((c) => [c.planifId, c]));
const ids = (s: string) => (s.match(/\b[A-Z]{2,}(?:-[A-Z0-9À-Ý]+)+\b/g) ?? []).sort();

test("every translation matches the fixture's French verbatim", () => {
  for (const [id, t] of Object.entries(LYON_SLIP_TRANSLATIONS)) {
    const c = byId.get(id);
    assert.ok(c, `${id} is a preloaded case`);
    assert.equal(t.returnObservations.fr, c.candidateReturnSlip.observations, `${id} return observations`);
    if (t.returnMateriel) assert.equal(t.returnMateriel.fr, c.candidateReturnSlip.materiel, `${id} return materiel`);
    if (t.originMateriel) assert.equal(t.originMateriel.fr, c.originSlip.materiel, `${id} origin materiel`);
  }
});

test("translations keep every part and machine ID and the uncertainty markers", () => {
  for (const [id, t] of Object.entries(LYON_SLIP_TRANSLATIONS)) {
    for (const pair of [t.returnObservations, t.returnMateriel, t.originMateriel]) {
      if (!pair) continue;
      assert.deepEqual(ids(pair.en), ids(pair.fr), `${id}: IDs preserved in "${pair.en}"`);
      for (const marker of ["(kg)", "/", "->", "40 min"]) {
        if (pair.fr.includes(marker)) assert.ok(pair.en.includes(marker), `${id}: keeps ${marker}`);
      }
    }
  }
});

test("0006 and 0087 are covered; every preloaded case is covered", () => {
  for (const c of fixture.cases) assert.ok(LYON_SLIP_TRANSLATIONS[c.planifId], `${c.planifId} translated`);
  assert.match(translateSlipField("PLAN-2026-0006", "returnObservations", byId.get("PLAN-2026-0006")!.candidateReturnSlip.observations)!, /FLUID-UNI-149/);
  assert.match(translateSlipField("PLAN-2026-0087", "returnObservations", byId.get("PLAN-2026-0087")!.candidateReturnSlip.observations)!, /COMP-INO-100/);
});

test("no translation when the source changed, is missing, or has no entry", () => {
  assert.equal(translateSlipField("PLAN-2026-0006", "returnObservations", "texte modifié"), null);
  assert.equal(translateSlipField("PLAN-2026-0006", "returnMateriel", "EQ-261322"), null);
  assert.equal(translateSlipField("PLAN-2026-0006", "returnObservations", null), null);
  assert.equal(translateSlipField("PLAN-9999-0000", "returnObservations", "x"), null);
});
