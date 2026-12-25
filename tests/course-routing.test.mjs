import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLanguageProfile, courseEntry, activeCommunicationLanguages, canStudySpanish, canStudyVietnamese, courseEntryLabel, updateSelections } from "../app/language-profile.ts";
import { communicationView } from "../app/communication-course.ts";
function profile(native, languages, optIn=false, start="foundations", primary=languages[0]) {
 const selections=languages.map((language,priority)=>({language,status:"active",priority,communicationStart:language===primary?start:"foundations",writingStart:"foundations",addedAt:1}));
 return normalizeLanguageProfile({native,second:languages[0]||null,additional:languages.slice(1),selections,englishCourseOptIn:optIn,communicationPrimary:primary},42);
}
test("English anchor follows either primary communication language, including placement",()=>{
 for(const target of ["Spanish","Vietnamese"])for(const start of ["foundations","check"]){
  const p=profile("English",[target],false,start);
  assert.deepEqual(courseEntry(p),{kind:"communication",language:target,start});
  assert.deepEqual(activeCommunicationLanguages(p),[target]);
  assert.match(courseEntryLabel(courseEntry(p)),new RegExp(target));
 }
 assert.deepEqual(activeCommunicationLanguages(profile("English",["Vietnamese","Spanish"])),["Vietnamese","Spanish"]);
 assert.deepEqual(activeCommunicationLanguages(profile("English",["Spanish","Vietnamese"])),["Spanish","Vietnamese"]);
});
test("Spanish absent or paused never chooses Spanish communication",()=>{
 const p=profile("English",["Vietnamese"]);
 assert.equal(canStudySpanish(p),false);assert.equal(canStudyVietnamese(p),true);assert.equal(courseEntry(p).language,"Vietnamese");
 const current=profile("English",["Spanish","Vietnamese"]);
 const paused=updateSelections(current,current.selections.map(x=>x.language==="Spanish"?{...x,status:"paused"}:x),43);
 assert.equal(canStudySpanish(paused),false);assert.equal(courseEntry(paused).language,"Vietnamese");
 assert.equal(paused.selections.find(x=>x.language==="Spanish").status,"paused");
});
test("non-English native language requires explicit English-explanation consent",()=>{
 for(const [native,target,code] of [["Vietnamese","Spanish","es"],["Spanish","Vietnamese","vi"]]){
  const without=profile(native,[target]);
  assert.deepEqual(activeCommunicationLanguages(without),[]);
  assert.deepEqual(courseEntry(without),{kind:"writing",language:code,name:target});
  const consent=profile(native,[target],true,"check");
  assert.deepEqual(courseEntry(consent),{kind:"communication",language:target,start:"check"});
  assert.equal(normalizeLanguageProfile(JSON.parse(JSON.stringify(consent))).englishCourseOptIn,true);
  assert.equal(consent.native,native);
 }
});
test("empty stack remains a map; historical Spanish-first stacked session is retained",()=>{
 assert.deepEqual(courseEntry(profile("English",[])),{kind:"path"});
 const legacy=normalizeLanguageProfile({native:"English",second:"Vietnamese",additional:["Spanish"]});
 assert.deepEqual(activeCommunicationLanguages(legacy),["Spanish","Vietnamese"]);
});
test("Vietnamese teaching selects authored Vietnamese speech and English without altering source",()=>{
 const l={sentence:{target:"Me llamo Desmond. Mucho gusto.",bridge:"Mình tên là Desmond. Rất vui được gặp bạn.",anchor:"My name is Desmond. Nice to meet you."},vocabulary:[{word:"nombre",english:"name",vietnamese:"tên",note:"Name"}],grammar:{bridge:{pattern:"tên là"},target:{pattern:"me llamo"}},mastery:{answer:"Me llamo Desmond.",accepted:["Me llamo Desmond."]},bridgeMastery:{answer:"Mình tên là Desmond.",accepted:["Mình tên là Desmond."]}};
 const before=JSON.stringify(l); const vi=communicationView(l,"Vietnamese");
 assert.equal(vi.sentence,l.sentence.bridge);assert.equal(vi.code,"vi");assert.equal(vi.vocabulary[0].word,"tên");
 assert.equal(vi.primary.answer,l.bridgeMastery.answer);
 assert.deepEqual(vi.transform.accepted,[l.sentence.bridge]);assert.equal(vi.transform.prompt,l.sentence.anchor);
 assert.deepEqual(vi.recall.accepted,[l.sentence.anchor]);assert.equal(JSON.stringify(l),before);
});
