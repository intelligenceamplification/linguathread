import type { FoundationLanguage } from "../multilingual-foundation";

export const stages = ["forms", "contrasts", "composition", "decoding", "words", "sentences", "reading"] as const;
export type Stage = typeof stages[number];
export type Direction = "recognize" | "sound-form" | "form-sound" | "compose" | "meaning" | "input" | "transfer";
export type Exercise = {
 id: string; skill: string; direction: Direction; kind: "choice" | "input" | "compose" | "audio-choice";
 prompt: string; cue?: string; audio?: string; answer: string; answerAudio?: string; accepted?: string[];
 choices?: string[]; choiceAudio?: Record<string, string>; components?: string[]; composition?: "sequence" | "hangul";
 explanation: string; reading?: string; meaning?: string; transfer?: boolean; answerLanguage?: FoundationLanguage;
};
/** English meaning answers retain their anchor language in every direction. */
export function writingAnswerLanguage(exercise: Exercise | undefined, language: FoundationLanguage): FoundationLanguage {
 return exercise?.answerLanguage || (exercise?.direction === "meaning" ? "en" : language);
}
/** Show a case pair only for a single Latin letter, never for whole words,
 * punctuation or a consonant coda. Normalize both forms to retain the marks. */
export function writingLetterCase(form: string, language: FoundationLanguage) {
 if (language !== "vi" && language !== "es") return undefined;
 const letter = form.normalize("NFC");
 if (!/^\p{Script=Latin}$/u.test(letter)) return undefined;
 const lower = letter.toLocaleLowerCase(language).normalize("NFC");
 const upper = lower.toLocaleUpperCase(language).normalize("NFC");
 return lower !== upper ? { lower, upper } : undefined;
}

/** Distill the display guide without altering the underlying retrieval exercises. */
export function writingGuideRows(exercises: readonly Exercise[], language: FoundationLanguage) {
 const seen = new Set<string>();
 return exercises.flatMap(exercise => {
  if (exercise.direction !== "recognize") return [];
  const form = exercise.answer.normalize("NFC").trim();
  const reading = (exercise.reading || exercise.explanation).normalize("NFC").trim();
  const prefix = form + " · ";
  const example = (language === "vi" || language === "es") && exercise.reading && reading.startsWith(prefix) ? reading.slice(prefix.length) : "";
  const aid = example || (reading === form ? "" : reading);
  const key = JSON.stringify([form, aid]);
  if (seen.has(key)) return [];
  seen.add(key);
  return [{ key, form, aid, example: Boolean(example) }];
 });
}
export type Unit = {
 id: string; title: string; track: string; stage: Stage; prerequisites: string[];
 level: "Foundation" | "A1" | "A2" | "B1" | "B2";
 objective: string; explanation: string; forms: string[]; example: string; meaning: string;
 exercises: Exercise[]; sourceIds: string[]; courseTerms: string[];
 inventorySection?: string;
};
export type InventoryItem = { id: string; form: string; label: string; reading: string; skill: string; unitId: string };
export type InventorySection = { id: string; track: string; title: string; description: string; items: InventoryItem[] };
export type Course = {
 language: FoundationLanguage; version: number; title: string;
 tracks: { id: string; title: string; description: string }[];
 sources: { id: string; title: string; url: string }[];
 units: Unit[]; inventory: InventorySection[]; editorialStatus: "awaiting-language-review" | "reviewed";
};
export type WritingInputMethod = "keyboard" | "dictation" | "tap";
export type Edge = {
 attempts: number; independent: number; supported: number; failures: number;
 days: string[]; examples: string[]; seenExamples?: string[]; transfers: number; last: number; due: number; interval: number;
 lastCorrect: boolean; latencyMs: number; inputMethod?: WritingInputMethod;
};
export type Progress = {
 schema: 1; edges: Record<string, Edge>; introduced: string[]; completed: string[];
 legacy: string[]; position?: string; session?: { unit: string; index: number; helped: boolean; correct?: boolean; answer?: string; seed?: string };
};
export const emptyProgress = (): Progress => ({ schema: 1, edges: {}, introduced: [], completed: [], legacy: [] });
export const edgeKey = (exercise: Exercise) => `${exercise.skill}:${exercise.direction}`;

export function parseProgress(value: unknown): Progress {
 const output = emptyProgress();
 if (!value || typeof value !== "object") return output;
 const p = value as Partial<Progress>;
 const strings = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : [];
 output.introduced = strings(p.introduced); output.completed = strings(p.completed); output.legacy = strings(p.legacy);
 if (typeof p.position === "string") output.position = p.position;
 if (p.session && typeof p.session.unit === "string" && Number.isInteger(p.session.index) && p.session.index >= 0) output.session = { unit: p.session.unit, index: p.session.index, helped: Boolean(p.session.helped), correct: p.session.correct === true, answer: typeof p.session.answer === "string" ? p.session.answer : undefined, seed: typeof p.session.seed === "string" ? p.session.seed : undefined };
 if (p.edges && typeof p.edges === "object") for (const [key, edge] of Object.entries(p.edges)) {
  if (!edge || ![edge.attempts, edge.independent, edge.supported, edge.failures, edge.transfers, edge.last, edge.due, edge.interval, edge.latencyMs].every(n => Number.isFinite(n) && n >= 0)) continue;
  output.edges[key] = { ...edge, days: strings(edge.days), examples: strings(edge.examples), seenExamples: edge.seenExamples ? strings(edge.seenExamples) : undefined, lastCorrect: Boolean(edge.lastCorrect) };
 }
 return output;
}

/** Old completion remains historical evidence; it never fabricates proficiency. */
export function migrateLegacy(progress: Progress, legacy: unknown): Progress {
 if (!legacy || typeof legacy !== "object") return progress;
 const ids = Object.entries(legacy).filter(([, v]) => v && typeof v === "object" && ((v as { phase?: string }).phase === "complete" || Boolean((v as { previousCompletion?: unknown }).previousCompletion))).map(([id]) => id.replace(/^\d+:/, ""));
 return { ...progress, legacy: [...new Set([...progress.legacy, ...ids])] };
}

export function assess(exercise: Exercise, answer: string) {
 const normalize = (text: string) => text.normalize("NFC").trim().replace(/[‘’]/g, "'");
 return [exercise.answer, ...(exercise.accepted || [])].some(v => normalize(v) === normalize(answer));
}
/** Prefer the same authored contrasts as the recognition exercise. If a
 * sentence or free response has no contrasts, offer tappable reconstruction. */
export function vietnameseTapAnswer(exercise: Exercise, siblings: readonly Exercise[]) {
 const answer = exercise.answer.normalize("NFC");
 const authored = siblings.filter(item => item.skill === exercise.skill && item.direction !== "meaning" && item.kind === "choice" && item.answer.normalize("NFC").replace(/^-/u, "") === answer.replace(/^-/u, "")).flatMap(item => item.choices || []);
 const options = [...new Set([answer, ...authored.map(item => item.normalize("NFC"))])].filter(item => item === answer || !assess(exercise, item));
 if (options.length > 1) return { kind: "choice" as const, options };
 const words = answer.match(/\S+(?:[ \t]+|$)|\s+/gu) || [];
 const tokens = (words.length > 1 ? words : [...answer]).filter(Boolean);
 const spare = tokens.length === 1 ? ["a", "e", "i", "n"].find(letter => letter !== answer) : undefined;
 return { kind: "tiles" as const, options: spare ? [...tokens, spare] : tokens };
}

/** An answer visibly supplied by a recognition or writing cue is guided
 * matching, not independent recall. Audio-choice tasks intentionally display
 * the written form while withholding which recording is correct. */
export function guidedMatching(exercise: Exercise): boolean {
 if (exercise.kind === "audio-choice" || exercise.direction === "form-sound") return false;
 const answer=exercise.answer.normalize("NFC").trim();
 if(!answer)return false;
 const tokens = (value:string) => value.normalize("NFC").toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu) || [];
 const expected=tokens(answer);
 const contains=(value:string)=>{const visible=tokens(value); return expected.length>0 && visible.some((_,index)=>expected.every((token,offset)=>visible[index+offset]===token));};
 if(exercise.cue&&contains(exercise.cue))return true;
 // Avoid mistaking an incidental English article "a" or pronoun "I" for
 // a displayed target letter. The inventory deliberately names the answer
 // immediately after a directive or the reading/role delimiter.
 if(expected.length===1 && answer.length===1) return /^(?:Choose|Enter|Write|Type|Find)\s+/i.test(exercise.prompt) && contains(exercise.prompt.replace(/^(?:Choose|Enter|Write|Type|Find)\s+/i,"").split("·")[0].split(" ").slice(0,2).join(" ")) ||
  /(?:role is|form read|letter)\s+/i.test(exercise.prompt) && contains(exercise.prompt.split(/(?:role is|form read|letter)\s+/i).at(-1)||"");
 return contains(exercise.prompt);
}
export function recordAttempt(progress: Progress, exercise: Exercise, correct: boolean, helped: boolean, now: number, latencyMs: number, inputMethod: WritingInputMethod = "keyboard"): Progress {
 helped = helped || guidedMatching(exercise);
 // Assisted text entry and tap reconstruction are useful evidence, but neither proves keyboard spelling.
 const key = inputMethod !== "keyboard" && exercise.kind === "input" ? `${edgeKey(exercise)}:${inputMethod}` : edgeKey(exercise);
 const prior = progress.edges[key];
 const firstEncounter = !prior || Boolean(prior.seenExamples && !prior.seenExamples.includes(exercise.id));
 const independent = (prior?.independent || 0) + Number(correct && !helped);
 const day = new Date(now).toISOString().slice(0, 10);
 const days = correct && !helped ? [...new Set([...(prior?.days || []), day])] : prior?.days || [];
 const interval = !correct ? 0 : helped ? 1 : Math.min(30, Math.max(1, (prior?.interval || 0) * (days.length > (prior?.days.length || 0) ? 2 : 1)));
 const edge: Edge = { attempts: (prior?.attempts || 0) + 1, independent, supported: (prior?.supported || 0) + Number(correct && helped), failures: (prior?.failures || 0) + Number(!correct), days, examples: correct && !helped ? [...new Set([...(prior?.examples || []), exercise.id])] : prior?.examples || [], transfers: (prior?.transfers || 0) + Number(correct && !helped && exercise.transfer), last: now, due: now + (interval ? interval * 86400000 : 600000), interval, lastCorrect: correct, latencyMs: Math.max(0, latencyMs), inputMethod };
 edge.transfers = (prior?.transfers || 0) + Number(correct && !helped && exercise.transfer && firstEncounter);
 edge.seenExamples = [...new Set([...(prior?.seenExamples || prior?.examples || []), exercise.id])];
 return { ...progress, edges: { ...progress.edges, [key]: edge } };
}
export function edgeState(edge: Edge | undefined, now: number): "new" | "learning" | "usable" | "strong" | "review" | "weak" {
 if (!edge) return "new";
 if (!edge.lastCorrect) return "weak";
 if (edge.due <= now) return "review";
 if (edge.independent >= 4 && edge.days.length >= 3 && edge.examples.length >= 2) return "strong";
 if (edge.independent >= 2 && edge.examples.length >= 2) return "usable";
 return "learning";
}
export function unitState(unit: Unit, progress: Progress, now: number) {
 const required = [...new Set(unit.exercises.map(edgeKey))];
 const states = required.map(key => edgeState(progress.edges[key], now));
 if (states.includes("weak")) return "weak";
 if (states.includes("review")) return "review";
 if (states.length && states.every(s => s === "strong") && unit.exercises.filter(e => e.transfer).every(e => (progress.edges[edgeKey(e)]?.transfers || 0) > 0)) return "strong";
 if (progress.completed.includes(unit.id)) return "practised";
 if (progress.introduced.includes(unit.id)) return "learning";
 return "new";
}
export function unlocked(unit: Unit, progress: Progress) {
 return progress.completed.includes(unit.id) || unit.prerequisites.every(id => progress.completed.includes(id));
}
export function reviewQueue(course: Course, progress: Progress, now: number): { unit: Unit; exercise: Exercise }[] {
 const seen = new Set<string>();
 return course.units.flatMap(unit => unit.exercises.map(exercise => ({ unit, exercise }))).filter(({ exercise }) => {
  const key = edgeKey(exercise); const edge = progress.edges[key];
  if (!edge || edge.due > now || seen.has(key)) return false;
  seen.add(key); return true;
 }).sort((a, b) => {
  const x = progress.edges[edgeKey(a.exercise)], y = progress.edges[edgeKey(b.exercise)];
  return Number(x.lastCorrect) - Number(y.lastCorrect) || x.due - y.due;
 });
}
export function supportVisible(exercise: Exercise, progress: Progress, now: number) {
 return !["usable", "strong"].includes(edgeState(progress.edges[edgeKey(exercise)], now));
}

const initials = [..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"];
const vowels = [..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"];
const finals = ["", ..."ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"];
export function combine(parts: string[], mode: Exercise["composition"] = "sequence") {
 if (mode !== "hangul") return parts.join("").normalize("NFC");
 const l = initials.indexOf(parts[0]), v = vowels.indexOf(parts[1]), t = finals.indexOf(parts[2] || "");
 return l >= 0 && v >= 0 && t >= 0 && parts.length <= 3 ? String.fromCharCode(0xac00 + (l * 21 + v) * 28 + t) : parts.join(" + ");
}
