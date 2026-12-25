import type { LessonDefinition } from "./curriculum";

export const minimumVocabularyItems = 3;
export const communicationCourseId = "english-spanish-vietnamese";
export const publishedLessonsPerLevel = 48;
export const publishedLevels = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);
const accepted = (value: unknown) => strings(value) && value.length > 0;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const fields = (value: unknown, keys: string[]) => record(value) && keys.every(key => text(value[key]));
const exercise = (value: unknown, keys: string[]) => record(value) && fields(value, keys) && accepted(value.accepted);
const grammarLayer = (value: unknown) => fields(value, ["pattern", "explanation"]);

// Validate the expanded (delivered) contract, not the number of authored
// annotations. The same contract is used after correction on server and client.
export function isDeliveredLesson(value: unknown): value is LessonDefinition {
  if (!record(value) || !fields(value, ["id", "title", "unitTitle", "skill", "completion"])) return false;
  const lesson = value;
  if (!publishedLevels.includes(lesson.level as typeof publishedLevels[number]) ||
      !Number.isInteger(lesson.unit) || !Number.isInteger(lesson.lesson) ||
      (lesson.unit as number) < 1 || (lesson.lesson as number) < 1 ||
      (lesson.objectiveId !== undefined && !text(lesson.objectiveId)) ||
      (lesson.prerequisites !== undefined && !strings(lesson.prerequisites))) return false;
  if (!Array.isArray(lesson.vocabulary) || lesson.vocabulary.length < minimumVocabularyItems ||
      !lesson.vocabulary.every(word => fields(word, ["word", "english", "vietnamese", "note"]))) return false;
  if (!fields(lesson.sentence, ["target", "anchor", "bridge", "note"]) ||
      !exercise(lesson.recall, ["prompt", "instruction", "correct", "hint"]) ||
      !record(lesson.recall) || !fields(lesson.recall.rescue, ["answer"]) ||
      (lesson.recall.partial !== undefined && !fields(lesson.recall.partial, ["answer", "hint"]))) return false;
  if (!record(lesson.grammar) || !fields(lesson.grammar, ["focus", "insight", "summary"]) ||
      !["target", "anchor", "bridge"].every(key => grammarLayer((lesson.grammar as Record<string, unknown>)[key])) ||
      !Array.isArray(lesson.grammar.deep) ||
      !lesson.grammar.deep.every(item => fields(item, ["title", "principle", "explanation"]))) return false;
  return exercise(lesson.transform, ["language", "prompt", "bridgeReminder", "answer", "hint"]) &&
      exercise(lesson.mastery, ["prompt", "instruction", "answer", "hint"]) &&
      exercise(lesson.bridgeMastery, ["prompt", "instruction", "answer", "hint"]);
}

export function isDeliveredCourse(value: unknown): value is LessonDefinition[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isDeliveredLesson)) return false;
  const ids = new Set<string>(), objectives = new Set<string>(), slots = new Set<string>();
  for (const lesson of value) {
    const slot = [lesson.level, lesson.unit, lesson.lesson].join(":");
    const objective = lesson.objectiveId || lesson.id;
    if (ids.has(lesson.id) || objectives.has(objective) || slots.has(slot)) return false;
    ids.add(lesson.id); objectives.add(objective); slots.add(slot);
  }
  return true;
}

export function isCompletePublishedCourse(lessons: LessonDefinition[]): boolean {
  if (lessons.length !== publishedLessonsPerLevel * publishedLevels.length) return false;
  // Current curriculum map: 12 units of 4 lessons at each CEFR level.
  return publishedLevels.every((level, levelIndex) => {
    const entries = lessons.filter(lesson => lesson.level === level);
    return entries.length === publishedLessonsPerLevel &&
      Array.from({ length: 12 }, (_, unit) => levelIndex * 12 + unit + 1)
        .every(unit => [1, 2, 3, 4].every(position => entries.some(lesson => lesson.unit === unit && lesson.lesson === position)));
  });
}

export function restoredWordIndex(value: unknown, lesson: LessonDefinition): number {
  return Math.min(lesson.vocabulary.length - 1, Math.max(0, typeof value === "number" && Number.isInteger(value) ? value : 0));
}
