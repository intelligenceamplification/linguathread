import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Next resolves extensionless TypeScript imports; mirror that for this Node test.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (error.code !== "ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".") || !context.parentURL?.includes("/app/")) throw error;
      return nextResolve(`${specifier}.ts`, context);
    }
  },
});

const { curriculum, normalizeAnswer } = await import("../app/curriculum.ts");
const lesson = curriculum.find(({ id }) => id === "es-u1-l1-identity-origin");

test("soy recall accepts the full English meaning and requires the subject", () => {
  assert.ok(lesson);
  const expected = lesson.recall.accepted.map(normalizeAnswer);
  for (const answer of ["I am", "I'm", "I’m"]) {
    assert.ok(expected.includes(normalizeAnswer(answer)), answer);
  }
  for (const answer of ["am", "I", "you are"]) {
    assert.ok(!expected.includes(normalizeAnswer(answer)), answer);
  }
});

test("soy retry cue points to the missing subject without revealing the model", () => {
  assert.match(lesson.recall.hint, /English subject/i);
  assert.doesNotMatch(lesson.recall.hint, /\bI am\b|I['’]m/i);
  assert.equal(lesson.recall.partial.answer, "am");
  assert.equal(lesson.recall.partial.hint, "You have the verb. Who is speaking?");
  assert.doesNotMatch(lesson.recall.partial.hint, /\bI am\b|I['’]m/i);
  assert.equal(lesson.recall.rescue.answer, "I am");
});
