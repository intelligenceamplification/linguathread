import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { audioContextParts, approvedAudioFor, vocabularySentenceModel } from "../app/audio-pack.ts";

const path = s => new URL(s, import.meta.url);
const web = JSON.parse(readFileSync(path("../public/audio/packs/approved.json")));
const sharedContext = new Set(JSON.parse(readFileSync(path("../app/shared-context-audio-hashes.json"))));
const native = JSON.parse(readFileSync(path("../public/audio/native/library.json")));
const selected = ["de", "al", "Si", "me", "llamo", "café", "hoy", "mudé", "ciudad", "Leía cuando", "varias", "este", "era", "vivía", "veces"];

test("all fifteen explicitly mapped contextual replacements select the same reviewed recording in web and native catalogs", async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  try {
    globalThis.window = undefined;
    globalThis.fetch = async () => ({ ok: true, json: async () => web });
    const webClips = new Map();
    for (const fragment of selected) {
      const clip = await approvedAudioFor(fragment, "es", "Una frase que no se debe elegir.", true);
      assert.ok(clip?.reviewedAt, fragment);
      assert.equal(clip.text, vocabularySentenceModel(fragment, "es"));
      assert.equal(createHash("sha256").update(readFileSync(path("../public" + clip.url))).digest("hex"), clip.sha256);
      webClips.set(fragment, clip);
    }
    globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: native };
    for (const fragment of selected) {
      const clip = await approvedAudioFor(fragment, "es", undefined, true);
      assert.ok(clip?.reviewedAt, fragment);
      assert.equal(clip.sha256, webClips.get(fragment).sha256, fragment);
    }
    assert.equal(vocabularySentenceModel("cafe\u0301", "es"), "¿Quieres tomar un café mañana?");
    assert.equal(vocabularySentenceModel("mudé ciudad", "es"), undefined);
    assert.equal(vocabularySentenceModel("sí", "es"), undefined);
    assert.equal(vocabularySentenceModel("café", "vi"), undefined);
    const testAudio = await approvedAudioFor("Leía cuando sonó el teléfono.", "es");
    assert.equal(testAudio?.text, "Leía cuando sonó el teléfono.");
    // A reviewed exact Writing model is separate from the pinned vocabulary sentence.
    const writingCafe = await approvedAudioFor("café", "es", undefined, false, true);
    assert.equal(writingCafe?.text, "café");
    assert.ok(writingCafe.reviewedAt);
    assert.notEqual(writingCafe.sha256, webClips.get("café").sha256);
  } finally {
    globalThis.window = oldWindow; globalThis.fetch = oldFetch;
  }
});

test("a missing or blocked context never substitutes an older isolated take", async () => {
  const oldWindow = globalThis.window;
  try {
    globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: { approvedAt: "2026-12-08",
      clips: [{ id: "old", language: "es", text: "café", normalizedText: "café", sha256: "old", reviewedAt: "2026-12-01" }],
      blockedAudioSha256: [] } };
    assert.equal(await approvedAudioFor("café", "es", undefined, true), null);
    assert.equal((await approvedAudioFor("café", "es"))?.id, "old");
    const clip = (await Promise.resolve(native.clips.find(x => x.text === "¿Quieres tomar un café mañana?" && x.id.startsWith("dot30-"))));
    globalThis.window.__LINGUATHREAD_NATIVE_AUDIO_PACK__.clips.push(clip);
    globalThis.window.__LINGUATHREAD_NATIVE_AUDIO_PACK__.blockedAudioSha256.push(clip.sha256);
    assert.equal(await approvedAudioFor("café", "es", undefined, true), null);
  } finally { globalThis.window = oldWindow; }
});

test("Names and introductions: Spanish ‘me’ flashcard plays the pinned sentence, not an isolated legacy take", async () => {
  const original = globalThis.window;
  try {
    const answer = "me";
    const lessonSentence = "Me llamo Desmond. Mucho gusto.";
    const expected = "6b0679d2ce032c6bc38ff580566d93a7428c38a2108d4c8d9e01e94e98687ab8";
    assert.match(readFileSync(path("../app/flashcard-round.tsx"), "utf8"), /vocabulary=\{card\.kind === "Vocabulary"\}/);
    assert.ok(web.clips.some(clip => clip.language === "es" && clip.text === answer && !clip.reviewedAt));
    for (const catalog of [web, native]) {
      globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: catalog };
      const clip = await approvedAudioFor(answer, "es", lessonSentence, true);
      assert.equal(clip?.text, "Me llamo Desmond.");
      assert.equal(clip?.sha256, expected);
      assert.notEqual(clip.normalizedText, answer);
    }
  } finally { globalThis.window = original; }
});

test("vocabulary cannot play a reviewed sentence that lacks the exact target", async () => {
  const original = globalThis.window;
  try {
    globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: native };
    const context = "Me mudé de ciudad cuando tenía veinte años.";
    assert.ok(await approvedAudioFor(context, "es"));
    const exact = await approvedAudioFor("mudé ciudad", "es", context, true);
    assert.ok(exact === null || exact.text === "mudé ciudad");
    globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: { ...native, clips: native.clips.filter(c => c.text !== "mudé ciudad") } };
    assert.equal(await approvedAudioFor("mudé ciudad", "es", context, true), null);
  } finally { globalThis.window = original; }
});

test("the full statement highlights only whole matching words, with accents intact", () => {
  assert.deepEqual(audioContextParts("¿Quieres tomar un café mañana?", "cafe\u0301"),
    [{text:"¿Quieres tomar un ",highlight:false},{text:"café",highlight:true},{text:" mañana?",highlight:false}]);
  assert.deepEqual(audioContextParts("Soy de Indiana.", "de").filter(p => p.highlight).map(p => p.text), ["de"]);
  assert.deepEqual(audioContextParts("Me dijo que sí.", "si").filter(p => p.highlight), []);
  assert.deepEqual(audioContextParts("để lời nói không làm tổn thương", "để lời nói").filter(p => p.highlight).map(p => p.text), ["để lời nói"]);
  assert.deepEqual(audioContextParts("Caminamos cerca del centro.", "camin").filter(p => p.highlight), []);
});

test("vetted statement beats a legacy fragment, but preserves a manually reviewed exact take", async () => {
  const original = globalThis.window;
  try {
    const cue = "amable", sentence = "Es una persona muy amable.";
    const contextual = native.clips.find(c => c.text === sentence && c.reviewedAt && sharedContext.has(c.sha256));
    assert.ok(contextual);
    const legacy = { id:"legacy", language:"es", text:cue, normalizedText:cue, sha256:"legacy" };
    const pack = {...native, clips:[legacy, contextual]};
    globalThis.window = { __LINGUATHREAD_NATIVE_AUDIO_PACK__: pack };
    assert.equal((await approvedAudioFor(cue,"es",sentence,true))?.sha256, contextual.sha256);
    assert.equal((await approvedAudioFor(cue,"es"))?.id, "legacy"); // Independent assessment.
    pack.clips[0] = {...legacy,reviewedAt:"2026-12-08"};
    assert.equal((await approvedAudioFor(cue,"es",sentence,true))?.id, "legacy");
    assert.equal((await approvedAudioFor("de","es",undefined,true)), null); // Never switch pinned routes to other clips.
  } finally { globalThis.window = original; }
});

test("the gusto cue uses the approved exact take on both platforms when present, otherwise the reviewed statement", async () => {
  const original = globalThis.window;
  const originalFetch = globalThis.fetch;
  try {
    const statement = "Me llamo Desmond. Mucho gusto.";
    globalThis.window = undefined;
    globalThis.fetch = async () => ({ok:true, json:async () => web});
    const browser = await approvedAudioFor("gusto","es",statement,true);
    globalThis.window = {__LINGUATHREAD_NATIVE_AUDIO_PACK__: native};
    const iphone = await approvedAudioFor("gusto","es",statement,true);
    const approvedExact = web.clips.find(clip => clip.language === "es" && clip.text === "gusto" && clip.preferred && clip.reviewedAt);
    assert.equal(browser?.text, approvedExact ? "gusto" : statement);
    if (approvedExact) assert.equal(browser.sha256, approvedExact.sha256);
    assert.equal(iphone?.sha256, browser.sha256);
    assert.ok(browser.reviewedAt && iphone.reviewedAt);
  } finally { globalThis.window = original; globalThis.fetch = originalFetch; }
});

test("Vietnamese gia uses a highlighted shared sentence only for instructional models", async () => {
  const original = globalThis.window;
  const originalFetch = globalThis.fetch;
  const text = "Gia đình tôi sống gần đây.";
  const sha = "b1f583ab9f5c90cb439538469b10ade3818bd4843b1e127506771bb7ae004ada";
  try {
    assert.deepEqual(audioContextParts(text, "gia").filter(part => part.highlight), [{text:"Gia", highlight:true}]);
    globalThis.window = undefined;
    globalThis.fetch = async () => ({ok:true, json:async () => web});
    assert.equal((await approvedAudioFor("gia", "vi", undefined, true))?.sha256, sha);
    assert.notEqual((await approvedAudioFor("gia", "vi"))?.sha256, sha);
    globalThis.window = {__LINGUATHREAD_NATIVE_AUDIO_PACK__:native};
    assert.equal((await approvedAudioFor("gia", "vi", undefined, true))?.sha256, sha);
    assert.notEqual((await approvedAudioFor("gia", "vi"))?.sha256, sha);
    assert.equal(vocabularySentenceModel("to", "vi"), undefined);
  } finally { globalThis.window = original; globalThis.fetch = originalFetch; }
});

test("English uses reviewed native or web audio, never unreviewed clips or device voices", async () => {
  const original = globalThis.window, originalFetch = globalThis.fetch;
  const {mayUseDeviceVoice} = await import("../app/audio-pack.ts");
  const repairs = ["I would like to understand how this works.", "Could you say that again, please?"];
  const legacyHashes = ["d3630dd81953c0c9f8558401aa619cbf33510f5083ade850a812c4062c723090", "71f11463e82abb8e4f0c6303f4f74215ed48a5b29c455c661ebb2536d18835e2"];
  const fallbackOnly = "An unavailable English fixture";
  const reviewed = native.clips.find(clip => clip.language === "en" && clip.reviewedAt);
  assert.ok(reviewed);
  try {
    globalThis.fetch = async () => ({ok:true, json:async () => web});
    globalThis.window = undefined;
    assert.equal(mayUseDeviceVoice("en"), false);
    for (const [i, text] of repairs.entries()) {
      const actual = await approvedAudioFor(text, "en");
      const expected = native.clips.find(clip => clip.language === "en" && clip.text === text && clip.reviewedAt);
      assert.ok(expected);
      assert.equal(actual?.sha256, expected.sha256);
      assert.notEqual(actual?.sha256, legacyHashes[i]);
      assert.ok(web.blockedAudioSha256.includes(legacyHashes[i]));
      assert.ok(native.blockedAudioSha256.includes(legacyHashes[i]));
    }
    assert.equal(await approvedAudioFor(fallbackOnly, "en"), null);
    globalThis.window = {__LINGUATHREAD_NATIVE_AUDIO_PACK__:{...native,clips:[...native.clips,{id:"legacy-only",language:"en",text:fallbackOnly,normalizedText:fallbackOnly,sha256:"legacy-only"}]}};
    assert.equal(mayUseDeviceVoice("en"), false);
    for (const [i, text] of repairs.entries()) {
      const actual = await approvedAudioFor(text, "en");
      const expected = native.clips.find(clip => clip.language === "en" && clip.text === text && clip.reviewedAt);
      assert.ok(expected);
      assert.equal(actual?.sha256, expected.sha256);
      assert.notEqual(actual?.sha256, legacyHashes[i]);
      assert.ok(web.blockedAudioSha256.includes(legacyHashes[i]));
      assert.ok(native.blockedAudioSha256.includes(legacyHashes[i]));
    }
    assert.equal(await approvedAudioFor(fallbackOnly, "en"), null);
    assert.ok((await approvedAudioFor(reviewed.text, "en"))?.reviewedAt);
  } finally { globalThis.window = original; globalThis.fetch = originalFetch; }
});

test("authored cue can highlight the same consecutive words across a comma, not a sentence boundary", () => {
  assert.deepEqual(audioContextParts("Estoy de acuerdo, pero también depende.", "estoy de acuerdo pero"), [
    { text: "Estoy de acuerdo, pero", highlight: true },
    { text: " también depende.", highlight: false },
  ]);
  assert.equal(audioContextParts("Estoy de acuerdo. Pero también depende.", "estoy de acuerdo pero").some(part => part.highlight), false);
  assert.equal(audioContextParts("Estoy de acuerdo, aunque también depende.", "estoy de acuerdo pero").some(part => part.highlight), false);
  assert.equal(audioContextParts("Tôi đồng ý, nhưng điều đó cũng còn tùy.", "tôi đồng ý nhưng", false).some(part => part.highlight), false);
});
