import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {editorialFor,editorialDistractors,reviewedGrammar,alignmentCaution} from "../app/lesson-editorial.ts";
import {productionFor} from "../app/communication-course.ts";
import {normalizeAnswer} from "../app/answer-assessment.ts";
const data=JSON.parse(readFileSync(new URL("../app/lesson-editorial/data.json",import.meta.url),"utf8"));
test("288 unique editorial entries each have two explanations, alternatives, application prompts and two distinct meaning contrasts",()=>{
 assert.equal(Object.keys(data).length,288);
 const unique={Spanish:new Set(),Vietnamese:new Set()};
 for(const [id,e] of Object.entries(data)){
  assert.equal(e.source.length,3);
  assert.equal(new Set([e.source[1],...e.distractors].map(normalizeAnswer)).size,3,id);
  for(const language of ["Spanish","Vietnamese"]){
   const v=e[language];assert.ok(v.note.length>55 && v.model && v.alternative && v.transfer.prompt && v.transfer.answer,id);
   assert.notEqual(normalizeAnswer(v.model),normalizeAnswer(v.alternative),id+" "+language);
   unique[language].add(v.note);
  }
  const lesson={id,sentence:{target:e.source[0],anchor:e.source[1],bridge:e.source[2]},mastery:{answer:e.Spanish.model,accepted:[e.Spanish.model]},bridgeMastery:{answer:e.Vietnamese.model,accepted:[e.Vietnamese.model]}};
  assert.equal(editorialFor(lesson).Spanish.note,e.Spanish.note);
  assert.equal(editorialDistractors(lesson).length,2);
  for(const language of ["Spanish","Vietnamese"])assert.ok(productionFor(lesson,language).accepted.includes(e[language].alternative));
  assert.equal(editorialFor({...lesson,sentence:{...lesson.sentence,bridge:"different"}}),undefined);
 }
 assert.equal(unique.Spanish.size,288);assert.equal(unique.Vietnamese.size,288);
});
test("known register, conditional morphology and translation mismatches are explicit",()=>{
 for(const id of ["es-u4-l2-restaurant","a2-u15-3-changing-a-reservation-lesson"]){
  const e=data[id];const l={id,sentence:{target:e.source[0],anchor:e.source[1],bridge:e.source[2]},grammar:{target:{pattern:"courteous conditional + infinitive"}}};
  assert.match(reviewedGrammar(l,"Spanish").explanation,/imperfect.subjunctive/i);
  assert.doesNotMatch(reviewedGrammar(l,"Spanish").pattern,/conditional/);
 }
 assert.match(data["b2-u43-3-adapting-register-lesson"].Spanish.transfer.answer,/te parece/);
 assert.match(data["c2-u66-1-protecting-face-lesson"].Spanish.note,/not necessarily found/);
 assert.match(alignmentCaution("c2-u66-1-protecting-face-lesson","Spanish"),/does not.*gender/);
 assert.equal(alignmentCaution("es-u1-l1-identity-origin","Spanish"),undefined);
});
