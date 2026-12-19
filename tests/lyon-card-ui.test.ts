import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const CARD = "src/components/LyonEvidenceCard.tsx";

test("reader verdicts render as translated labels with a glyph, never the raw model value", async () => {
  const src = await readFile(CARD, "utf8");
  for (const label of [
    "✓ Lien concordant",
    "! Lien non établi",
    "– Incertain",
    "✓ Consistent link",
    "! Link not established",
    "– Unclear",
  ]) {
    assert.ok(src.includes(label), `missing verdict label ${label}`);
  }
  assert.match(src, /const VERDICT_LABELS: Record<LyonVerdict,/);
  assert.doesNotMatch(src, /\{assessment\.verdict\}/); // raw yes/no/unknown never shown
});

test("card inputs are 16px and touch targets are at least 44px", async () => {
  const src = await readFile(CARD, "utf8");
  const select = src.slice(src.indexOf("<select"), src.indexOf("</select>"));
  assert.match(select, /\btext-base\b/);
  const textarea = src.slice(src.indexOf("<textarea"), src.indexOf("/>", src.indexOf("<textarea")));
  assert.match(textarea, /\btext-base\b/);
  assert.doesNotMatch(src, /<button\b/); // every button goes through ActionButton (min-h-[44px])
  assert.doesNotMatch(src, /min-h-\[(3\d|4[0-3])px\]/);
  assert.doesNotMatch(src, /text-\[1[01]px\]/);
  assert.doesNotMatch(src, /rounded-full/);
});
