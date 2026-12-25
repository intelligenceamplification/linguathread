"use client";
import { useState } from "react";
import { phraseAlignmentFor, type AlignedLanguage } from "./phrase-alignment.ts";
import { editorialFor, alignmentCaution } from "./lesson-editorial.ts";
import type { LessonForTools } from "./lesson-tools";
import { xrayEditorialFor } from "./xray-content";
import { speechLanguage } from "./speech";
import ListenButton, { LessonAudioSpeed } from "./listen-button";

export default function AlignedPhraseComparison({lesson,languages}:{lesson:LessonForTools;languages:string[]}){
 const alignment=phraseAlignmentFor(lesson);
 const [selected,setSelected]=useState<number|null>(null);
 const [selectedLanguage,setSelectedLanguage]=useState<AlignedLanguage>("Spanish");
 const visible=languages.filter((l):l is AlignedLanguage=>l==="English"||l==="Spanish"||l==="Vietnamese");
 const editorial=editorialFor(lesson);
 if(!alignment)return <p className="instruction">The reviewed phrase alignment is not available for this version. Read the complete expressions instead.</p>;
 const ordered=visible.every(language=>alignment.rows[language].length===alignment.labels.length && alignment.rows[language].every((s,i)=>s.group===i));
 const selectedText=selected===null?"":alignment.rows[selectedLanguage].filter(s=>s.group===selected).map(s=>s.text).join(" ");
 const trim=(s:string)=>s.normalize("NFC").toLowerCase().replace(/[.,;:?!¿¡]/g,"").trim();
 const precise=selected!==null?xrayEditorialFor(lesson.id).units?.find(unit=>unit.forms[selectedLanguage]&&trim(unit.forms[selectedLanguage]!)===trim(selectedText)):undefined;
 const contextualLanguage=selectedLanguage==="English"?(visible.find(language=>language!=="English")||"Spanish"):selectedLanguage;
 return <section className="aligned-comparison" data-order-aligned={ordered} style={{"--group-count":alignment.labels.length} as React.CSSProperties} aria-label="Aligned meaning groups">
  <div className="aligned-heading"><div><p className="eyebrow">One thought · {visible.length} structures</p><h3>See what changes.</h3></div><LessonAudioSpeed /></div>
  <p className="aligned-tip">Tap a phrase to trace its meaning across languages.</p>
  <div className="aligned-rows">{visible.map(language=><section key={language} className="aligned-row" data-language={language.toLowerCase()} aria-label={language+" expression"}>
   <div className="aligned-row-heading"><h4>{language}{language==="English"?" · meaning anchor":""}</h4><ListenButton text={alignment.rows[language].map(segment=>segment.text).join(" ")} language={speechLanguage(language)!} compact hideSpeed reviewedOnly /></div>
   <div className="aligned-phrases" lang={speechLanguage(language)!}>{alignment.rows[language].map((segment,index)=><button type="button" key={index} data-group={segment.group} aria-pressed={selected===segment.group}
     aria-label={alignment.labels[segment.group]+": "+segment.text}
     className="aligned-phrase" onClick={()=>{setSelected(selected===segment.group&&selectedLanguage===language?null:segment.group);setSelectedLanguage(language);}}
     ><span>{segment.text}</span><small>{alignment.labels[segment.group]}</small></button>)}</div>
   {alignmentCaution(lesson.id,language)&&<p className="aligned-caution">{alignmentCaution(lesson.id,language)}</p>}
  </section>)}</div>
  {selected!==null && <div className="aligned-detail" role="region" aria-live="polite" aria-label="Selected phrase relationship">
   <h4>{alignment.labels[selected]}</h4>
   {precise ? <><p className="aligned-relationship-meaning">{precise.meaning}</p>{precise.notes[selectedLanguage]&&<p>{precise.notes[selectedLanguage]}</p>}</> : editorial ? <><p className="eyebrow">{contextualLanguage} · lesson insight</p><p>{editorial[contextualLanguage].note}</p></> : <p>Corresponding meaning groups are highlighted in each language, not literal word substitutions.</p>}
   <button className="text-action" onClick={()=>setSelected(null)}>Clear selection</button>
  </div>}
  {editorial && <details className="xray-disclosure aligned-explanation"><summary>Why the structures differ</summary>{visible.filter((language):language is "Spanish"|"Vietnamese"=>language!=="English").map(language=><div key={language}><h4>{language}</h4><p>{editorial[language].note}</p></div>)}</details>}
 </section>;
}
