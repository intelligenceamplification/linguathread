import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("privacy and support reachable without creating a learner profile",()=>{
 assert.match(read("app/first-launch-intro.tsx"),/href="\/privacy"/);assert.match(read("app/first-launch-intro.tsx"),/href="\/support"/);
 assert.match(read("app/page.tsx"),/href="\/privacy"/);assert.match(read("app/page.tsx"),/href="\/support"/);
 assert.match(read("app/privacy/page.tsx"),/Cross-device account recovery is not enabled/);assert.match(read("app/privacy/page.tsx"),/Live Practice is optional/);
});
test("deletion is confirmed, authenticated, and local records are cleared only after success",()=>{
 const ui=read("app/privacy/learner-data-controls.tsx"),api=read("app/api/learner-data/route.ts");
 assert.match(ui,/This is permanent/);assert.match(ui,/Cancel/);assert.match(ui,/if\(!response.ok\)throw/);
 assert.match(api,/isSameOriginMutation/);assert.match(api,/learnerForRequest/);assert.match(api,/WHERE \$\{learners.id\} = \$\{learner\}/);
 assert.doesNotMatch(api,/request\.json/);
});
test("native version and privacy manifest are bundled",()=>{
 const proj=read("ios/LinguaThread.xcodeproj/project.pbxproj"),plist=read("ios/LinguaThread/PrivacyInfo.xcprivacy");
 assert.match(proj,/CURRENT_PROJECT_VERSION = 37/);assert.match(proj,/PrivacyInfo.xcprivacy in Resources/);assert.match(plist,/C617.1/);assert.match(plist,/CA92.1/);
});
