import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url));
test("Build 29 chooses the same reviewed files in browser and iOS catalogs", async () => {
  const web = JSON.parse(await read("../public/audio/packs/approved.json"));
  const native = JSON.parse(await read("../public/audio/native/library.json"));
  const rows = native.clips.filter((c) => c.id.startsWith("dot29-"));
  assert.equal(rows.length, 50);
  assert.equal(web.packVersion, "approved-build29-20261206");
  assert.equal(native.packVersion, web.packVersion);
  assert.equal(new Set(rows.map(c => c.sha256)).size, 50);
  const inventorySource = (await read("../scripts/export-native-audio-inventory.mjs")).toString();
  const lessonPage = (await read("../app/page.tsx")).toString();
  assert.match(inventorySource, /add\('en',word\.english,/);
  assert.match(lessonPage, /language="English" value=\{currentWord\.english\}/);
  const { approvedAudioFor } = await import("../app/audio-pack.ts");
  const prevWindow = globalThis.window, prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => web });
    for (const clip of rows) {
      globalThis.window = {};
      const a = await approvedAudioFor(clip.text, clip.language);
      globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: native };
      const b = await approvedAudioFor(clip.text, clip.language);
      assert.equal(a?.sha256, clip.sha256, clip.text);
      assert.equal(b?.sha256, clip.sha256, clip.text);
      assert.equal(a?.url, "/audio/native/assets/" + clip.file);
      assert.equal(b?.url, "linguathread-audio://pack/" + clip.file);
      const bytes = await read("../public/audio/native/assets/" + clip.file);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), clip.sha256);
    }
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});
