import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedAudioFor, mayUseDeviceVoice} from "../app/audio-pack.ts";
const catalog = JSON.parse(readFileSync(new URL("../public/audio/packs/approved.json",import.meta.url)));
test("a failed catalog fetch is not cached and explicit replay bypasses an older successful catalog", async()=>{
 const original=globalThis.fetch;let calls=0;
 try {
  globalThis.fetch=async()=>{calls++;return calls===1?{ok:false}:{ok:true,json:async()=>catalog};};
  assert.equal(await approvedAudioFor("I am from Indiana.","en",undefined,false,true,true),null);
  assert.ok((await approvedAudioFor("I am from Indiana.","en",undefined,false,true))?.reviewedAt);
  assert.equal(calls,2);
  assert.ok((await approvedAudioFor("I am from Indiana.","en",undefined,false,true,true))?.reviewedAt);
  assert.equal(calls,3);
  for(const lang of ["en","es","vi"])assert.equal(mayUseDeviceVoice(lang),false);
 }finally{globalThis.fetch=original;}
});
