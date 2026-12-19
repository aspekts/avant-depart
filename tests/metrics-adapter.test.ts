import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  DELIVERABLE_PROMISE_IDS,
  SUSHI_KUMO_PLAN_ID,
  isDeliverablePromise,
  isParisOrLyon,
  parseMetricsPayload,
  sortPromessesCases,
} from "../src/lib/metrics-adapter";

test("parseMetricsPayload rejects missing/invalid payloads without inventing counts", () => {
  const missing = parseMetricsPayload(null);
  assert.equal(missing.status, "missing");

  const badRate = parseMetricsPayload({
    generated_at: "2026-12-19T10:00:00Z",
    premium_p1_4h_rate: 37.5, // invalid: must be 0..1 share
    premium_p1_count: 100,
    waiting_parts_total: 43,
    waiting_parts_in_other_van: 18,
    ghost_returns_total: 95,
    ghost_returns_strict: 21,
    ghost_returns_free: 12,
    cases: [],
  });
  assert.equal(badRate.status, "invalid");
});

test("parseMetricsPayload parses Pedro schema and sorts Premium/P1 Paris+Lyon first", () => {
  const res = parseMetricsPayload({
    generated_at: "2026-12-19T10:00:00Z",
    premium_p1_4h_rate: 0.375,
    premium_p1_count: 240,
    waiting_parts_total: 43,
    waiting_parts_in_other_van: 18,
    ghost_returns_total: 95,
    ghost_returns_strict: 21,
    ghost_returns_free: 12,
    cases: [
      {
        plan_id: "PLAN-2026-0054",
        agence: "Vénissieux",
        priorite: "P2",
        client: "Bistrot Lyon",
        tier: "Confort",
        part: "COMP-INO-100",
        van_tech: "E104",
        status_reason: "Pièce à vérifier en camion Lyon.",
      },
      {
        plan_id: "PLAN-2026-0094",
        agence: "Gennevilliers",
        priorite: "P1",
        client: "Sushi Kumo Nanterre",
        tier: "Premium",
        part: "REGUL-VUL-107",
        van_tech: "E064",
        status_reason: "Confirmation physique REGUL-VUL-107 requise.",
      },
      {
        plan_id: "PLAN-2026-0088",
        agence: "Lyon",
        priorite: "P1",
        client: "Brasserie Rhône",
        tier: "Premium",
        part: "VEVAP-POL-100",
        van_tech: null,
        status_reason: "En attente pièce — revue manuelle dispatch.",
      },
    ],
  });

  assert.equal(res.status, "ok");
  if (res.status === "ok") {
    assert.equal(res.payload.premium_p1_4h_rate_basis, "calendar");
    const filtered = res.payload.cases.filter(isParisOrLyon);
    assert.equal(filtered.length, 3, "Gennevilliers and Vénissieux must map to Paris/Lyon");
    const sorted = sortPromessesCases(filtered);
    assert.deepEqual(
      sorted.map((c) => c.plan_id),
      ["PLAN-2026-0094", "PLAN-2026-0088", "PLAN-2026-0054"],
    );
  }
});

test("public/metrics.json parses cleanly with 9 Paris candidates first and Sushi Kumo pinned #1", () => {
  const raw = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "public", "metrics.json"), "utf-8"),
  );
  const res = parseMetricsPayload(raw);
  assert.equal(res.status, "ok");
  if (res.status === "ok") {
    assert.equal(res.payload.planned_returns_total, 95);
    assert.equal(res.payload.deliverable_promises, 9);
    assert.equal(res.payload.ghost_returns_strict, 22);
    assert.equal(res.payload.ghost_returns_free, 18);
    assert.equal(res.payload.waiting_parts_in_other_van, 18);
    assert.equal(res.payload.premium_p1_4h_rate, 0.375);
    assert.equal(res.payload.premium_p1_4h_rate_basis, "calendar");

    const sorted = sortPromessesCases(res.payload.cases.filter(isParisOrLyon));
    assert.equal(sorted.length, 18);
    assert.equal(sorted[0]?.plan_id, SUSHI_KUMO_PLAN_ID);
    const firstNine = sorted.slice(0, 9);
    assert.ok(firstNine.every(isDeliverablePromise));
    assert.equal(DELIVERABLE_PROMISE_IDS.size, 9);
    const remaining = sorted.slice(9);
    assert.ok(remaining.every((c) => !isDeliverablePromise(c)));
  }
});
