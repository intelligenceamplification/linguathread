import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";
import * as contract from "../app/curriculum-contract.ts";
import { correctLessonAudioText } from "../app/lesson-audio-corrections.ts";

const { publishedLevels, isDeliveredCourse, isCompletePublishedCourse, restoredWordIndex } = contract;
const word = {word:"Soy", english:"I am", vietnamese:"Tôi là", note:"Speaker"};
const response = {prompt:"Translate", instruction:"Write", accepted:["Soy de Indiana."], answer:"Soy de Indiana.", hint:"Origin"};
const layer = {pattern:"soy de", explanation:"Origin"};
function lesson(level, unit, position) {
  return { id: `${level}-${unit}-${position}`, objectiveId: `objective-${level}-${unit}-${position}`, level, unit, lesson:position, title:"Origin", unitTitle:"Origin", skill:"Origin", completion:"Origin", vocabulary:[word,{...word,word:"de"},{...word,word:"Indiana"}],
    sentence:{target:"Soy de Indiana.", anchor:"I am from Indiana.", bridge:"Mình đến từ Indiana.", note:"Origin"},
    recall:{...response,correct:"Yes",rescue:{answer:"Soy"}}, grammar:{focus:"Soy", insight:"Origin", summary:"Origin",target:layer,anchor:layer,bridge:layer,deep:[{title:"Origin",principle:"Origin",explanation:"Origin"}]},
    transform:{...response,language:"Spanish",bridgeReminder:"Origin"}, mastery:response,bridgeMastery:response, prerequisites:[] };
}
const full = publishedLevels.flatMap((level,i)=>Array.from({length:12},(_,j)=>Array.from({length:4},(_,k)=>lesson(level,i*12+j+1,k+1))).flat());
const bundle = full.slice(0,24);
function payload(lessons,revision=8,source="published"){return {courseId:"english-spanish-vietnamese", revision,source,lessonCount:lessons.length,lessons};}
const code=ts.transpileModule(await readFile(new URL("../app/curriculum-cache.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
function loader({cached,network}) {
  let saved=cached;
  const request=result=>{const r={result};queueMicrotask(()=>r.onsuccess());return r;};
  const database={transaction:(_store,mode)=>{const transaction={objectStore:()=>({get:()=>request(saved),put:(v)=>{saved=v;queueMicrotask(()=>transaction.oncomplete());}})};return transaction;},close(){}};
  const indexedDB={open:()=>request(database)};
  const module={exports:{}};
  vm.runInNewContext(code,{module,exports:module.exports,require:(name)=>name==="./curriculum-contract"?contract:{correctLessonAudioText},window:{indexedDB},indexedDB,fetch:async()=>{if(network instanceof Error)throw network;return {ok:true,json:async()=>network};},Promise,Date,AbortSignal});
  return {load:()=>module.exports.loadCurriculum(bundle),saved:()=>saved};
}

test("three contextual vocabulary items are valid; two, duplicates, missing fields, and missing slots are not",()=>{
  assert.equal(isDeliveredCourse(full),true);
  assert.equal(isCompletePublishedCourse(full),true);
  assert.equal(isDeliveredCourse([{...full[0],vocabulary:full[0].vocabulary.slice(0,2)}]),false);
  assert.equal(isDeliveredCourse([full[0],full[0]]),false);
  assert.equal(isDeliveredCourse([{...full[0],sentence:{}}]),false);
  assert.equal(isCompletePublishedCourse(full.slice(0,-1)),false);
});
test("a fresh learner loads and caches all 288 lessons with three vocabulary items",async()=>{
  const h=loader({network:payload(full)});const result=await h.load();
  assert.equal(result.source,"published");assert.equal(result.complete,true);assert.equal(result.lessons.length,288);
  assert.equal(h.saved().revision,8); assert.equal(h.saved().lessons.length,288);
});
test("a failed, incomplete or downgraded response cannot replace a valid full course",async()=>{
  for(const network of [new Error("offline"),payload(full.slice(0,-1),9),payload(full,7),payload(bundle,0,"bundled"),{...payload(full),lessonCount:24}]){
    const h=loader({network,cached:payload(full)}); const result=await h.load();
    assert.equal(result.source,"cache");assert.equal(result.revision,8);assert.equal(result.complete,true);assert.equal(result.lessons.length,288);assert.equal(h.saved().revision,8);
  }
});
test("a fresh failed request exposes a limited fallback, not a successful publication",async()=>{
  const h=loader({network:new Error("offline")});const result=await h.load();
  assert.equal(result.source,"bundled");assert.equal(result.complete,false);assert.equal(result.lessons.length,24);assert.equal(h.saved(),undefined);
});
test("resume clamps removed fourth vocabulary item and keeps valid positions",()=>{
  assert.equal(restoredWordIndex(3,full[0]),2);
  assert.equal(restoredWordIndex(1,full[0]),1);
  for(const n of [-1,undefined,NaN,1.5,"2"])assert.equal(restoredWordIndex(n,full[0]),0);
});
