import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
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
