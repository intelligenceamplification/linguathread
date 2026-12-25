import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function moduleAt(file, imports = {}, globals = {}) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const cjsModule = { exports: {} };
  vm.runInNewContext(compiled, { module: cjsModule, exports: cjsModule.exports, require: name => { if (!imports[name]) throw new Error(name); return imports[name]; }, Date, Set, Object, crypto, setTimeout, clearTimeout, ...globals });
  return cjsModule.exports;
}
const ids = moduleAt("../app/session-id.ts");
const profiles = moduleAt("../app/language-profile.ts");
const context = moduleAt("../app/live-practice-context.ts", { "./language-profile": profiles });
const lesson = (id, title = id) => ({ id, title, objectiveId: id, level: "A1", unitTitle: "Everyday patterns", skill: "past habits", sentence: { anchor: "I used to wait here.", target: "Solía esperar aquí.", bridge: "Trước đây tôi đợi ở đây." }, grammar: { anchor: { pattern: "used to", explanation: "A past habit." }, target: { pattern: "solía + infinitive", explanation: "An idiomatic past habit." }, bridge: { pattern: "trước đây", explanation: "Past context." } }, vocabulary: Array.from({ length: 10 }, (_, index) => ({ word: `word${index}`, english: `meaning${index}`, vietnamese: `nghĩa${index}` })) });
const profile = profiles.normalizeLanguageProfile({ native: "English", second: "Spanish", additional: ["Vietnamese", "French"], selections: [{ language: "Spanish", status: "active", priority: 0 }, { language: "Vietnamese", status: "active", priority: 1 }, { language: "French", status: "paused", priority: 2 }] });
const evidence = (id, score = 20, language = "Spanish") => ({ objectiveId: id, language, attempts: 2, score, lastPracticedAt: "2026-10-06T12:00:00Z", nextReviewAt: "2026-10-05T12:00:00Z", errorType: "structural", edge: { fromLanguage: "English", toLanguage: language, fromModality: "meaning", toModality: "written", retrievalType: "production" } });
const model = { evidence: { current: evidence("current"), earlier: evidence("earlier"), paused: evidence("paused", 0, "French"), foreignEdge: { ...evidence("current"), edge: { ...evidence("current").edge, fromLanguage: "French" } } }, languages: {}, sessionsCompleted: 42 };

test("capsule uses actual active stack and authored content with meaningful diacritics", () => {
  const capsule = context.practiceCapsule(lesson("current"), profile, model, [lesson("current"), lesson("earlier")], "reverse");
  assert.deepEqual(Array.from(capsule.languages), ["Spanish", "Vietnamese"]);
  assert.equal(capsule.anchor, "English");
  assert.equal(capsule.expressions[1].text, "Solía esperar aquí.");
  assert.equal(capsule.expressions[2].text, "Trước đây tôi đợi ở đây.");
  assert.equal(capsule.vocabulary.length, 6);
  assert.equal(capsule.recent.length, 1);
  assert.equal(capsule.pathways.length, 2);
  assert.equal(capsule.lesson.stage, "reverse");
  assert.ok(!JSON.stringify(capsule).includes("French"));
});

test("capsule bounds history, ignores zero-attempt evidence, and does not mutate learning state", () => {
  const big = { ...model, evidence: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`${i}`, evidence(`lesson${i}`)])) };
  big.evidence.none = { ...evidence("unattempted"), attempts: 0 };
  const snapshot = JSON.stringify(big);
  const course = Array.from({ length: 40 }, (_, i) => lesson(`lesson${i}`));
  const capsule = context.practiceCapsule(lesson("current"), profile, big, course, "reverse");
  assert.equal(capsule.recent.length, 2);
  assert.ok(capsule.pathways.length <= 3);
  assert.equal(JSON.stringify(big), snapshot);
  const prompt = context.livePracticePrompt(capsule);
  assert.ok(prompt.length < 6500);
  assert.match(prompt, /both directions between each pair/);
  assert.match(prompt, /attempt retrieval before supplying answers/);
  assert.doesNotMatch(prompt, /sessionsCompleted|lastPracticedAt|lastFailureAt/);
});

test("changes in lesson and profile immediately change the prepared prompt", () => {
  const one = context.livePracticePrompt(context.practiceCapsule(lesson("current", "Past habits"), profile, model, [], "reverse"));
  const changed = profiles.normalizeLanguageProfile({ native: "Vietnamese", second: "Spanish", additional: [], englishCourseOptIn: true });
  const two = context.livePracticePrompt(context.practiceCapsule(lesson("next", "Introductions"), changed, { evidence: {} }, [], "reverse"));
  assert.notEqual(one, two);
  assert.match(two, /Anchor language: English/);
  assert.match(two, /Current lesson: Introductions/);
  assert.doesNotMatch(two, /Relevant recent material:/);
});

test("web clipboard waits for a successful write and surfaces denial", async () => {
  let copied = "";
  const boundary = moduleAt("../app/live-practice-handoff.ts", { "./session-id": ids }, { window: {}, navigator: { clipboard: { writeText: async text => { copied = text; } } } });
  await boundary.copyPracticeContext("lesson context");
  assert.equal(copied, "lesson context");
  assert.equal(boundary.openNativeChatGPT(), false);
  assert.equal(boundary.chatGPTDestination, "https://chatgpt.com/");
  const denied = moduleAt("../app/live-practice-handoff.ts", { "./session-id": ids }, { window: {}, navigator: { clipboard: { writeText: async () => { throw new Error("denied"); } } } });
  await assert.rejects(denied.copyPracticeContext("context"), /denied/);
});

test("native copy requires acknowledgement; external open carries no prompt", async () => {
  const events = new EventTarget();
  const sent = [];
  const window = { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), webkit: { messageHandlers: { linguathreadPractice: { postMessage: payload => {
    sent.push(payload);
    if (payload.action === "copy") events.dispatchEvent(new CustomEvent("linguathread:practice-copy", { detail: { requestID: payload.requestID, copied: true } }));
  } } } } };
  const boundary = moduleAt("../app/live-practice-handoff.ts", { "./session-id": ids }, { window });
  await boundary.copyPracticeContext("dynamic context");
  assert.equal(sent[0].text, "dynamic context");
  assert.equal(boundary.openNativeChatGPT(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(sent[1])), { action: "openChatGPT" });
});

test("handoff adds no API endpoint, keys, audio permission or duplicate initiation controls", () => {
  const component = readFileSync(new URL("../app/live-practice.tsx", import.meta.url), "utf8");
  const boundary = readFileSync(new URL("../app/live-practice-handoff.ts", import.meta.url), "utf8");
  const native = readFileSync(new URL("../ios/LinguaThread/ContentView.swift", import.meta.url), "utf8");
  assert.equal((component.match(/Start Live Practice/g) || []).length, 1);
  assert.equal((component.match(/>Open ChatGPT /g) || []).length, 1);
  assert.doesNotMatch(component + boundary, /fetch\(|OPENAI_API_KEY|RTCPeerConnection|getUserMedia|WebSocket/);
  assert.equal(existsSync(new URL("../app/api/live-practice/route.ts", import.meta.url)), false);
  assert.match(native, /universalLinksOnly: true/);
  assert.match(native, /UIPasteboard.general.string = fallback/);
  assert.match(native, /message.frameInfo.isMainFrame/);
});


test("one current-lesson handoff wraps every lesson activity without a stage restriction", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.equal((page.match(/<LivePractice /g) || []).length, 1);
  assert.doesNotMatch(page, /stage === [^\n]+&& <LivePractice/);
  const start = page.indexOf("<LivePractice ");
  const end = page.indexOf("</LivePractice>", start);
  for (const stage of ["listening", "transcript", "vocabulary", "recall", "sentence", "grammar", "transform", "mastery", "reverse", "spoken", "complete"]) {
    const activity = page.indexOf(`{stage === "${stage}" &&`, start);
    assert.ok(activity > start && activity < end, `${stage} keeps the same Live Practice entry`);
  }
  assert.match(page.slice(start, end), /prepareContext=\{\(\) => practiceHandoff\(practiceCapsule\(lesson, profile, learnerModel, course, stage\)\)\}/);
});

test("personal native sharing must be acknowledged; ordinary handoff remains the default", async () => {
  const events = new EventTarget();
  let shared = false;
  const window = { __LINGUATHREAD_PERSONAL_PRACTICE_ENABLED__: true, addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), webkit: { messageHandlers: { linguathreadPractice: { postMessage: payload => events.dispatchEvent(new CustomEvent("linguathread:practice-copy", { detail: { requestID: payload.requestID, copied: true, personalPracticeReady: shared } })) } } } };
  const boundary = moduleAt("../app/live-practice-handoff.ts", { "./session-id": ids }, { window });
  assert.equal(await boundary.copyPracticeContext("current lesson"), false);
  shared = true;
  assert.equal(await boundary.copyPracticeContext("next lesson"), true);
  assert.equal(boundary.hasPersonalPracticeConnection(), true);
  const web = moduleAt("../app/live-practice-handoff.ts", { "./session-id": ids }, { window: {}, navigator: { clipboard: { writeText: async () => {} } } });
  assert.equal(await web.copyPracticeContext("context"), false);
  assert.equal(web.hasPersonalPracticeConnection(), false);
});


test("current lesson sync uses only the personal bridge and never overwrites the clipboard", () => {
  const sent = [];
  const window = { __LINGUATHREAD_PERSONAL_PRACTICE_ENABLED__: true, webkit: { messageHandlers: { linguathreadPractice: { postMessage: value => sent.push(value) } } } };
  const boundary = moduleAt("../app/live-practice-handoff.ts", { "./session-id": ids }, { window });
  boundary.syncPracticeContext("Current lesson: One");
  boundary.syncPracticeContext("Current lesson: Two");
  boundary.syncPracticeContext(" ");
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [{ action: "sync", text: "Current lesson: One" }, { action: "sync", text: "Current lesson: Two" }]);
  window.__LINGUATHREAD_PERSONAL_PRACTICE_ENABLED__ = false;
  boundary.syncPracticeContext("Do not share");
  assert.equal(sent.length, 2);
});

test("native Site writes stay ordered even when a caller stops waiting, and recover after rejection", async () => {
  const swift = readFileSync(new URL('../ios/LinguaThread/ContentView.swift', import.meta.url), 'utf8');
  const script = swift.match(/browser\.callAsyncJavaScript\("""([\s\S]*?)""", arguments: \["capsule": capsule\]/)?.[1];
  assert.ok(script, 'Test the actual native Site write queue');
  // Share the same page across calls, just as WKWebView does.
  let release;
  const writes = [];
  const window = { saveNuevoFlowPractice: async capsule => {
    if (capsule === 'old') await new Promise(resolve => { release = resolve; });
    if (capsule === 'rejected') throw new Error('offline');
    writes.push(capsule); return true;
  } };
  const save = vm.runInNewContext(`(async function(capsule) { ${script} })`, { window });
  const old = save('old');
  await new Promise(resolve => setImmediate(resolve));
  const newer = save('new'); // The old native caller may have timed out already.
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, []);
  release();
  assert.equal(await old, true);
  assert.equal(await newer, true);
  assert.deepEqual(writes, ['old', 'new']);
  await assert.rejects(save('rejected'), /offline/);
  assert.equal(await save('latest'), true);
  assert.deepEqual(writes, ['old', 'new', 'latest']);
  delete window.saveNuevoFlowPractice;
  window.saveLinguaThreadPractice = async capsule => { writes.push(capsule); return true; };
  assert.equal(await save('legacy'), true);
  assert.equal(writes.at(-1), 'legacy');
});


test("handoff keeps full plugin context separate from the exact personal copy and compact fallback", async () => {
  const capsule = { anchor: "English", languages: ["Spanish", "Vietnamese"], lesson: { title: "A conditional choice" }, expressions: [{ language: "English", text: "We could postpone." }, { language: "Spanish", text: "Podríamos aplazar." }, { language: "Vietnamese", text: "Chúng ta có thể hoãn." }], structures: [], vocabulary: [], recent: [], pathways: [] };
  const handoff = context.practiceHandoff(capsule);
  assert.equal(handoff.personal, "Load my current lesson with Nuevo Flow Personal Practice. Give me one English cue at a time. Wait for my Spanish, then my Vietnamese, before revealing the answers. Correct briefly and let me retry. On request, unpack the exact phrase in context. Have me rebuild the sentence aloud, then recall it later. Start now.");
  assert.match(handoff.full, /Current structures:/);
  assert.match(handoff.fallback, /A conditional choice\nEnglish: We could postpone\.\nSpanish: Podríamos aplazar\.\nVietnamese: Chúng ta có thể hoãn\./);
  assert.doesNotMatch(handoff.fallback, /Personal Practice|Current structures|Relevant recent material/);
  let copied;
  const web = moduleAt("../app/live-practice-handoff.ts", { "./session-id": ids }, { window: {}, navigator: { clipboard: { writeText: async value => { copied = value; } } } });
  await web.copyPracticeContext(handoff.full, handoff);
  assert.equal(copied, handoff.fallback);
  const swift = readFileSync(new URL("../ios/LinguaThread/ContentView.swift", import.meta.url), "utf8");
  assert.match(swift, /personalPractice\?\.save\(text\)/);
  assert.match(swift, /if shared, let personal, stillOwnsClipboard \{\s+UIPasteboard\.general\.string = personal/);
});


test("Spanish-only handoff does not ask for Vietnamese", () => {
 const single=profiles.normalizeLanguageProfile({native:"English",second:"Spanish",additional:[]});
 const capsule=context.practiceCapsule(lesson("current"),single,model,[lesson("current")],"listening");
 assert.deepEqual(Array.from(capsule.languages),["Spanish"]);
 assert.equal(capsule.anchor,"English");
 const handoff=context.practiceHandoff(capsule);
 assert.doesNotMatch(handoff.full+handoff.personal+handoff.fallback,/Vietnamese/);
 assert.match(handoff.personal,/one English cue/);
});
