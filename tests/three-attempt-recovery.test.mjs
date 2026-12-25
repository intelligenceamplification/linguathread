import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
const reverse=source.slice(source.indexOf("function ReverseRecall("),source.indexOf("function EditorialTransfer("));
const handlers=[
  ["active recall",source.match(/  function checkRecall\(\) \{[\s\S]*?\n  \}/)[0]],
  ["foundation check",source.match(/  function checkMastery\(\) \{[\s\S]*?\n  \}/)[0]],
  ["reverse recall",reverse.match(/  function checkAnswer\(\) \{[\s\S]*?\n  \}/)[0]],
];
for(const [name,handler] of handlers){
  test(name+" reveals recovery after three unverified or mixed unsuccessful submissions without logging unverified evidence",()=>{
    for(const statuses of [["unverified","unverified","unverified"],["incorrect","unverified","incorrect"]]){
      const response={answer:"reviewed model",accepted:[],rescue:{answer:"reviewed model"}};
      const evidence=[];
      const ctx={answer:"attempt",feedback:"idle",failedAttempts:0,lesson:{id:"lesson"},view:{recall:response},productionLanguage:"Spanish",targetLanguage:"Spanish",bridgeEnabled:false,sessionMode:"new",exercise:{to:"English",answer:"reviewed model",accepted:[],evidenceLanguage:"Spanish"},lessonId:"lesson",productionFor:()=>response,assessResponse:()=>({status:statuses.shift()}),setNote:()=>{},setAssessmentNote:()=>{},recordAttempt:(...args)=>evidence.push(args),onAttempt:(...args)=>evidence.push(args),setMastery:()=>{}};
      ctx.setFeedback=value=>{ctx.feedback=value;};
      ctx.setFailedAttempts=update=>{ctx.failedAttempts=update(ctx.failedAttempts);};
      vm.createContext(ctx);
      const fnName=handler.match(/function (\w+)/)[1];
      vm.runInContext(handler,ctx);
      const expectedIncorrect=statuses.filter(s=>s==="incorrect").length;
      for(let n=1;n<=3;n++){ctx.feedback="idle";vm.runInContext(fnName+"()",ctx);assert.equal(ctx.failedAttempts,n);}
      assert.equal(evidence.length,expectedIncorrect);
      assert.equal(ctx.failedAttempts>=3,true);
    }
  });
}
test("all three recovery states hide stale unverified feedback",()=>{
  assert.equal((source.match(/feedback === "unverified" && failedAttempts < 3 && <UnverifiedAnswer/g)||[]).length,3);
  assert.equal((source.match(/failedAttempts < 3 \?/g)||[]).length>=3,true);
});
