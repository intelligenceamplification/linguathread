import type { LessonDefinition } from "./curriculum";

// Published vocabulary entries can contain editorial English labels where a
// Spanish word is required. Use words already present in their target sentence.
// Apply only to the erroneous entries, so a later authored correction wins.
const corrections: Record<string, { label: string; word: string; english: string; vietnamese: string; note: string }> = {
  "a2-u18-1-acknowledging-harm-lesson": {
    label: "repair intention", word: "manera", english: "way", vietnamese: "cách",
    note: "Manera means way. De esa manera describes how you spoke to someone.",
  },
  "a2-u18-2-clarifying-intention-lesson": {
    label: "intention contrast", word: "quería", english: "I wanted / meant", vietnamese: "muốn",
    note: "Quería expresses a past intention. No quería means I did not want or mean to.",
  },
};

// These are grammatical annotations of existing sentence material, not words
// to ask a learner to pronounce. Preserve the concepts as notes on the
// corresponding authored vocabulary item instead of inventing Spanish audio.
const annotations: Record<string, { label: string; target: string; note: string }> = {
  "a2-u16-2-asking-a-colleague-lesson": { label: "question courtesy", target: "Podrías revisar", note: "Polite question framing: Vietnamese closes the request with được không." },
  "a2-u19-1-seeking-advice-lesson": { label: "question frame", target: "Debería", note: "Advice question: Vietnamese uses Tôi có nên … không?" },
  "b2-u46-3-projecting-consequences-lesson": { label: "future consequence", target: "se habrán automatizado", note: "A projected structural change, completed by a future reference point." },
};

export function correctLessonAudioText(lessons: LessonDefinition[]): LessonDefinition[] {
  return lessons.map((lesson) => {
    let vocabulary = lesson.vocabulary;
    const correction = corrections[lesson.id];
    if (correction && vocabulary.some((word) => word.word === correction.label)) {
      if (!lesson.sentence.target.includes(correction.word)) throw new Error(`Audio correction no longer matches ${lesson.id}.`);
      vocabulary = vocabulary.map((item) => item.word === correction.label
        ? { ...item, word: correction.word, english: correction.english, vietnamese: correction.vietnamese, note: correction.note } : item);
    }
    const annotation = annotations[lesson.id];
    if (annotation && vocabulary.some(item => item.word === annotation.label) && vocabulary.some(item => item.word === annotation.target)) {
      vocabulary = vocabulary.filter(item => item.word !== annotation.label).map(item => item.word === annotation.target
        ? { ...item, note: [item.note, annotation.note].filter(Boolean).join(" ") } : item);
    }
    if (lesson.id === "b2-u37-2-controlling-chronology-lesson" && vocabulary.some(item => item.word === "ya llevábamos horas" && item.vietnamese === "chúng tôi đã suốt nhiều giờ")) {
      vocabulary = vocabulary.map(item => item.word === "ya llevábamos horas" && item.vietnamese === "chúng tôi đã suốt nhiều giờ"
        ? { ...item, word: "ya llevábamos horas intentando resolver el problema", english: "we had already spent hours trying to solve the problem", vietnamese: "chúng tôi đã cố giải quyết vấn đề suốt nhiều giờ", note: "The elapsed time and activity form one complete thought; Vietnamese places the duration after the activity." } : item);
    }
    return vocabulary === lesson.vocabulary ? lesson : { ...lesson, vocabulary };
  });
}
