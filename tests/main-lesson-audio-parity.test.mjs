import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { approvedAudioFor } from "../app/audio-pack.ts";

const texts = [
  "Practico cada día para que las palabras salgan con naturalidad.",
  "Siento haberte hablado de esa manera.",
  "No quería hacerte sentir ignorado.",
  "Necesito que me escuches antes de responder.",
  "Podemos intentarlo de nuevo con más calma.",
];
const file = path => readFile(new URL(`../${path}`, import.meta.url));
test("five A2 main sentences use the two existing native recordings in the web player", async () => {
  const web = JSON.parse(await file("public/audio/packs/approved.json"));
  const native = JSON.parse(await file("public/audio/native/library.json"));
  const seed = JSON.parse(await file("ios/LinguaThread/NativeAudio/manifest.json"));
  const original = [globalThis.window,globalThis.fetch,Math.random];
  try {
    globalThis.fetch = async () => ({ok:true,json:async()=>web});
    for (const text of texts) {
      const voices = new Set();
      const pair = web.clips.filter(c => c.language === "es" && c.normalizedText === text);
      assert.deepEqual(pair.map(c => c.voice).sort(), ["female","male"]);
      for (const random of [0,0.999]) {
        Math.random=()=>random;
        globalThis.window={};
        const browser = await approvedAudioFor(text,"es");
        assert.ok(browser);
        voices.add(browser.voice);
        if (browser.legacyVoiceReplacement) assert.equal(browser.qualityCheck, "human-text-pace-clarity");
        assert.equal(browser.url,`/audio/native/assets/${browser.file}`);
        const source = native.clips.find(c=>c.sha256===browser.sha256);
        assert.ok(source);
        assert.deepEqual(browser,{...source,url:browser.url});
        assert.ok(seed.clips.some(c=>c.sha256===browser.sha256));
        const bytes = await file("public"+browser.url);
        assert.equal(createHash("sha256").update(bytes).digest("hex"),browser.sha256);
      }
      assert.deepEqual([...voices].sort(), ["female", "male"]);
    }
  } finally { [globalThis.window,globalThis.fetch,Math.random]=original; }
});
