import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as editorial from "../app/lesson-editorial.ts";
import * as normalization from "../app/answer-assessment.ts";
import {guidedMatching, emptyProgress, recordAttempt, edgeKey} from "../app/writing-system/model.ts";
const module={exports:{}};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../app/assessment-integrity.ts", import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports,require:(path)=>path.includes("editorial")?editorial:normalization,Math,Set,Map});
const {assessResponse, listeningMeaningChoices,shuffleAttempt}=module.exports;
function grade(answer,language,mode,model,lessonId,accepted=[model]){return assessResponse({answer,language,mode,model,lessonId,accepted});}
test("meaning recognizes both English apostrophes, but exact dictation distinguishes contractions",()=>{
 for(const text of ["I'm from Indiana.","I’m from Indiana."])assert.equal(grade(text,"English","meaning","I am from Indiana.","es-u1-l1-identity-origin").status,"correct");
 assert.equal(grade("I'm from Indiana.","English","dictation","I am from Indiana.","es-u1-l1-identity-origin").status,"incorrect");
 assert.equal(grade("Am from Indiana.","English","meaning","I am from Indiana.","es-u1-l1-identity-origin").status,"incorrect");
 assert.equal(grade("I am from Chicago.","English","meaning","I am from Indiana.","es-u1-l1-identity-origin").status,"incorrect");
});
test("form and meaning distinguish optional pronouns and a natural request from required conjugation",()=>{
 assert.equal(grade("Yo soy de Indiana.","Spanish","form","Soy de Indiana.","es-u1-l1-identity-origin").status,"correct");
 assert.equal(grade("Yo soy de Indiana.","Spanish","dictation","Soy de Indiana.","es-u1-l1-identity-origin").status,"incorrect");
 assert.equal(grade("Quisiera agua, por favor.","Spanish","meaning","Quiero agua, por favor.","es-u1-l3-needs").status,"correct");
 assert.match(grade("Quisiera agua, por favor.","Spanish","form","Quiero agua, por favor.","es-u1-l3-needs").message,/natural alternative/i);
 assert.equal(grade("Tôi đến từ Indiana.","Vietnamese","meaning","Mình đến từ Indiana.","es-u1-l1-identity-origin").status,"correct");
 assert.equal(grade("Mình đen từ Indiana.","Vietnamese","meaning","Mình đến từ Indiana.","es-u1-l1-identity-origin").status,"incorrect");
 assert.equal(grade("si","Spanish","meaning","sí","").status,"incorrect");
});
test("novel meaning is unverified, not given credit or a false error; missing social act has a targeted error",()=>{
 assert.equal(grade("I hail from Indiana.","English","meaning","I am from Indiana.","es-u1-l1-identity-origin").status,"unverified");
 const result=grade("My name is Desmond.","English","meaning","My name is Desmond. Nice to meet you.","es-u1-l2-names");
 assert.equal(result.status,"incorrect");assert.match(result.message,/greeting/i);
});
test("answer order varies across sessions and stays stable across replays; duplicates retain identity",()=>{
 const l={id:"es-u1-l1-identity-origin",unit:1,sentence:{anchor:"I am from Indiana."}};
 const positions=new Set();for(let i=0;i<100;i++){const seed="attempt-"+i;const choices=listeningMeaningChoices(l,[l],seed);positions.add(choices.indexOf(l.sentence.anchor));assert.equal(choices.length,3);assert.equal(JSON.stringify(choices),JSON.stringify(listeningMeaningChoices(l,[l],seed)));}
 assert.equal(positions.size,3);
 const tiles=[0,1,2,3,4];const orders=new Set();for(let i=0;i<40;i++){const a=shuffleAttempt(tiles,"review-"+i);assert.deepEqual([...a].sort(),tiles);orders.add(a.join(","));}
 assert.ok(orders.size>10);
});
test("visible letter and answer cues are guided, never independent evidence",()=>{
 const e={id:"a-identify",skill:"a",direction:"recognize",kind:"choice",prompt:"Choose a · ba.",answer:"a",choices:["a","ă","â"],explanation:"Vowel"};
 assert.equal(guidedMatching(e),true);
 assert.equal(guidedMatching({...e,prompt:"Find the form whose reading or role is a · ba."}),true);
 assert.equal(guidedMatching({...e,prompt:"Listen, then choose the written form.",audio:"ba",direction:"sound-form"}),false);
 const p=recordAttempt(emptyProgress(),e,true,false,Date.now(),500);
 assert.equal(p.edges[edgeKey(e)].independent,0);assert.equal(p.edges[edgeKey(e)].supported,1);
 assert.equal(guidedMatching({...e,kind:"audio-choice",direction:"form-sound",cue:"a"}),false);
});
