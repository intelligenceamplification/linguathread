import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { approvedAudioFor, audioContextParts, vocabularyContextFocus, vocabularyNeedsReviewedAudio } from "../app/audio-pack.ts";

const read = (name) => readFileSync(new URL(name, import.meta.url));
const web = JSON.parse(read("../public/audio/packs/approved.json"));
const native = JSON.parse(read("../public/audio/native/library.json"));
// The first launch may also have a bundled seed in addition to its shared library.
const seed = JSON.parse(read("../ios/LinguaThread/NativeAudio/manifest.json"));
const contexts = [
  ["I", "en", "I am from Indiana.", "I"],
  ["you", "en", "Can you speak more slowly?", "you"],
  ["bạn", "vi", "bạn", "bạn"],
  ["mình / tôi", "vi", "Mình đến từ Indiana.", "Mình"],
];

test("first-lesson contextual cues select identical reviewed hashes on web and native", async () => {
  const { window, fetch } = globalThis;
  try {
    globalThis.window = undefined;
    globalThis.fetch = async () => ({ ok: true, json: async () => web });
    const assertModel = (clip, cue, language, sentence, highlight) => {
      assert.ok(clip?.reviewedAt, cue);
      assert.equal(clip.text, sentence);
      assert.deepEqual(audioContextParts(clip.text, vocabularyContextFocus(cue, language)).filter(p => p.highlight).map(p => p.text), [highlight]);
    };
    const browser = [];
    for (const [cue, language, sentence, highlight] of contexts) {
      const clip = await approvedAudioFor(cue, language, undefined, true);
      assertModel(clip, cue, language, sentence, highlight);
      assert.equal(createHash("sha256").update(read("../public" + clip.url)).digest("hex"), clip.sha256);
      browser.push(clip.sha256);
    }
    const combined = await approvedAudioFor("mình là / tôi là", "vi", undefined, true);
    assert.equal(combined?.sha256, "cc333b8067901653af38ceb86351c91e436a5b9cc771065e8a7215d3b29d638a");
    assert.ok(combined?.reviewedAt);
    assert.equal((await approvedAudioFor("I", "en"))?.text, "I", "the vocabulary fix does not affect non-vocabulary audio");
    assert.equal(await approvedAudioFor("you", "en"), null, "isolated listening must not use contextual audio");
    assert.equal((await approvedAudioFor("mình là / tôi là", "vi"))?.sha256, combined.sha256, "a later explicitly approved take supersedes the old one");
    const card3 = [["I am", "en", "2de3aabf51c7d289210677d77c4ccf181e070e489ce7fde7cc994cf682e0ef40"], ["mình là", "vi", "c7a3783f6b6633835ec8c06720acea58022304573cc338e6f4aa2e3f3cc29d0d"], ["tôi là", "vi", "42b82d77593f259e24639bdd50bd3eed2caebcd2477a6a58d315a15d96a0ccb1"]];
    for (const [cue, language, hash] of card3) {
      const clip = await approvedAudioFor(cue, language, undefined, true);
      assert.equal(clip?.sha256, hash);
      assert.equal(createHash("sha256").update(read("../public" + clip.url)).digest("hex"), hash);
    }
    globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: { ...native, clips: [...seed.clips, ...native.clips] } };
    for (const [index, [cue, language, sentence, highlight]] of contexts.entries()) {
      const clip = await approvedAudioFor(cue, language, undefined, true);
      assertModel(clip, cue, language, sentence, highlight);
      assert.equal(clip.sha256, browser[index]);
    }
    for (const [cue, language, hash] of card3) assert.equal((await approvedAudioFor(cue, language, undefined, true))?.sha256, hash);
    for (const [cue, language] of [ ["yo", "es"], ["tú", "es"], ["soy", "es"]]) {
      assert.equal((await approvedAudioFor(cue, language, undefined, true))?.text, cue);
      assert.ok((await approvedAudioFor(cue, language, undefined, true))?.reviewedAt);
    }
    assert.equal((await approvedAudioFor("mình là / tôi là", "vi", "Mình đến từ Indiana.", true))?.sha256, combined.sha256);
    assert.ok(vocabularyNeedsReviewedAudio("mình là / tôi là", "vi"));
  } finally { Object.assign(globalThis, { window, fetch }); }
});

test("a reviewed exact take wins, and blocked contextual audio does not fall through to unreviewed speech", async () => {
  const { window } = globalThis;
  try {
    const context = native.clips.find(c => c.text === "Bạn có thể nói chậm hơn không?" && c.reviewedAt);
    const old = { id: "old", text: "bạn", normalizedText: "bạn", sha256: "old", language: "vi" };
    const fresh = { ...old, id: "fresh", sha256: "fresh", reviewedAt: native.approvedAt };
    globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: { ...native, clips: [context, old, fresh] } };
    assert.equal((await approvedAudioFor("bạn", "vi", undefined, true))?.id, "fresh");
    globalThis.window.__LINGUATHREAD_NATIVE_AUDIO_PACK__ = { ...native, clips: [context, old], blockedAudioSha256: [context.sha256] };
    assert.equal(await approvedAudioFor("bạn", "vi", undefined, true), null);
  } finally { globalThis.window = window; }
});

test("reviewed-only Writing audio never selects an old unreviewed or missing Vietnamese clip", async () => {
 const { window } = globalThis;
 try {
  const old = { id: "old", text: "ma", normalizedText: "ma", sha256: "old", language: "vi" };
  const current = native.clips.find(c => c.text === "mà" && c.reviewedAt);
  globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: { ...native, clips: [old, current] } };
  assert.equal((await approvedAudioFor("ma", "vi"))?.id, "old");
  assert.equal(await approvedAudioFor("ma", "vi", undefined, false, true), null);
  assert.equal(await approvedAudioFor("má", "vi", undefined, false, true), null);
  assert.equal((await approvedAudioFor("mà", "vi", undefined, false, true))?.sha256, current.sha256);
 } finally { globalThis.window = window; }
});
