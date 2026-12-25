import data from "./phrase-alignment/data.json" with {type:"json"};
export type AlignedLanguage = "Spanish"|"English"|"Vietnamese";
type Segment={group:number;text:string};
export type PhraseAlignment={labels:string[];rows:Record<AlignedLanguage,Segment[]>};
const records=data as Record<string,PhraseAlignment>;
const sourceKey={Spanish:"target",English:"anchor",Vietnamese:"bridge"} as const;
/** No approximate spans. Preserve word order and punctuation, and fail closed
 * if a newer published lesson no longer matches the reviewed alignment. */
export function phraseAlignmentFor(lesson:{id:string;sentence:{target:string;anchor:string;bridge:string}}){
 const record=records[lesson.id];if(!record)return undefined;
 return (Object.keys(sourceKey) as AlignedLanguage[]).every(language=>record.rows[language].map(x=>x.text).join(" ")===lesson.sentence[sourceKey[language]].trim().replace(/\s+/g," "))?record:undefined;
}
