import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const dependencies = new Map();
async function load(name) {
  if (dependencies.has(name)) return dependencies.get(name);
  const file = new URL(`../app/${name}.ts`, import.meta.url);
  const source = await readFile(file, "utf8");
  const options = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 };
  const compiled = ts.transpileModule(source, { compilerOptions: options }).outputText;
  const imports = new Map();
  for (const [, specifier] of compiled.matchAll(/require\("\.\/(.*?)"\)/g)) {
    imports.set(`./${specifier}`, await load(specifier));
  }
  const evaluatedModule = { exports: {} };
  const localRequire = createRequire(file);
  const evaluate = vm.runInThisContext(`(function(module, exports, require) { ${compiled}\n})`);
  evaluate(evaluatedModule, evaluatedModule.exports, (specifier) => imports.get(specifier) ?? localRequire(specifier));
  dependencies.set(name, evaluatedModule.exports);
  return evaluatedModule.exports;
}

const { buildXRayAnalysis, xrayRecall } = await load("xray-analysis");
const { xrayLanguages, xrayWordMatches, languageSentence } = await load("lesson-tools");
const { curriculum, sentenceAnatomyForLesson } = await load("curriculum");

const languages = ["Spanish", "English", "Vietnamese"];
const reference = {
  ...curriculum[0],
  id: "b1-u26-2-adding-qualification-lesson",
  sentence: {
    target: "Estoy de acuerdo en general, aunque la propuesta todavía necesita algunos cambios.",
    anchor: "I agree in general, although the proposal still needs some changes.",
    bridge: "Nhìn chung tôi đồng ý, mặc dù đề xuất vẫn cần một vài thay đổi.",
    note: "",
  },
};

test("aligns the concessive clauses and semantic units in each language's own order", () => {
  const spanish = buildXRayAnalysis(reference, "Spanish", languages);
  const vietnamese = buildXRayAnalysis(reference, "Vietnamese", languages);
  assert.deepEqual(spanish.clauses.map((clause) => clause.label), ["Overall agreement", "Concession", "Remaining concern"]);
  assert.deepEqual(spanish.units.map(({ role }) => role), ["verb", "modifier", "connector", "subject", "verb", "complement"]);
  assert.deepEqual(vietnamese.units.map(({ text }) => text), ["Nhìn chung", "tôi đồng ý", "mặc dù", "đề xuất", "vẫn cần", "một vài thay đổi"]);
  const concession = vietnamese.units.find((unit) => unit.role === "connector");
  assert.deepEqual(concession.forms, { Spanish: "aunque", English: "although", Vietnamese: "mặc dù" });
  assert.match(concession.languageNotes.Spanish, /present indicative/);
  assert.match(concession.languageNotes.Spanish, /hypothetical or as background/);
});

test("uses active languages for comparisons and recall, and never mixes a partial transfer with the original", () => {
  const active = xrayLanguages(reference, false);
  const { units, editorial } = buildXRayAnalysis(reference, "Spanish", active);
  assert.ok(units.every((unit) => !("Vietnamese" in unit.forms)));
  const rounds = xrayRecall(reference, active, editorial.transfer.forms);
  assert.equal(rounds.length, 2);
  assert.equal(rounds[0].prompt, rounds[1].answer);
  assert.equal(rounds[0].answer, rounds[1].prompt);
  assert.equal(rounds[1].prompt, "Although I agree, I still need more time.");
  assert.equal(xrayRecall(reference, active, { English: "A new sentence." })[1].prompt, reference.sentence.anchor);
  assert.equal(xrayRecall(reference, languages, editorial.transfer.forms).length, 6);
});

test("accepts published Vietnamese annotations keyed with accents", async () => {
  const { analyzeXRayScope, xrayScopes } = await load("lesson-tools");
  const entry = { meaning: "continuing necessity", baseForm: "vẫn cần", syntacticRole: "marks continuing necessity",
    morphology: "vẫn modifies cần", partOfSpeech: "Verb phrase", contrast: "still needs", usage: "state a remaining need" };
  const lesson = { ...reference, xray: { Vietnamese: { units: { "vẫn cần": entry } } } };
  const scope = xrayScopes(lesson, "Vietnamese").find((item) => item.text === "vẫn cần");
  assert.ok(scope);
  assert.equal(analyzeXRayScope(lesson, scope).directMeaning, entry.meaning);
});

test("covers every sentence token and constrains alignment to actual wording across the curriculum", async () => {
  const snapshot = process.env.XRAY_CURRICULUM_SNAPSHOT;
  const lessons = snapshot ? JSON.parse(await readFile(snapshot, "utf8")).lessons : curriculum;
  for (const lesson of lessons) {
    const model = sentenceAnatomyForLesson(lesson);
    for (const language of languages) {
      const sentence = languageSentence(lesson, language);
      const words = xrayWordMatches(sentence).map((token) => token[0]);
      const { units } = buildXRayAnalysis(lesson, language, languages, model);
      assert.deepEqual(units.flatMap((unit) => xrayWordMatches(unit.text).map((token) => token[0])), words, `${lesson.id} ${language}`);
      for (const unit of units) {
        for (const [name, form] of Object.entries(unit.forms)) {
          assert.ok(languageSentence(lesson, name).includes(form), `${lesson.id} ${name} ${form}`);
        }
      }
    }
  }
});

const intentionId = "a2-u17-4-a-learning-intention-lesson";
const purpose = {
  ...curriculum[0], id: intentionId,
  sentence: {
    target: "Practico cada día para que las palabras salgan con naturalidad.",
    bridge: "Tôi luyện tập mỗi ngày để lời nói trở nên tự nhiên.",
    anchor: "I practice every day so the words come naturally.", note: "",
  },
};

test("X-ray inspects an exact Vietnamese selection across two grammatical units", async () => {
  const { inspectXRayRange } = await load("xray-focus");
  const snapshot = process.env.XRAY_CURRICULUM_SNAPSHOT;
  const lesson = snapshot ? JSON.parse(await readFile(snapshot, "utf8")).lessons.find(l => l.id === intentionId) : purpose;
  const baseline = buildXRayAnalysis(lesson, "Vietnamese", languages);
  assert.ok(!baseline.scopes.some(item => item.text === "để lời nói"));
  const exact = inspectXRayRange(lesson, "Vietnamese", languages, { start: 5, end: 8 });
  assert.equal(exact.text, "để lời nói");
  assert.deepEqual(exact.parts.map(part => part.text), ["để", "lời nói"]);
  assert.equal(exact.forms.Spanish, "para que las palabras");
  assert.match(exact.explanation, /purpose connector \+ subject/);
  assert.match(exact.parts[1].explanation, /nói means to speak/);
  assert.deepEqual(exact.uncovered, []);
  const word = inspectXRayRange(lesson, "Vietnamese", languages, { start: 5, end: 6 });
  assert.equal(word.parts[0].forms.Spanish, "para que");
  const whole = inspectXRayRange(lesson, "Vietnamese", languages, { start: 5, end: 12 });
  assert.equal(whole.text, "để lời nói trở nên tự nhiên");
  assert.match(whole.explanation, /subjunctive salgan/);
  const neighboring = inspectXRayRange(lesson, "Vietnamese", languages, { start: 6, end: 10 });
  assert.deepEqual(neighboring.parts.map(part => part.text), ["lời nói", "trở nên"]);
  const inactive = inspectXRayRange(lesson, "Vietnamese", ["Vietnamese", "English"], { start: 5, end: 8 });
  assert.ok(!("Spanish" in inactive.forms));
  assert.ok(inactive.parts.every(part => !("Spanish" in part.forms)));
  const single = inspectXRayRange(lesson, "Vietnamese", languages, { start: 7, end: 8 });
  assert.match(single.parts[0].explanation, /not the main verb/);
  const unsupported = inspectXRayRange({ ...lesson, id: "no-note", xray: undefined }, "Vietnamese", languages, { start: 7, end: 8 });
  assert.deepEqual(unsupported.uncovered, ["nói"]);
  assert.equal(inspectXRayRange(lesson, "Vietnamese", languages, { start: 0, end: 99 }), null);
});

test("X-ray combines checked components for a new selection without making up a translation", async () => {
  const { inspectXRayRange } = await load("xray-focus");
  const result = inspectXRayRange(reference, "Vietnamese", languages, { start: 5, end: 9 });
  assert.equal(result.text, "mặc dù đề xuất");
  assert.deepEqual(result.parts.map(part => part.text), ["mặc dù", "đề xuất"]);
  assert.equal(result.parts[0].forms.Spanish, "aunque");
  assert.equal(result.parts[1].forms.Spanish, "la propuesta");
  assert.deepEqual(result.forms, {});
});
