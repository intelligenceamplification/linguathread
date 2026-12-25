"use client";
import { newSessionId } from "../session-id";
import { useState } from "react";
import ListenButton,{LessonAudioSpeed} from "../listen-button";
import { shuffleAttempt } from "../assessment-integrity";
import { vietnameseBaseToneWords } from "./vietnamese-tone-words";

const vowels=[
 {form:"a",word:"ba",label:"a · plain",description:"The letter a has no additional vowel-shape mark."},
 {form:"ă",word:"ăn",label:"ă · breve",description:"The breve changes the vowel letter itself. It is not a tone mark."},
 {form:"â",word:"ân",label:"â · circumflex",description:"The circumflex changes the vowel letter itself. It is not a tone mark."}
];
const names=["ngang","huyền","sắc","hỏi","ngã","nặng"];
const tones=Object.values(vietnameseBaseToneWords).map((word,i)=>({form:word,word,label:names[i],description:"The same written onset m and vowel a remain; the lexical tone changes."}));
type Mode="vowels"|"tones";
type Example=typeof vowels[number];
type Round={seed:string;target:Example;choices:Example[];heard:boolean;failed:boolean;answer:string|null;wrong:string[]};
export default function VietnameseSoundLab(){
 const [mode,setMode]=useState<Mode>("vowels");
 const [selected,setSelected]=useState("");
 const [round,setRound]=useState<Round|null>(null);
 const items=mode==="vowels"?vowels:tones;
 function start(){
  const seed=newSessionId();
  const target=shuffleAttempt(items,seed+":target")[0];
  const choices=shuffleAttempt(items,seed+":choices");
  setRound({seed,target,choices,heard:false,failed:false,answer:null,wrong:[]});
 }
 function changeMode(next:Mode){setMode(next);setRound(null);setSelected("");}
 return <section className="vietnamese-sound-lab" aria-label="Vietnamese sound and script lab">
  <div className="sound-lab-heading"><div><p className="eyebrow">Vietnamese · Sound and script</p><h2>Compare by ear.</h2></div><LessonAudioSpeed /></div>
  <div className="sound-lab-tabs" role="group" aria-label="Sound comparison">{(["vowels","tones"] as const).map(m=><button className="quiet-action" key={m} aria-pressed={m===mode} onClick={()=>changeMode(m)}>{m==="vowels"?"Vowel shapes":"Tone marks"}</button>)}</div>
  {round ? <div className="sound-ear-round">
    <h3>{mode==="vowels"?"Which vowel letter did you hear?":"Which written word did you hear?"}</h3>
    <p>Listen to the reviewed recording before choosing a written form.</p>
    <ListenButton key={round.seed} text={round.target.word} language="vi" labelText="Vietnamese audio example" reviewedOnly approvedOnly hideSpeed
      onComplete={reviewed=>{if(reviewed)setRound(current=>current?{...current,heard:true,failed:false}:null);}}
      onError={()=>setRound(current=>current?{...current,failed:true}:null)}/>
    {round.failed && <p role="status">Reviewed recording unavailable. Return to examples or try another sound. Nothing is scored.</p>}
    {round.heard && <div className="sound-ear-choices" role="group" aria-label="Written choices">{round.choices.map(item=><button type="button" key={item.form} lang="vi" disabled={round.answer!==null||round.wrong.includes(item.form)} aria-pressed={round.answer===item.form} onClick={()=>setRound(current=>{if(!current || !current.heard || current.answer)return current;return item.form===current.target.form?{...current,answer:item.form}:{...current,wrong:[...new Set([...current.wrong,item.form])]};})}>{item.form}</button>)}</div>}
    <p role="status">{round.answer? `You heard ${round.target.word} · ${round.target.label}. This is listening practice, not a proficiency score.` : round.wrong.length?"Listen again and compare the marks. Try another form.":""}</p>
    <div className="sound-lab-actions"><button className="text-action" onClick={()=>setRound(null)}>Return to examples</button>{round.answer&&<button className="quiet-action" onClick={start}>Try another sound</button>}</div>
  </div>:<>
    <p>{mode==="vowels"?"Three distinct vowel letters. The breve and circumflex change the vowel itself. Tap to hear each in a recorded word.":"One vowel, six written tones. Even the unmarked word has a tone. Listen to the reviewed recordings; regional pronunciations vary."}</p>
    <div className="sound-example-grid">{items.map(item=><article key={item.form} className="sound-example" data-selected={selected===item.form}>
      <div className="sound-glyph" lang="vi">{item.form}</div><strong>{item.label}</strong>{mode==="vowels"&&<p lang="vi">{item.word}</p>}
      <ListenButton text={item.word} language="vi" labelText={"Vietnamese example "+item.word} approvedOnly reviewedOnly hideSpeed compact onPlayback={()=>setSelected(item.form)}/>
    </article>)}</div>
    {selected && <p role="status">{items.find(item=>item.form===selected)?.description}</p>}
    <button className="primary-action sound-lab-primary" onClick={start}>Try by ear →</button>
  </>}
  <p className="writing-note">Optional listening practice · Your mastery record stays unchanged.</p>
 </section>;
}
