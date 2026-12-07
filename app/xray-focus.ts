import { languageSentence, xrayWordMatches, type LessonForTools } from "./lesson-tools";
import { buildXRayAnalysis } from "./xray-analysis";
import type { XRayForms } from "./xray-content";

type FocusPart = { text: string; meaning: string; explanation: string; forms?: XRayForms };
type FocusNote = { explanation: string; forms?: XRayForms };
type FocusRange = { start: number; end: number };

// These explanations belong to this specific sentence, not a dictionary entry
// for every occurrence of "để" or "nói". Overlapping selections are intentional.
const intentionNotes: Record<string, FocusPart> = {
  "luyện tập": { text: "luyện tập", meaning: "practise", explanation: "Luyện and tập work together as the verb for practising. Tôi is the person doing it; mỗi ngày says how often.", forms: { Spanish: "Practico", English: "practice" } },
  "để": { text: "để", meaning: "so that", explanation: "Để introduces the purpose of practising. Here it is followed by a clause with its own subject, lời nói.", forms: { Spanish: "para que", English: "so" } },
  "lời nói": { text: "lời nói", meaning: "spoken words; speech", explanation: "Lời points to words or what is said; nói means to speak. Together they form the noun phrase that is the subject of trở nên. Vietnamese does not need a separate word for the Spanish article las.", forms: { Spanish: "las palabras", English: "the words" } },
  "lời": { text: "lời", meaning: "words; what is said", explanation: "Here lời combines with nói to name spoken expression. The whole phrase lời nói is the subject, not lời by itself." },
  "nói": { text: "nói", meaning: "speak; say", explanation: "Here nói helps form the noun phrase lời nói (speech or spoken words). It is not the main verb of the purpose clause; that is trở nên." },
  "trở nên": { text: "trở nên", meaning: "become", explanation: "The pair expresses a change in quality. Here the subject is lời nói and the new quality is tự nhiên. Spanish uses salgan con naturalidad rather than literally saying ‘become natural.’" },
  "tự nhiên": { text: "tự nhiên", meaning: "natural", explanation: "After trở nên, tự nhiên names the quality speech becomes. Spanish uses con naturalidad to describe how the words come out.", forms: { Spanish: "con naturalidad", English: "naturally" } },
};
const intentionRanges: Record<string, FocusNote> = {
  "để lời nói": {
    explanation: "Read it as để | lời nói: purpose connector + subject. Lời nói is what becomes more natural, not the action you practise. The predicate that completes the thought is trở nên tự nhiên.",
    forms: { Spanish: "para que las palabras", English: "so the words" },
  },
  "để lời nói trở nên tự nhiên": {
    explanation: "This clause gives the purpose of the daily practice. Vietnamese says that speech becomes natural; Spanish says the words come out naturally. Spanish uses the subjunctive salgan for the intended result; Vietnamese expresses purpose with để and does not conjugate the verb.",
    forms: { Spanish: "para que las palabras salgan con naturalidad", English: "so the words come naturally" },
  },
};

function key(text: string) {
  return xrayWordMatches(text.normalize("NFC")).map((word) => word[0].toLowerCase()).join(" ");
}

export function inspectXRayRange(
  lesson: LessonForTools, language: string, languages: string[], range: FocusRange,
  analysis = buildXRayAnalysis(lesson, language, languages),
) {
  const sentence = languageSentence(lesson, language);
  const words = xrayWordMatches(sentence);
  const { start, end } = range;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > words.length || end <= start) return null;
  const textAt = (a: number, b: number) => sentence.slice(words[a].index, words[b - 1].index + words[b - 1][0].length);
  const text = textAt(start, end);
  const intention = language === "Vietnamese" && lesson.id === "a2-u17-4-a-learning-intention-lesson"
    && key(sentence) === "tôi luyện tập mỗi ngày để lời nói trở nên tự nhiên";
  function visibleForms(forms: XRayForms | undefined) {
    return Object.fromEntries(Object.entries(forms ?? {}).filter(([name, form]) =>
      name !== language && languages.includes(name) && form
      && (" " + key(languageSentence(lesson, name)) + " ").includes(" " + key(form) + " ")));
  }
  const authored = lesson.xray?.[language]?.units ?? {};
  const authoredByText = new Map(Object.entries(authored).map(([name, entry]) => [key(name), entry]));
  const known = new Map<string, FocusPart>();
  for (const unit of analysis.units) {
    if (!unit.id.startsWith("editorial-") || !unit.meaning) continue;
    known.set(key(unit.text), {
      text: unit.text, meaning: unit.meaning, explanation: [...unit.notes, unit.comparison].filter(Boolean).join(" "),
      forms: visibleForms(unit.forms),
    });
  }
  for (const [name, entry] of authoredByText) {
    if (known.has(name)) continue;
    known.set(name, {
      text: name, meaning: entry.meaning, explanation: [entry.syntacticRole, entry.morphology, entry.contrast].filter(Boolean).join(" "),
    });
  }
  if (intention) for (const [name, part] of Object.entries(intentionNotes)) {
    known.set(name, { ...part, forms: visibleForms(part.forms) });
  }

  const parts: FocusPart[] = [];
  const uncovered: string[] = [];
  for (let i = start; i < end;) {
    let j = end;
    while (j > i && !known.has(key(textAt(i, j)))) j--;
    if (j === i) { uncovered.push(words[i][0]); i++; continue; }
    parts.push({ ...known.get(key(textAt(i, j)))!, text: textAt(i, j) });
    i = j;
  }
  const exact = intention ? intentionRanges[key(text)] : undefined;
  const containing = analysis.units.filter((unit) => unit.start < end && unit.end > start
    && (unit.start < start || unit.end > end) && unit.end - unit.start > 1)
    .map((unit) => unit.text);
  return { text, parts, uncovered, containing, explanation: exact?.explanation, forms: visibleForms(exact?.forms) };
}
