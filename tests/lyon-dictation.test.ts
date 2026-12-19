import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  createDictationSession,
  detectOnDeviceDictation,
  dictationMessage,
  failureFromError,
  mergeTranscript,
} from "../src/lib/lyon-dictation";

function fakeCtor(status: string | Error) {
  const ctor = function () {} as unknown as { available: (o: { langs: string[]; processLocally: boolean }) => Promise<string> };
  ctor.available = async (o) => {
    assert.deepEqual(o, { langs: ["fr-FR"], processLocally: true });
    if (status instanceof Error) throw status;
    return status;
  };
  return ctor;
}

test("only on-device French recognition is enabled", async () => {
  assert.equal((await detectOnDeviceDictation({ SpeechRecognition: fakeCtor("available") })).support, "on_device");
  assert.equal((await detectOnDeviceDictation({ SpeechRecognition: fakeCtor("downloadable") })).support, "pack_unavailable");
  assert.equal((await detectOnDeviceDictation({ SpeechRecognition: fakeCtor("unavailable") })).support, "pack_unavailable");
  assert.equal((await detectOnDeviceDictation({ SpeechRecognition: fakeCtor(new Error("x")) })).support, "unsupported");
  assert.equal((await detectOnDeviceDictation({})).support, "unsupported");
  assert.equal((await detectOnDeviceDictation(undefined)).support, "unsupported");
  // A constructor without on-device availability (e.g. cloud-backed) is not used.
  assert.equal((await detectOnDeviceDictation({ SpeechRecognition: function () {} })).support, "unsupported");
});

test("webkit-prefixed (possibly cloud) recognition is never used", async () => {
  const win = { webkitSpeechRecognition: fakeCtor("available") } as unknown as { SpeechRecognition?: unknown };
  assert.equal((await detectOnDeviceDictation(win)).support, "unsupported");
  const src = await readFile("src/lib/lyon-dictation.ts", "utf8");
  assert.doesNotMatch(src.replace(/^\s*\*.*$/gm, ""), /webkitSpeechRecognition/);
  assert.doesNotMatch(src, /fetch\(|MediaRecorder|getUserMedia|localStorage|sessionStorage/);
});

test("permission denied and other errors fall back to keyboard dictation guidance", () => {
  assert.equal(failureFromError("not-allowed"), "permission_denied");
  assert.equal(failureFromError("language-not-supported"), "pack_unavailable");
  assert.equal(failureFromError("network"), "error");
  const fr = dictationMessage("permission_denied", false);
  assert.match(fr, /micro refusé/i);
  assert.match(fr, /dictée du clavier/);
  assert.match(fr, /peut passer par les serveurs du fabricant/);
  assert.match(dictationMessage("unsupported", true), /keyboard's dictation/);
});

test("transcript is appended to the editable draft within the limit, never submitted", () => {
  assert.equal(mergeTranscript("", "  ne refroidit   toujours pas ", 400), "ne refroidit toujours pas");
  assert.equal(mergeTranscript("Client rappelle :", "ne refroidit toujours pas", 400), "Client rappelle : ne refroidit toujours pas");
  assert.equal(mergeTranscript("abc", "", 400), "abc");
  assert.equal(mergeTranscript("x".repeat(398), "yyyy", 400).length, 400);
});

test("a pending pack check is invalidated by a case change or unmount", async () => {
  const session = createDictationSession();
  let resolveAvailability: (v: string) => void = () => {};
  const ctor = function () {} as unknown as { available: () => Promise<string> };
  ctor.available = () => new Promise<string>((r) => (resolveAvailability = r));

  const token = session.begin();
  const pending = detectOnDeviceDictation({ SpeechRecognition: ctor });
  session.invalidate(); // user switches Lyon case (or leaves the view) during the check
  resolveAvailability("available");
  const result = await pending;
  assert.equal(result.support, "on_device");
  assert.equal(session.isCurrent(token), false, "stale attempt must not start the microphone");

  const fresh = session.begin();
  assert.equal(session.isCurrent(fresh), true);
  assert.equal(session.isCurrent(token), false);
});

test("the card checks the session token before starting and on every recognition event", async () => {
  const src = await readFile("src/components/LyonEvidenceCard.tsx", "utf8");
  const start = src.slice(src.indexOf("const startDictation"), src.indexOf("rec.start()"));
  const afterAwait = start.slice(start.indexOf("await detectOnDeviceDictation"));
  assert.match(afterAwait, /if \(!session\.isCurrent\(token\)\) return;/);
  assert.ok(afterAwait.indexOf("isCurrent(token)") < afterAwait.indexOf("new ctor()"));
  assert.match(start, /rec\.onresult = \(event\) => \{\s*if \(cancelledRef\.current \|\| !session\.isCurrent\(token\)\) return;/);
  assert.match(src, /sessionRef\.current\.invalidate\(\);/); // on case change
  assert.match(src, /return \(\) => \{\s*session\.invalidate\(\);/); // on unmount
});
