import data from "./lesson-editorial/data.json" with {type:"json"};
import type { LessonDefinition } from "./curriculum";
import type { CommunicationLanguage } from "./language-profile";
type LanguageEditorial = { note:string; model:string; alternative:string; transfer:{prompt:string;answer:string} };
type Editorial = {source:string[];Spanish:LanguageEditorial;Vietnamese:LanguageEditorial;distractors:string[]};
const entries = data as Record<string,Editorial>;
/** Notes and alternatives are bound to the exact reviewed published text.
 * If a future curriculum revision changes an expression, do not apply stale
 * editorial assertions or an alternative from a different model. */
export function editorialFor(lesson:Pick<LessonDefinition,"id"|"sentence">){
 const entry=entries[lesson.id];
 if(!entry || entry.source[0]!==lesson.sentence.target || entry.source[1]!==lesson.sentence.anchor || entry.source[2]!==lesson.sentence.bridge) return undefined;
 return entry;
}
export function editorialMeaningAlternative(id:string,language:string,model:string){
 if(language!=="Spanish"&&language!=="Vietnamese")return [];
 const entry=entries[id]?.[language];
 return entry && entry.model===model ? [entry.alternative] : [];
}
export function editorialDistractors(lesson:{id:string;sentence:{anchor:string}}){
 const entry=entries[lesson.id];
 return entry?.source[1]===lesson.sentence.anchor ? entry.distractors : undefined;
}
export function reviewedGrammar(lesson:LessonDefinition,language:CommunicationLanguage){
 const current=language==="Spanish"?lesson.grammar.target:lesson.grammar.bridge;
 const note=editorialFor(lesson)?.[language].note;
 const pattern=["es-u4-l2-restaurant","a2-u15-3-changing-a-reservation-lesson"].includes(lesson.id)&&language==="Spanish"?"courteous quisiera + infinitive":current.pattern;
 return note?{pattern,explanation:note}:current;
}

/** Existing recordings are immutable until a separately approved remediation.
 * A semantic mismatch must not become independent translation evidence. */
const alignmentNotes:Record<string,Partial<Record<CommunicationLanguage,string>>> = {
 "c2-u66-1-protecting-face-lesson":{
  Spanish:"The English recording says “found a way”; buscó means looked for a way. It does not guarantee success or identify the speaker's gender. Compare these recordings as related, not exactly equivalent.",
  Vietnamese:"The English recording says “found a way”; tìm cách means sought a way. It does not guarantee success. Compare these recordings as related, not exactly equivalent."
 },
 "b1-u29-4-clarifying-responsibility-lesson":{Vietnamese:"The Vietnamese recording says được yêu cầu, which is a request or requirement. English says expected. The precise expectation variant is được kỳ vọng."},
 "b2-u44-2-qualified-judgment-lesson":{Vietnamese:"The recorded phải is stronger than the recommended debería / should. Compare nên for a closer recommendation."},
 "b2-u46-3-projecting-consequences-lesson":{Vietnamese:"The Vietnamese recording projects future automation, while the Spanish future perfect explicitly depicts completion by that future point."},
 "b2-u48-1-integrated-analysis-lesson":{Vietnamese:"The recorded kết luận cuối cùng refers to a final conclusion; the Spanish object is the strategy itself, regarded as definitive."},
 "c1-u51-3-answering-a-counterargument-lesson":{Vietnamese:"The recording uses bất ổn (instability), which is not identical to incertidumbre (uncertainty). Compare sự bất định for the latter."}
};
export function alignmentCaution(id:string,language:string){
 return language==="Spanish"||language==="Vietnamese"?alignmentNotes[id]?.[language]:undefined;
}
