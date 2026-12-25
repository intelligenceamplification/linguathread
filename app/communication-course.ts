import { editorialFor, reviewedGrammar } from "./lesson-editorial.ts";
import type { LessonDefinition } from "./curriculum";
import type { CommunicationLanguage } from "./language-profile";

/** Canonical authored sentences are never swapped in storage or audio catalogs.
 * This projection selects which already-authored language is being taught. */
export function communicationView(lesson: LessonDefinition, target: CommunicationLanguage) {
  const spanish = target === "Spanish";
  const sentence = spanish ? lesson.sentence.target : lesson.sentence.bridge;
  const vocabulary = spanish ? lesson.vocabulary : lesson.vocabulary.map(word => ({
    ...word, word: word.vietnamese, vietnamese: word.word,
  }));
  const primary = productionFor(lesson,target);
  const other = productionFor(lesson,spanish ? "Vietnamese" : "Spanish");
  // Only use the full equivalent for a full-sentence task. Some bridge mastery
  // prompts deliberately ask for a smaller communicative act (e.g. name alone).
  const recall = spanish ? lesson.recall : {
    prompt: sentence, instruction: "Recover the complete English meaning.",
    accepted: [lesson.sentence.anchor], correct: "Meaning connected.",
    hint: "Read the entire Vietnamese expression and recover its meaning.",
    rescue: { answer: lesson.sentence.anchor }, partial: undefined,
  };
  const correctedPrompt = lesson.id==="c2-u66-1-protecting-face-lesson" ? "Rather than correct him before the group, she sought a way to point out the error without exposing him." : undefined;
  const transform = spanish ? (correctedPrompt ? {...lesson.transform,prompt:correctedPrompt}:lesson.transform) : {
    language: "Vietnamese", prompt: correctedPrompt || lesson.sentence.anchor, bridgeReminder: "",
    answer: sentence, accepted: [...new Set([sentence, ...(primary.answer === sentence ? primary.accepted : [])])],
    hint: lesson.grammar.bridge.pattern,
  };
  return { sentence, vocabulary, primary, other, recall, transform,
    grammar: reviewedGrammar(lesson,target),
    comparison: reviewedGrammar(lesson,spanish ? "Vietnamese" : "Spanish"),
    secondary: spanish ? "Vietnamese" as const : "Spanish" as const,
    secondarySentence: spanish ? lesson.sentence.bridge : lesson.sentence.target,
    code: spanish ? "es" as const : "vi" as const,
    secondaryCode: spanish ? "vi" as const : "es" as const,
  };
}

export function productionFor(lesson: LessonDefinition, target: CommunicationLanguage) {
  const source = target === "Spanish" ? lesson.mastery : lesson.bridgeMastery;
  const original = lesson.id==="c2-u66-1-protecting-face-lesson" ? {...source,prompt:"Translate: Rather than correct him before the group, she sought a way to point out the error without exposing him.",instruction:"Recover the meaning of seeking a way, without asserting that she found one."} : source;
  const entry=editorialFor(lesson)?.[target];
  return entry && entry.model===original.answer ? {...original, accepted:[...new Set([...original.accepted,entry.alternative])]} : original;
}
