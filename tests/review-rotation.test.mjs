import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import ts from "typescript";

const cache = new Map();
async function load(file) {
  const source = await readFile(new URL(`../app/${file}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, name =>
    cache.has(name.slice(2)) ? cache.get(name.slice(2)) : createRequire(import.meta.url)(name));
  cache.set(file, mod.exports);
  return mod.exports;
}
const engine = await load("learning-engine");
const reinforce = await load("reinforcement");
const rotation = await load("review-rotation");
const { checkedReviewTask, emptyLearnerModel, recordEvidence, edgeEvidenceKey, reviewTasks, reviewQueue } = engine;
const { listeningReviewQueue, flashcardQueue, planMixedFlashcards, planFlashcards } = reinforce;
const { emptyReviewRotation, noteReviewExposure, readReviewRotation, orderByReviewExposure, planPlayableReview, planReviewItems, wasReviewFinished } = rotation;
const now = new Date("2026-12-19T19:00:00Z");
const earlier = new Date("2026-12-18T17:00:00Z");
const langs = ["Spanish", "Vietnamese"];
const produce = { fromLanguage: "English", toLanguage: "Spanish", fromModality: "meaning", toModality: "written", retrievalType: "production" };
const recognize = { fromLanguage: "Spanish", toLanguage: "English", fromModality: "audio", toModality: "meaning", retrievalType: "recognition" };
const late = (minutes) => new Date(now.getTime() + minutes * 60_000);

function lesson(index) {
  const id = `lesson-${index}`;
  const sentence = { anchor: `English statement ${index}.`, target: `Enunciado español ${index}.`, bridge: `Câu tiếng Việt ${index}.` };
  return {
    id, objectiveId: `objective-${index}`, sentence, title: id, level: "A2", unit: 2, skill: "Example",
    mastery: { prompt: sentence.anchor, answer: sentence.target, accepted: [sentence.target] },
    bridgeMastery: { answer: sentence.bridge, accepted: [sentence.bridge] },
    grammar: { focus: "Pattern", insight: "Meaning" },
    vocabulary: Array.from({ length: 8 }, (_, offset) => ({ english: `Word ${index}+${offset}`, word: `Palabra ${index}+${offset}`, vietnamese: `Từ ${index}+${offset}` })),
  };
}
const course = Array.from({ length: 18 }, (_, index) => lesson(index));
const completed = course.map(item => item.id);

test("listening queues exactly the skill a correct audio tile response records, without changing legacy recognition", () => {
  const example = course[0];
  const initial = recordEvidence(emptyLearnerModel(), example.objectiveId, "Spanish", false, false, earlier, recognize);
  const item = listeningReviewQueue([example], initial, completed, langs, now).find(item => item.evidence.language === "Spanish");
  const [task] = reviewTasks(item, langs);
  assert.equal(task.prompt, example.sentence.target);
  const checked = checkedReviewTask(task, false);
  assert.deepEqual(checked.edge, item.evidence.edge);
  assert.equal(checked.language, "Spanish");
  const next = recordEvidence(initial, example.objectiveId, checked.language, true, false, now, checked.edge);
  assert.equal(next.evidence[edgeEvidenceKey(example.objectiveId, recognize)], initial.evidence[edgeEvidenceKey(example.objectiveId, recognize)]);
  assert.deepEqual(listeningReviewQueue([example], next, completed, langs, late(20)).map(i => i.evidence.language), ["Vietnamese"]);
  assert.equal(listeningReviewQueue([example], next, completed, langs, late(25 * 60)).length, 2);
  const fallback = checkedReviewTask(task, true);
  assert.equal(fallback.edge.fromModality, "written");
  assert.equal(fallback.edge.toLanguage, "English");
  const textOnly = recordEvidence(initial, example.objectiveId, fallback.language, true, true, now, fallback.edge);
  assert.equal(textOnly.evidence[edgeEvidenceKey(example.objectiveId, checked.edge)], undefined);
});

test("reviewed audio from later lessons stays visible when the first twelve prompts have no clip", async () => {
  const candidates = listeningReviewQueue(course, emptyLearnerModel(), completed, langs, now);
  const first = new Set(candidates.slice(0, 12));
  const result = await planPlayableReview(candidates, emptyReviewRotation(), async item => !first.has(item), 12, now.getTime());
  assert.equal(result.length, 12);
  assert.ok(result.every(item => !first.has(item)));
  assert.equal(new Set(result.map(item => item.lesson.id)).size, 12);
});

test("finishing Strengthen survives reopening without changing the original skill or permanently hiding it", () => {
  const initial = course.reduce((model, example) => recordEvidence(model, example.objectiveId, "Spanish", false, false, earlier, produce), emptyLearnerModel());
  const candidates = reviewQueue(course, initial, langs, now, true);
  const finished = candidates[0];
  // A guided check records reconstruction, not production; this must still rotate the original queue.
  const [task] = reviewTasks(finished, langs);
  assert.equal(checkedReviewTask(task, false).edge.retrievalType, "reconstruction");
  const saved = readReviewRotation(JSON.parse(JSON.stringify(noteReviewExposure(emptyReviewRotation(), finished.lesson, finished, now.getTime()))), late(20).getTime());
  const rotated = planReviewItems(candidates, saved, 12, true, late(20).getTime());
  assert.equal(rotated.length, 12);
  assert.ok(rotated.every(item => item.lesson.id !== finished.lesson.id));
  assert.ok(wasReviewFinished(finished, saved, late(20).getTime()));
  assert.ok(!wasReviewFinished(finished, saved, late(24 * 60 + 1).getTime()));
  const newFailure = { ...finished, evidence: { ...finished.evidence, lastPracticedAt: late(2).toISOString() } };
  assert.ok(!wasReviewFinished(newFailure, saved, late(20).getTime()));
});

test("Flashcards use six different lessons if possible; language siblings and repeated thoughts do not fill a set", () => {
  const queue = flashcardQueue(course.slice(0, 8), emptyLearnerModel(), completed, langs, now);
  assert.equal(new Set(planFlashcards(queue, 6).map(card => card.lesson.id)).size, 1);
  const set = planMixedFlashcards(queue, 6);
  assert.equal(new Set(set.map(card => card.lesson.id)).size, 6);
  const onlyOne = planMixedFlashcards(queue.filter(card => card.lesson === set[0].lesson), 6);
  assert.equal(onlyOne.length, 6);
  assert.equal(new Set(onlyOne.map(card => card.thoughtKey)).size, 6);
  const duplicate = { ...course[0], id: "other-lesson", objectiveId: "other-objective" };
  const expressions = flashcardQueue([duplicate, course[0]], emptyLearnerModel(), [duplicate.id, course[0].id], langs, now).filter(card => card.kind === "Expression");
  assert.equal(planMixedFlashcards(expressions, 6).length, 1);
});

test("a recently rated flashcard lesson rotates out of the next Listening and Strengthen recommendations", async () => {
  const initial = course.reduce((model, example) => recordEvidence(model, example.objectiveId, "Spanish", false, false, earlier, produce), emptyLearnerModel());
  const [first] = reviewQueue(course, initial, langs, now, true);
  const saved = noteReviewExposure(emptyReviewRotation(), first.lesson, undefined, now.getTime());
  assert.notEqual(planReviewItems(reviewQueue(course, initial, langs, now, true), saved, 1, true, late(1).getTime())[0].lesson.id, first.lesson.id);
  const listening = listeningReviewQueue(course, initial, completed, langs, late(1));
  assert.notEqual((await planPlayableReview(listening, saved, async () => true, 1, late(1).getTime()))[0].lesson.id, first.lesson.id);
  const cards = flashcardQueue([first.lesson, course[1]], emptyLearnerModel(), [course[1].id, first.lesson.id], langs, late(1));
  assert.equal(orderByReviewExposure(cards, saved, late(1).getTime())[0].lesson.id, course[1].id);
});
