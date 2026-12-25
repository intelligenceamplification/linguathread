import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { phraseAlignmentFor } from "../app/phrase-alignment.ts";
const load=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),"utf8"));
const data=load("../app/phrase-alignment/data.json"), editorial=load("../app/lesson-editorial/data.json");
test("288 phrase maps preserve every exact approved word and cover the same meaning groups",()=>{
 assert.equal(Object.keys(data).length,288);
 assert.deepEqual(Object.keys(data).sort(),Object.keys(editorial).sort());
 for(const [id,record] of Object.entries(data)){
  const source=editorial[id].source;
  const lesson={id,sentence:{target:source[0],anchor:source[1],bridge:source[2]}};
  assert.ok(phraseAlignmentFor(lesson),id);
  assert.ok(record.labels.length>=2,id);
  for(const row of Object.values(record.rows))assert.deepEqual([...new Set(row.map(s=>s.group))].sort(),record.labels.map((_,i)=>i),id);
  assert.equal(phraseAlignmentFor({...lesson,sentence:{...lesson.sentence,target:"New source"}}),undefined);
 }
});
test("audit's three exact introductions remain grouped, with actual reordering elsewhere",()=>{
 const [origin,names,request]=["es-u1-l1-identity-origin","es-u1-l2-names","es-u1-l3-needs"].map(id=>data[id]);
 assert.deepEqual(origin.rows.Spanish.map(s=>s.text),["Soy","de","Indiana."]);
 assert.deepEqual(names.rows.Spanish.map(s=>s.text),["Me llamo","Desmond.","Mucho gusto."]);
 assert.deepEqual(names.rows.Vietnamese.map(s=>s.text),["Mình tên là","Desmond.","Rất vui được gặp bạn."]);
 assert.deepEqual(request.rows.English.map(s=>s.text),["I would like","water,","please."]);
 assert.deepEqual(data["es-u4-l3-shopping"].rows.Vietnamese.map(s=>s.group),[1,0]);
});
test("each of the nine sound comparison models already has a reviewed, nonblocked match in both catalogs",()=>{
 for(const file of ["../public/audio/packs/approved.json","../public/audio/native/library.json"]){
  const d=load(file);
  for(const text of ["ba","ăn","ân","ma","mà","má","mả","mã","mạ"]){
   assert.ok(d.clips.some(c=>c.language==="vi"&&c.text===text&&c.reviewedAt&&!d.blockedAudioSha256.includes(c.sha256)),file+" "+text);
  }
 }
});
