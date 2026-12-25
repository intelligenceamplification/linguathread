import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url));
const six = new Map([
  ["I am", "es-u1-l1-identity-origin"],
  ["you are", "es-u1-l1-identity-origin"],
  ["from / of", "es-u1-l1-identity-origin"],
  ["myself / to me", "es-u1-l2-names"],
  ["much / very", "es-u1-l2-names"],
  ["pleasure", "es-u1-l2-names"],
]);

test("Build 28 approved assets remain intact; current browser and iOS choices are approved", async () => {
  const web = JSON.parse(await read("../public/audio/packs/approved.json"));
  const native = JSON.parse(await read("../public/audio/native/library.json"));
  const rows = native.clips.filter((c) => c.id.startsWith("dot28-"));
  assert.ok(rows.length >= 19);
  const inventorySource = (await read("../scripts/export-native-audio-inventory.mjs")).toString();
  const lessonPage = (await read("../app/page.tsx")).toString();
  assert.match(inventorySource, /add\('en',word\.english,/);
  assert.match(lessonPage, /language="English" value=\{currentWord\.english\}/);
  for (const [label, lesson] of six) {
    const clip = rows.find((r) => r.language === "en" && r.text === label);
    assert.ok(clip, label);
    assert.ok(native.clips.some(c => c.language === "en" && c.text === label && c.reviewedAt && !native.blockedAudioSha256.includes(c.sha256) && native.lessonAudio[lesson].includes(c.url)), label);
  }
  const { approvedAudioFor } = await import("../app/audio-pack.ts");
  const prevWindow = globalThis.window, prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => web });
    for (const clip of rows) {
      globalThis.window = {};
      const a = await approvedAudioFor(clip.text, clip.language);
      globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: native };
      const b = await approvedAudioFor(clip.text, clip.language);
      // Later explicitly approved replacements may supersede historical takes.
      const historical = web.clips.find(c => c.id === clip.id);
      assert.equal(historical?.sha256, clip.sha256);
      const allowed = native.clips.filter(c => c.language === clip.language && c.normalizedText === clip.normalizedText && c.reviewedAt && !native.blockedAudioSha256.includes(c.sha256));
      const common = allowed.filter(c => web.clips.some(w => w.sha256 === c.sha256 && w.reviewedAt && !web.blockedAudioSha256.includes(w.sha256)));
      assert.ok(common.some(c => c.sha256 === a?.sha256), "Web reviewed current take: " + clip.text);
      assert.ok(common.some(c => c.sha256 === b?.sha256), "Native reviewed current take: " + clip.text);
      const bytes = await read("../public/audio/native/assets/" + clip.file);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), clip.sha256);
    }
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test("web asset paths use the web player instead of the narrower iOS bridge", async () => {
  const button = (await read("../app/listen-button.tsx")).toString();
  assert.match(button, /approved\.url\.startsWith\("linguathread-audio:\/\/pack\/"\) \|\| approved\.url\.startsWith\("\/audio\/packs\/"\)/);
  assert.match(button, /if \(native && useNativeClip\)/);
  assert.match(button, /new Audio\(approved\.url\)/);
});
