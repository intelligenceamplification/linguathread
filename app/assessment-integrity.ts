import { editorialDistractors, editorialMeaningAlternative } from "./lesson-editorial.ts";
import { normalizeAnswer } from "./answer-assessment";

export type AssessmentMode = "dictation" | "form" | "meaning";
export type AssessmentVerdict = { status: "correct" | "incorrect" | "unverified"; variant?: boolean; message?: string };

/** Expand only unambiguous English contractions in meaning tasks. Exact speech
 * tasks remain exact; Spanish accents and Vietnamese vowel/tone marks survive. */
export function meaningKey(value: string, language: string) {
  if (language !== "English") return normalizeAnswer(value);
  return normalizeAnswer(value.replace(/[’‘]/g,"'").replace(/\b(I'm|you're|we're|they're|I've|you've|we've|they've|I'll|you'll|he'll|she'll|we'll|they'll|isn't|aren't|wasn't|weren't|don't|doesn't|didn't|can't|couldn't|won't|wouldn't|shouldn't)\b/gi, text => {
    const expansions: Record<string,string> = {"i'm":"i am","you're":"you are","we're":"we are","they're":"they are","i've":"i have","you've":"you have","we've":"we have","they've":"they have","i'll":"i will","you'll":"you will","he'll":"he will","she'll":"she will","we'll":"we will","they'll":"they will","isn't":"is not","aren't":"are not","wasn't":"was not","weren't":"were not","don't":"do not","doesn't":"does not","didn't":"did not","can't":"cannot","couldn't":"could not","won't":"will not","wouldn't":"would not","shouldn't":"should not"};
    return expansions[text.toLowerCase()] || text;
  }));
}

/** Deliberately bounded authored alternatives. Never claim open-ended semantic
 * equivalence from a string match. Other plausible wording is unverified, not
 * an error and never independent evidence. */
function curatedAlternatives(lessonId: string, language: string, mode: AssessmentMode, model: string): string[] {
  const key=normalizeAnswer(model);
  if (lessonId==="es-u1-l1-identity-origin" && language==="Spanish" && key==="soy de indiana") return ["Yo soy de Indiana."];
  if (lessonId==="es-u1-l1-identity-origin" && language==="Vietnamese" && key==="mình đến từ indiana" && mode==="meaning") return ["Tôi đến từ Indiana."];
  if (lessonId==="es-u1-l3-needs" && language==="Spanish" && key==="quiero agua por favor" && mode==="meaning") return ["Quisiera agua, por favor.","Querría agua, por favor.","Me gustaría agua, por favor."];
  if (lessonId==="es-u1-l2-names" && language==="Spanish" && key==="me llamo desmond" && mode==="meaning") return ["Mi nombre es Desmond.","Soy Desmond."];
  if (lessonId==="es-u1-l2-names" && language==="English" && key==="my name is desmond nice to meet you" && mode==="meaning") return ["I'm Desmond. Nice to meet you.","My name is Desmond. Pleased to meet you.","I'm Desmond. Pleased to meet you."];
  return [];
}

export function assessResponse({answer,language,mode,model,accepted,lessonId="",knownPartial}:{
 answer:string;language:string;mode:AssessmentMode;model:string;accepted:readonly string[];lessonId?:string;knownPartial?:{answer:string;hint:string};
}):AssessmentVerdict {
  const normalize = mode==="meaning" ? (value:string)=>meaningKey(value,language) : normalizeAnswer;
  const value=normalize(answer);
  const models=mode==="dictation" ? [model] : [model,...accepted,...curatedAlternatives(lessonId,language,mode,model)];
  if(value && models.some(item=>normalize(item)===value)) return {status:"correct",variant:normalizeAnswer(answer)!==normalizeAnswer(model)};
  if(knownPartial && value === normalize(knownPartial.answer)) return {status:"incorrect",message:knownPartial.hint};
  if(mode==="form") {
    if([...curatedAlternatives(lessonId,language,"meaning",model),...editorialMeaningAlternative(lessonId,language,model)].some(item=>meaningKey(item,language)===meaningKey(answer,language)))
      return {status:"incorrect",message:"That is a natural alternative. This form exercise asks for the taught construction."};
    return {status:"incorrect",message:"This exercise checks the specified form, not every possible translation."};
  }
  if(mode==="dictation") return {status:"incorrect",message:"Match the words and marks you heard."};
  if(language==="English" && lessonId==="es-u1-l2-names" && /desmond/i.test(answer) && !/meet|pleased|pleasure|glad/i.test(answer))
    return {status:"incorrect",message:"You gave the name. What greeting comes next?"};
  if(lessonId==="es-u1-l1-identity-origin" && (language==="Spanish" || language==="Vietnamese") && normalizeAnswer(model).includes("indiana") && !normalizeAnswer(answer).includes("indiana")) return {status:"incorrect",message:"Keep the named place of origin: Indiana."};
  if(language==="English" && lessonId==="es-u1-l1-identity-origin" && normalizeAnswer(model)==="i am from indiana" &&
    (/^(am from indiana|i am from chicago|im from chicago|i live in indiana)$/i.test(normalizeAnswer(answer))))
    return {status:"incorrect",message:"Keep the speaker and place of origin; living in a place is a different idea."};
  // A spelling/mark mismatch is not an acceptable paraphrase of an otherwise
  // identical authored expression. Preserve this contrast rather than score it.
  const stripMarks=(text:string)=>normalizeAnswer(text).normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d");
  if((language==="Spanish"||language==="Vietnamese")&&models.some(item=>stripMarks(item)===stripMarks(answer)))
    return {status:"incorrect",message:"The written accent or vowel/tone mark changes the form. Check the marks."};
  return {status:"unverified",message:"This wording has not been verified against the reviewed answer set. No mistake or mastery is recorded."};
}

export function formInstruction(lessonId:string,language:string,pattern:string){
  if(language==="Spanish"&&lessonId==="es-u1-l1-identity-origin")return "Use ser de to express origin. Yo is optional.";
  if(language==="Spanish"&&lessonId==="es-u1-l3-needs")return "Use quiero to make the request; include por favor.";
  if(language==="Spanish"&&lessonId==="es-u1-l2-names")return "Use me llamo to introduce your name.";
  return `Rebuild the taught expression using this pattern: ${pattern}.`;
}

/** A random session identity supplies the entropy; the same session and task
 * deterministically retain the same ordering across retries and reloads. */
export function shuffleAttempt<T>(items:readonly T[],seed:string):T[]{
  let state=2166136261;
  for(const char of seed)state=Math.imul(state^char.charCodeAt(0),16777619)>>>0;
  const output=[...items];
  for(let i=output.length-1;i>0;i--){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const j=Math.floor(state/4294967296*(i+1));[output[i],output[j]]=[output[j],output[i]];
  }
  return output;
}
const authoredDistractors: Record<string,string[]> = {
 "es-u1-l1-identity-origin":["I live in Indiana.","I am going to Indiana."],
 "es-u1-l2-names":["His name is Desmond. Nice to meet you.","My name is Desmond. See you soon."],
 "es-u1-l3-needs":["I would like coffee, please.","I have water, thank you."],
};
export function listeningMeaningChoices(lesson:{id:string;unit:number;sentence:{anchor:string}},course:readonly {id:string;unit:number;sentence:{anchor:string}}[],seed:string){
 const answer=lesson.sentence.anchor;
 const nearby=course.filter(item=>item.id!==lesson.id&&meaningKey(item.sentence.anchor,"English")!==meaningKey(answer,"English")).sort((a,b)=>Math.abs(a.unit-lesson.unit)-Math.abs(b.unit-lesson.unit));
 const candidates=editorialDistractors(lesson) || authoredDistractors[lesson.id] || shuffleAttempt(nearby.slice(0,12),seed+":distractors").map(item=>item.sentence.anchor);
 const seen=new Set([meaningKey(answer,"English")]);const choices=[answer];
 for(const candidate of candidates){const key=meaningKey(candidate,"English");if(!seen.has(key)){seen.add(key);choices.push(candidate);}if(choices.length===3)break;}
 return shuffleAttempt(choices,seed+":answers");
}
