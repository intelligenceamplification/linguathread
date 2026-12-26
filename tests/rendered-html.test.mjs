import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("keeps native safe-area paper adaptive without changing the web content bounds", async () => {
  const host = await read("../ios/LinguaThread/ContentView.swift");
  assert.match(host, /@Environment\(\\\.colorScheme\)/);
  assert.match(host, /\.ignoresSafeArea\(\)/);
  assert.match(host, /traits\.userInterfaceStyle == \.dark/);
  assert.match(host, /webView\.scrollView\.backgroundColor = paper/);
  assert.doesNotMatch(host, /webView\.backgroundColor = \.white/);
});

test("keeps every lesson and writing path inside the portrait viewport", async () => {
  const [globalCss, writingCss] = await Promise.all([
    read("../app/globals.css"),
    read("../app/writing-system/writing-system.css"),
  ]);
  assert.match(globalCss, /\.lesson-stage \{ width: 100%; min-width: 0;/);
  assert.match(globalCss, /\.focus-content \{[\s\S]*width: 100%;[\s\S]*max-width: 720px;[\s\S]*min-width: 0;/);
  assert.match(writingCss, /\.writing-system \{ width: 100%; max-width: 880px; min-width: 0;/);
  assert.match(writingCss, /\.writing-tracks \{ width: 100%; min-width: 0;/);
});

test("separates landscape lesson context from compact navigation", async () => {
  const css = await read("../app/globals.css");
  assert.match(css, /@media \(min-width: 701px\) and \(max-width: 1200px\)/);
  assert.match(css, /\.lesson-context \{ grid-column: 1 \/ -1; grid-row: 2; justify-self: center/);
  assert.match(css, /\.header-actions \.quiet-action \{[^}]*white-space: nowrap; min-height: 44px/);
});

async function loadInteractiveSentenceModule() {
  const source = await read("../app/interactive-sentence.ts");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const cjsModule = { exports: {} };
  vm.runInNewContext(compiled, { module: cjsModule, exports: cjsModule.exports, Map, Array, String });
  return cjsModule.exports;
}

async function loadLessonToolsModule() {
  const source = await read("../app/lesson-tools.ts");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const cjsModule = { exports: {} };
  vm.runInNewContext(compiled, { module: cjsModule, exports: cjsModule.exports, Map, Array, String, Date });
  return cjsModule.exports;
}

async function loadCurriculumModule() {
  const [source, interactiveSentence] = await Promise.all([read("../app/curriculum.ts"), loadInteractiveSentenceModule()]);
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const cjsModule = { exports: {} };
  const localRequire = (specifier) => specifier === "./interactive-sentence" ? interactiveSentence : {};
  vm.runInNewContext(compiled, { module: cjsModule, exports: cjsModule.exports, require: localRequire, Map, Set, Array, String, Object });
  return cjsModule.exports;
}

test("builds LinguaThread on the standard Next.js runtime", async () => {
  const packageJson = JSON.parse(await read("../package.json"));
  assert.equal(packageJson.scripts.build, "next build");
  assert.equal(packageJson.scripts.dev, "next dev");
  assert.ok(packageJson.dependencies["@neondatabase/serverless"]);
  await read("../.next/BUILD_ID");
});

test("preserves the language setup and calm learning interface", async () => {
  const [page, layout, profile] = await Promise.all([read("../app/page.tsx"), read("../app/layout.tsx"), read("../app/language-profile.ts")]);
  assert.match(layout, /Nuevo Flow/);
  assert.match(page, /Your language stack/);
  assert.match(page, /What language shaped your first thoughts/);
  assert.doesNotMatch(page, /placeholder="Search languages"/);
  assert.match(page, /Study using English explanations/);
  assert.match(profile, /"Mandarin Chinese"/);
  assert.match(profile, /"Arabic"/);
  assert.doesNotMatch(page, /"Tagalog"|"Swahili"|customLanguage/);
  assert.match(page, /Language begins from what you already know/);
});

test("keeps the launch intro and offers a truthful resume for returning learners", async () => {
  const [page, intro, styles] = await Promise.all([
    read("../app/page.tsx"),
    read("../app/first-launch-intro.tsx"),
    read("../app/globals.css"),
  ]);
  assert.doesNotMatch(page, /firstLaunchKey|first-launch-intro\.v1/);
  assert.match(page, /launchState === "intro"/);
  assert.match(page, /useState<"intro" \| "app">\("intro"\)/);
  assert.match(page, /FirstLaunchIntro resume=\{resume\} onBegin=\{\(\) => setLaunchState\("app"\)\}/);
  assert.match(page, /<LanguageSetup onComplete=\{saveProfile\} \/>/);
  assert.match(intro, /single fine thread|intro-thread-single/);
  assert.match(intro, /intro-strand-one/);
  assert.match(intro, /intro-strand-two/);
  assert.match(intro, /intro-strand-three/);
  assert.match(intro, /intro-thread-fade/);
  assert.match(intro, /textAnchor="end"/);
  assert.match(intro, /textAnchor="middle"/);
  assert.match(intro, /Build on your native language\. Find your rhythm in others\./);
  assert.match(page, /resumeDescription/);
  assert.match(intro, /resume\?\.label \|\| "Begin"/);
  assert.match(intro, /관계/);
  assert.match(intro, /quan hệ/);
  assert.match(intro, /relación/);
  assert.match(intro, /이해/);
  assert.match(intro, /thấu hiểu/);
  assert.match(intro, /comprensión/);
  assert.match(intro, /명령/);
  assert.match(intro, /mệnh lệnh/);
  assert.match(intro, /imperativo/);
  assert.match(intro, /resume\?\.label \|\| "Begin"/);
  assert.match(styles, /@keyframes intro-single/);
  assert.match(styles, /@keyframes intro-separate/);
  assert.match(styles, /--intro-paper: #ffffff/);
  assert.match(styles, /--intro-paper: #0d1114/);
  assert.match(styles, /\.intro-thread-stop-transparent/);
  assert.match(styles, /\.intro-copy, \.intro-kicker/);
});

test("preserves the launch choreography before the multilingual beta", async () => {
  const preview = await read("../app/multilingual-preview/preview-client.tsx");
  assert.match(preview, /import \{ FirstLaunchIntro \} from "\.\.\/first-launch-intro"/);
  assert.match(preview, /useState<"intro" \| "app">\("intro"\)/);
  assert.match(preview, /if \(launchState === "intro"\) return <FirstLaunchIntro onBegin=\{\(\) => setLaunchState\("app"\)\} \/>/);
});

test("resets onboarding scroll and focus after every rendered step", async () => {
  const page = await read("../app/page.tsx");
  assert.match(page, /requestAnimationFrame/);
  assert.match(page, /window\.scrollTo\(\{ top: 0/);
  assert.match(page, /focus\(\{ preventScroll: true \}\)/);
  assert.match(page, /tabIndex=\{-1\}/);
  assert.match(page, /Return to previous step/);
  assert.match(page, /goToStep/);
});

test("follows the device light and dark appearance automatically", async () => {
  const [styles, layout] = await Promise.all([read("../app/globals.css"), read("../app/layout.tsx")]);
  assert.match(styles, /color-scheme: light dark/);
  assert.match(styles, /@media \(prefers-color-scheme: dark\)/);
  assert.match(styles, /--paper: #ffffff/);
  assert.match(styles, /--paper: #0d1114/);
  assert.match(styles, /--primary-text: #111518/);
  assert.match(layout, /prefers-color-scheme: light/);
  assert.match(layout, /prefers-color-scheme: dark/);
});

test("uses the launch screen visual system throughout the app", async () => {
  const [styles, layout, manifest] = await Promise.all([
    read("../app/globals.css"),
    read("../app/layout.tsx"),
    read("../app/manifest.ts"),
  ]);
  assert.match(styles, /--ink: #101315/);
  assert.match(styles, /--muted: #68737c/);
  assert.match(styles, /--text-accent: #5f6d79/);
  assert.match(styles, /--text-accent-strong: #303941/);
  assert.match(styles, /--serif: Georgia/);
  assert.match(layout, /className=\{`\$\{geist\.className\} \$\{geist\.variable\} antialiased`\}/);
  assert.match(styles, /body \{[^}]*font-family: var\(--font-geist\)/);
  assert.match(styles, /\.intro-copy h1 \{[^}]*font-weight: 320/);
  assert.match(styles, /\.wordmark \{[^}]*font-family: var\(--font-geist\);[^}]*font-weight: 320/);
  assert.match(styles, /\.focus-content h1 \{[^}]*font-family: var\(--serif\);[^}]*font-weight: 400/);
  assert.match(styles, /\.stack-line strong \{[^}]*font-family: var\(--serif\);[^}]*font-weight: 400/);
  assert.match(styles, /\.contemplative-note \{[^}]*font-family: var\(--serif\);[^}]*font-style: italic/);
  assert.match(layout, /color: "#ffffff"/);
  assert.match(manifest, /background_color: "#ffffff"/);
  assert.doesNotMatch(styles, /(?:^|\n)\s*color: var\(--moss(?:-dark)?\)/);
  assert.doesNotMatch(styles, /Times New Roman/);
  assert.doesNotMatch(styles, /#426d5a|#254638|#dce8df|#d9a94f|#8fbea6|#b7dbc8|#e0b768/i);
});

test("ships an expanded A1 curriculum rather than one repeating foundation", async () => {
  const source = await read("../app/curriculum.ts");
  const lessonIds = [...source.matchAll(/id: "(es-u\d-l\d-[^"]+)"/g)].map((match) => match[1]);
  assert.equal(lessonIds.length, 24);
  assert.equal(new Set(lessonIds).size, 24);
  assert.match(source, /Names and introductions/);
  assert.match(source, /Attention and presence/);
  assert.match(source, /Human connection/);
  assert.ok((source.match(/bridgeMastery:/g) || []).length >= 9);
  assert.match(source, /Now say it in Vietnamese/);
});

test("uses a durable learner model and adaptive curriculum router", async () => {
  const [page, engine] = await Promise.all([read("../app/page.tsx"), read("../app/learning-engine.ts")]);
  assert.match(page, /linguathread\.learner-model\.v1/);
  assert.match(page, /selectNextLesson/);
  assert.match(page, /recordEvidence/);
  assert.match(engine, /introduced/);
  assert.match(engine, /forming/);
  assert.match(engine, /usable/);
  assert.match(engine, /stable/);
  assert.match(engine, /maintenance/);
  assert.match(engine, /sessionsCompleted % 4/);
});

test("loads independently published curriculum packs with a last-known-good cache and bundled fallback", async () => {
  const [page, cache, route, packs, manifest] = await Promise.all([
    read("../app/page.tsx"),
    read("../app/curriculum-cache.ts"),
    read("../app/api/curriculum/route.ts"),
    read("../app/curriculum-packs.ts"),
    read("../curriculum/manifest.json"),
  ]);
  assert.match(page, /loadCurriculum/);
  assert.match(cache, /fetch\("\/api\/curriculum",/);
  assert.match(cache, /reviewed-lessons:v2/);
  assert.match(cache, /isDeliveredCourse/);
  assert.match(cache, /indexedDB/);
  assert.match(route, /raw\.githubusercontent\.com/);
  assert.match(route, /curriculum-data/);
  assert.match(route, /source: "bundled"/);
  assert.match(packs, /validateManifest/);
  assert.match(packs, /validatePack/);
  assert.match(packs, /Published lesson id already exists/);
  assert.match(packs, /quality\?: "legacy" \| "xray-reviewed"/);
  assert.match(packs, /needs reviewed X-Ray content before publication/);
  assert.equal(JSON.parse(manifest).revision, 1);
});

test("records directional multimodal retrieval edges", async () => {
  const [page, engine, route] = await Promise.all([
    read("../app/page.tsx"), read("../app/learning-engine.ts"), read("../app/api/progress/route.ts"),
  ]);
  assert.match(engine, /RetrievalEdge/);
  assert.match(engine, /edgeEvidenceKey/);
  assert.match(engine, /fromModality/);
  assert.match(engine, /retrievalType/);
  assert.match(page, /retrievalType: "reverse"/);
  assert.match(page, /retrievalType: "reconstruction"/);
  assert.match(page, /mode === "unseen-transfer" \? "transfer"/);
  assert.match(route, /edgeKey/);
});

test("repairs legacy local progress and schedules review from the updated edge score", async () => {
  const [engine, page, progress] = await Promise.all([
    read("../app/learning-engine.ts"),
    read("../app/page.tsx"),
    read("../app/api/progress/route.ts"),
  ]);
  assert.match(engine, /function normalizeLearnerModel/);
  assert.match(engine, /version: 3/);
  assert.match(page, /localStorage\.removeItem\(learnerModelKey\)/);
  assert.match(page, /localStorage\.removeItem\(completedKey\)/);
  assert.match(page, /linguathread\.completed-lessons\.vi\.v1/);
  assert.match(progress, /existingEvidence/);
  assert.match(progress, /updatedScore >= 92 \? 30/);
  assert.doesNotMatch(progress, /initialScore >= 35/);
});

test("uses native Apple speech with browser speech as a zero-cost fallback", async () => {
  const [button, native] = await Promise.all([
    read("../app/listen-button.tsx"), read("../ios/LinguaThread/ContentView.swift"),
  ]);
  assert.match(button, /linguathreadAudio/);
  assert.match(button, /speechSynthesis/);
  assert.match(native, /AVSpeechSynthesizer/);
  assert.match(native, /WKScriptMessageHandler/);
});

test("defines a complete A1-C2 course spine without mislabeling planned content as authored", async () => {
  const [mapSource, page, route, documentation] = await Promise.all([
    read("../app/course-map.ts"),
    read("../app/language-path.tsx"),
    read("../app/api/curriculum/route.ts"),
    read("../curriculum/README.md"),
  ]);
  for (const level of ["A1", "A2", "B1", "B2", "C1", "C2"]) assert.match(mapSource, new RegExp(`${level}: \\[`));
  assert.match(mapSource, /plannedLessons: 4/);
  assert.match(mapSource, /plannedCourseLessonCount/);
  assert.match(page, /Your languages. One path./);
  assert.match(page, /Language Path/);
  assert.match(page, /in development/);
  assert.match(page, /Published describes content availability/);
  assert.match(route, /mappedUnitCount/);
  assert.match(route, /plannedLessonCount/);
  assert.match(documentation, /A mapped lesson position is not a published lesson/);
  assert.match(documentation, /Listening, reading, writing, and self-reported spoken practice remain separate evidence/);
  assert.match(mapSource, /outsidePractice/);
  const mainPage = await read("../app/page.tsx");
  assert.match(mainPage, /Beyond Nuevo Flow · optional practice/);
  assert.match(mainPage, /lesson\.lesson % 4 === 0/);
});

test("activates Vietnamese production from any non-native profile position", async () => {
  const source = await read("../app/page.tsx");
  assert.match(source, /activeSelections\(profile\)/);
  assert.match(source, /activeTargets\.length === 2/);
  assert.match(source, /setProductionLanguage\(secondaryLanguage\)/);
  assert.match(source, /setPrimaryAcceptedText\(answer\)/);
  assert.match(source, /setPrimaryAcceptedSupported\(assistanceRef.current \|\| failedAttempts > 0\)/);
  assert.doesNotMatch(source, /className="production-confirmation"/);
  assert.match(source, /English meaning/);
});

test("keeps lesson progress accessible without a competing visual navigation bar", async () => {
  const [source, css] = await Promise.all([read("../app/page.tsx"), read("../app/globals.css")]);
  assert.match(source, /className="lesson-progress-accessible" role="progressbar" aria-label="Lesson progress"/);
  assert.match(css, /\.lesson-progress-accessible \{[^}]*clip-path: inset\(50%\)/);
  assert.doesNotMatch(source, /className="progress-track" role="progressbar" aria-label="Lesson progress"/);
  assert.match(source, /className="progress-track" role="progressbar" aria-label="Setup progress"/);
});

test("offers typed model recovery after three failed attempts in every language", async () => {
  const [page, curriculum] = await Promise.all([read("../app/page.tsx"), read("../app/curriculum.ts")]);
  assert.match(page, /failedAttempts < 3/);
  assert.match(page, /setFailedAttempts\(\(value\) => value \+ 1\)/);
  assert.match(page, /function RecoveryBuilder/);
  assert.match(page, /Here is the model/);
  assert.match(page, /Type the model/);
  assert.match(page, /Skip this lesson for now/);
  assert.doesNotMatch(page, /recordAttempt\("skipped", false, language\)/);
  assert.doesNotMatch(page, /Continue with model/);
  assert.match(page, /supported-reconstruction/);
  assert.doesNotMatch(page, /sentence-builder/);
  assert.doesNotMatch(page, /word-bank/);
  assert.match(curriculum, /Who does estás address[\s\S]*rescue: \{ answer: "you" \}/);
  assert.doesNotMatch(curriculum, /bank:/);
});

test("uses typed target production with a three-attempt model that must be typed", async () => {
  const [page, curriculum, engine] = await Promise.all([read("../app/page.tsx"), read("../app/curriculum.ts"), read("../app/learning-engine.ts")]);
  assert.match(page, /function TransformExercise/);
  assert.match(page, /label=\{`\$\{targetLanguage\} target answer`\}/);
  assert.match(page, /failedAttempts >= 3/);
  assert.match(page, /Target model/);
  assert.match(page, /Type this sentence to secure the pattern, or skip this lesson for now/);
  assert.doesNotMatch(page, /Continue with model/);
  assert.doesNotMatch(page, /lesson\.transform\.words/);
  assert.doesNotMatch(page, /lesson\.transform\.bank/);
  assert.match(curriculum, /transform: \{ language: string; prompt: string; bridgeReminder: string; accepted: string\[\]; answer: string; hint: string \}/);
  assert.match(engine, /export type LearningLanguage = string/);
});

test("treats the target model as a neutral editorial reference sheet", async () => {
  const styles = await read("../app/globals.css");
  assert.match(styles, /--model-bg: #f4f6f7/);
  assert.match(styles, /--model-border: #aab5be/);
  assert.match(styles, /--model-bg: #181f24/);
  assert.match(styles, /--model-border: #596670/);
  assert.match(styles, /\.target-model \{[^}]*border: 1px solid var\(--model-border\); background: var\(--model-bg\)/);
});

test("defines the family sentence as structured interactive anatomy", async () => {
  const [data, component, page] = await Promise.all([
    read("../app/interactive-sentence.ts"),
    read("../app/sentence-anatomy.tsx"),
    read("../app/page.tsx"),
  ]);
  assert.match(data, /familySentenceAnatomy/);
  assert.match(data, /Mi familia vive cerca\./);
  assert.match(data, /Gia đình tôi sống gần đây\./);
  assert.match(data, /kind: "reordered"/);
  assert.match(data, /unitIds: \["es-mi", "es-familia"\]/);
  assert.match(data, /relationships:/);
  assert.match(component, /Language X-Ray/);
  assert.match(component, /See what changes/);
  assert.match(component, /event\.key === "Escape"/);
  assert.match(component, /aria-pressed/);
  assert.match(component, /data-follows-word/);
  assert.match(page, /sentenceAnatomyForLesson/);
});

test("keeps secondary audio controls compact without reducing their touch target", async () => {
  const [button, page, sentence, daily, styles] = await Promise.all([
    read("../app/listen-button.tsx"),
    read("../app/page.tsx"),
    read("../app/sentence-anatomy.tsx"),
    read("../app/daily-lesson.tsx"),
    read("../app/globals.css"),
  ]);
  assert.match(button, /compact = false/);
  assert.match(button, /listen-action-compact/);
  assert.match(page, /language=\{audioLanguage\}[^>]*compact hideSpeed/);
  assert.match(sentence, /language=\{speechLanguage\(item\.language\)!\} compact/);
  assert.match(daily, /language="en" compact/);
  assert.match(styles, /\.listen-action-compact \{[^}]*width: 44px;[^}]*min-width: 44px/);
  assert.match(styles, /\.vocab-content > \.audio-controls[^}]*margin: 24px auto 0/);
});

test("gives compact navigation a clear glass momentum strip", async () => {
  const styles = await read("../app/globals.css");
  assert.match(styles, /@media \(max-width: 700px\)[\s\S]*\.header-actions \.quiet-action \{[^}]*border-radius: 999px;[^}]*background: var\(--glass-clear\)/);
  assert.match(styles, /\.header-actions \{[^}]*overflow-x: auto;[^}]*scroll-snap-type: x proximity/);
  assert.match(styles, /-webkit-overflow-scrolling: touch/);
  assert.match(styles, /\.header-actions::-webkit-scrollbar \{ display: none; \}/);
});

test("constrains the application shell to the dynamic viewport", async () => {
  const [styles, page] = await Promise.all([read("../app/globals.css"), read("../app/page.tsx")]);
  assert.match(styles, /\.app-shell \{[^}]*height: 100vh;[^}]*height: 100svh;[^}]*overflow: hidden/);
  assert.match(styles, /\.lesson-stage \{[^}]*min-height: 0;[^}]*align-items: flex-start;[^}]*overflow-y: auto/);
  assert.match(styles, /\.focus-content \{[^}]*margin-block: auto/);
  assert.match(page, /window\.addEventListener\("orientationchange", resetLessonScroll\)/);
  assert.match(page, /window\.addEventListener\("resize", resetAfterRotation\)/);
  assert.match(page, /ref=\{lessonStageRef\} className=\{.lesson-stage/);
});

test("uses sentence anatomy for every shipped curriculum lesson", async () => {
  const [curriculum, page] = await Promise.all([read("../app/curriculum.ts"), read("../app/page.tsx")]);
  assert.match(curriculum, /createInteractiveSentenceModel\(item\)/);
  assert.match(curriculum, /export function sentenceAnatomyForLesson/);
  assert.match(page, /sentenceAnatomyForLesson\(lesson\)/);
  assert.doesNotMatch(page, /stage === "sentence" && !lesson\.anatomy/);
});

test("keeps visible curriculum copy free of the known question-punctuation typo", async () => {
  const curriculum = await read("../app/curriculum.ts");
  assert.match(curriculum, /principle: "¿Dónde está\.\.\.\?"/);
  assert.doesNotMatch(curriculum, /¿dónde está\.\.\.?”,/);
});

test("creates structured anatomy, relationships, and non-one-to-one mappings for any curriculum sentence", async () => {
  const { createInteractiveSentenceModel } = await loadInteractiveSentenceModule();
  const model = createInteractiveSentenceModel({
    id: "test-request",
    spanish: "Quiero agua, por favor.",
    english: "I would like water, please.",
    vietnamese: "Tôi muốn nước, làm ơn.",
    focus: "Quiero",
    pattern: "quiero + noun",
    bridgePattern: "tôi + muốn + noun",
    words: [["quiero", "I would like", "tôi muốn"], ["agua", "water", "nước"], ["por favor", "please", "làm ơn"], ["gracias", "thank you", "cảm ơn"]],
  });
  assert.equal(model.realizations.length, 3);
  assert.ok(model.realizations.every((realization) => realization.units.length > 0));
  assert.equal(model.relationships.length, 3);
  assert.ok(model.mappings.length > 2);
  const sentenceMappings = model.mappings.filter((mapping) => mapping.id.endsWith("anchor-map") || mapping.id.endsWith("bridge-map"));
  assert.equal(sentenceMappings.length, 2);
  assert.ok(sentenceMappings.every((mapping) => mapping.from.unitIds.length > 1 && mapping.to.unitIds.length > 1));
  assert.match(sentenceMappings[1].explanation, /tôi \+ muốn \+ noun/);
  assert.equal(model.realizations[0].units[0].meaning, "I would like");
  assert.ok(model.realizations.every((realization) => realization.units.every((unit) => unit.label === undefined && unit.structural === undefined && unit.grammar.length === 0)));
});

test("derives concept-level mappings for semantic choreography", async () => {
  const { createInteractiveSentenceModel } = await loadInteractiveSentenceModule();
  const model = createInteractiveSentenceModel({
    id: "origin", spanish: "Soy de Indiana.", english: "I am from Indiana.", vietnamese: "Mình đến từ Indiana.",
    focus: "Soy", pattern: "soy + de", bridgePattern: "pronoun + đến từ", words: [["soy", "I am", "mình"], ["de", "from", "từ"]],
  });
  const soy = model.mappings.find((mapping) => mapping.label.includes("soy carries"));
  const de = model.mappings.find((mapping) => mapping.label.includes("de carries"));
  assert.deepEqual(Array.from(soy.from.unitIds), ["spanish-1"]);
  assert.deepEqual(Array.from(soy.to.unitIds), ["english-1", "english-2"]);
  assert.deepEqual(Array.from(de.from.unitIds), ["spanish-2"]);
  assert.deepEqual(Array.from(de.to.unitIds), ["english-3"]);
});

test("configures the retired PolyFlow host as permanent root and nested redirects", async () => {
  const vercel = JSON.parse(await read("../vercel.json"));
  const redirects = vercel.redirects.filter((item) => item.has?.some((condition) => condition.type === "host" && condition.value === "polyflow-language.vercel.app"));
  assert.deepEqual(redirects.map((item) => item.source), ["/", "/:path*"]);
  assert.deepEqual(redirects.map((item) => item.destination), ["https://linguathread.vercel.app/", "https://linguathread.vercel.app/:path*"]);
  assert.ok(redirects.every((item) => item.permanent === true));
});

test("shows X-Ray roles through text labels and progressive disclosure", async () => {
  const [component, data] = await Promise.all([read("../app/universal-xray.tsx"), read("../app/interactive-sentence.ts")]);
  assert.match(component, /data-role=\{unit.role\}/);
  assert.match(component, /<span>\{unit.label\}<\/span>/);
  assert.match(component, /<summary>Inspect a word or phrase<\/summary>/);
  assert.doesNotMatch(data, /Target element|Anchor element|Bridge element|Sentence element/);
});

test("offers universal X-Ray scopes and a complete standalone analysis for voy", async () => {
  const { analyzeXRayScope, xrayScopes } = await loadLessonToolsModule();
  const lesson = {
    id: "plans", title: "Near-future plans", skill: "ir a + infinitive",
    vocabulary: [{ word: "voy", english: "I am going", vietnamese: "tôi sẽ" }, { word: "visitar", english: "to visit", vietnamese: "thăm" }],
    sentence: { target: "Mañana voy a visitar a un amigo.", anchor: "Tomorrow I am going to visit a friend.", bridge: "Ngày mai tôi sẽ đi thăm một người bạn.", note: "A clear plan stays close to the present." },
    grammar: { focus: "Voy a visitar", target: { pattern: "ir a + infinitive", explanation: "Voy is the first-person form of ir." }, anchor: { pattern: "be going to + infinitive", explanation: "English uses a future frame." }, bridge: { pattern: "time + sẽ + verb", explanation: "Vietnamese uses a stable aspect marker." }, insight: "The plan is shared while the structures differ." },
  };
  const scopes = xrayScopes(lesson, "Spanish");
  assert.ok(scopes.some((scope) => scope.kind === "word" && scope.text === "voy"));
  assert.ok(scopes.some((scope) => scope.kind === "phrase" && scope.text === "Voy a visitar"));
  assert.ok(scopes.some((scope) => scope.kind === "sentence"));
  const analysis = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "word" && scope.text === "voy"));
  assert.match(analysis.baseForm, /ir/);
  assert.match(analysis.morphology, /Present indicative/);
  assert.match(analysis.syntacticRole, /near future/);
  assert.match(analysis.contrast, /Iré/);
  assert.match(analysis.relationship, /visitar/);

  const singleWordFocus = { ...lesson, grammar: { ...lesson.grammar, focus: "Voy" } };
  assert.ok(!xrayScopes(singleWordFocus, "Spanish").some((scope) => scope.kind === "phrase" && scope.text === "Mañana voy"));
});

test("makes every Vietnamese word, phrase, and whole sentence available to universal X-Ray", async () => {
  const { analyzeXRayScope, xrayScopes } = await loadLessonToolsModule();
  const lesson = {
    id: "plans", title: "Near-future plans", skill: "ir a + infinitive",
    vocabulary: [{ word: "voy", english: "I am going", vietnamese: "tôi sẽ" }, { word: "visitar", english: "to visit", vietnamese: "thăm" }],
    sentence: { target: "Mañana voy a visitar.", anchor: "Tomorrow I am going to visit.", bridge: "Ngày mai tôi sẽ đi thăm.", note: "A clear plan stays close to the present." },
    grammar: { focus: "Voy a visitar", target: { pattern: "ir a + infinitive", explanation: "Voy is the first-person form of ir." }, anchor: { pattern: "be going to + infinitive", explanation: "English uses a future frame." }, bridge: { pattern: "time + sẽ + verb", explanation: "Vietnamese uses a stable aspect marker." }, insight: "The plan is shared while the structures differ." },
  };
  const scopes = xrayScopes(lesson, "Vietnamese");
  for (const word of ["Ngày", "mai", "tôi", "sẽ", "đi", "thăm"]) assert.ok(scopes.some((scope) => scope.kind === "word" && scope.text === word));
  assert.ok(scopes.some((scope) => scope.kind === "phrase" && scope.text === "tôi sẽ"));
  const wholeSentence = scopes.find((scope) => scope.kind === "sentence");
  assert.equal(wholeSentence?.text, "Ngày mai tôi sẽ đi thăm.");
  const analysis = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "word" && scope.text === "sẽ"));
  assert.equal(analysis.partOfSpeech, "Aspect or time marker");
  assert.match(analysis.morphology, /stays stable/);
  assert.match(analysis.relationship, /Tomorrow I am going to visit/);
  const phrase = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "phrase" && scope.text === "tôi sẽ"));
  assert.match(phrase.contextualMeaning, /time \+ sẽ \+ verb/);
  assert.match(phrase.relationship, /Vietnamese realization/);
});

test("keeps Vietnamese origin as both a phrase and two explainable terms", async () => {
  const { analyzeXRayScope, xrayScopes } = await loadLessonToolsModule();
  const lesson = {
    id: "origin", title: "Origin", skill: "subject + ser + de",
    vocabulary: [{ word: "soy", english: "I am", vietnamese: "tôi đến từ" }],
    sentence: { target: "Soy de Indiana.", anchor: "I am from Indiana.", bridge: "Tôi đến từ Indiana.", note: "Origin is expressed through a whole relationship." },
    grammar: { focus: "Soy", target: { pattern: "soy + de", explanation: "Spanish marks the speaker in soy." }, anchor: { pattern: "I + am + from", explanation: "English uses a copular phrase." }, bridge: { pattern: "tôi + đến từ", explanation: "Vietnamese uses a stable origin phrase." }, insight: "The meaning is shared." },
  };
  const scopes = xrayScopes(lesson, "Vietnamese");
  const phrase = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "phrase" && scope.text === "đến từ"));
  const den = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "word" && scope.text === "đến"));
  const tu = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "word" && scope.text === "từ"));
  assert.equal(phrase.directMeaning, "to come from; to be from");
  assert.match(phrase.usage, /Tôi đến từ Indiana/);
  assert.equal(phrase.interpretation, "phrase");
  assert.equal(den.interpretation, "standalone");
  assert.match(den.usage, /đến từ/);
  assert.match(tu.syntacticRole, /source, origin/);
});

test("resolves the Vietnamese price question into meaningful X-Ray units", async () => {
  const { analyzeXRayScope, resolveXRayTokenScope, xraySentenceBreakdown } = await loadLessonToolsModule();
  const lesson = {
    id: "price", title: "Price and quantity", skill: "numbers + demonstratives",
    vocabulary: [
      { word: "cuánto", english: "how much", vietnamese: "bao nhiêu" },
      { word: "cuesta", english: "costs", vietnamese: "giá" },
      { word: "esto", english: "this", vietnamese: "cái này" },
    ],
    sentence: { target: "¿Cuánto cuesta esto?", anchor: "How much does this cost?", bridge: "Cái này giá bao nhiêu?", note: "Ask the price of the object being indicated." },
    grammar: { focus: "Cuánto cuesta", target: { pattern: "question word + verb + demonstrative", explanation: "Spanish leads with the quantity question." }, anchor: { pattern: "how much + does + this + cost", explanation: "English adds does to form the question." }, bridge: { pattern: "demonstrative + price + how much", explanation: "Vietnamese asks what amount the object's price is." }, insight: "The languages ask for the same price through different structures." },
  };

  for (const tokenIndex of [0, 1]) assert.equal(resolveXRayTokenScope(lesson, "Vietnamese", tokenIndex)?.text, "Cái này");
  assert.equal(resolveXRayTokenScope(lesson, "Vietnamese", 2)?.text, "giá");
  for (const tokenIndex of [3, 4]) assert.equal(resolveXRayTokenScope(lesson, "Vietnamese", tokenIndex)?.text, "bao nhiêu");

  const breakdown = xraySentenceBreakdown(lesson, "Vietnamese");
  assert.deepEqual(Array.from(breakdown, (scope) => scope.text), ["Cái này", "giá", "bao nhiêu"]);
  const thisOne = analyzeXRayScope(lesson, breakdown[0]);
  const price = analyzeXRayScope(lesson, breakdown[1]);
  const howMuch = analyzeXRayScope(lesson, breakdown[2]);
  assert.equal(thisOne.partOfSpeech, "Demonstrative noun phrase");
  assert.match(thisOne.morphology, /Cái supplies a general object classifier/);
  assert.equal(price.directMeaning, "price; in this sentence, cost");
  assert.equal(howMuch.directMeaning, "how much; how many");
  assert.match(howMuch.morphology, /meaning belongs to the phrase/);
});

test("opens the same X-Ray workspace from navigation and sentence anatomy", async () => {
  const [anatomy, page, workspace] = await Promise.all([
    read("../app/sentence-anatomy.tsx"), read("../app/page.tsx"), read("../app/universal-xray.tsx"),
  ]);
  assert.match(page, /<InteractiveSentence[^>]*lesson=\{lesson\}/);
  assert.match(page, /<UniversalXRay[^>]*lesson=\{lesson\}/);
  assert.match(anatomy, /mode === "xray" \? <XRayWorkspace/);
  assert.match(workspace, /<XRayWorkspace \{\.\.\.props\}/);
  assert.match(workspace, /buildXRayAnalysis\(lesson, active, languages, model\)/);
  assert.match(workspace, /analyzeXRayScope\(lesson, scope\)/);
});

test("authors every part of the Spanish clock sentence without generic X-Ray filler", async () => {
  const { analyzeXRayScope, xrayScopes, xraySentenceBreakdown } = await loadLessonToolsModule();
  const lesson = {
    id: "clock", title: "Clock time", skill: "telling time",
    vocabulary: [
      { word: "hora", english: "time", vietnamese: "giờ" },
      { word: "media", english: "half", vietnamese: "rưỡi" },
      { word: "mañana", english: "morning", vietnamese: "buổi sáng" },
      { word: "tarde", english: "afternoon", vietnamese: "buổi chiều" },
    ],
    sentence: { target: "Son las ocho y media.", anchor: "It is eight thirty.", bridge: "Bây giờ là tám giờ rưỡi.", note: "State the current clock time." },
    grammar: { focus: "Son las", target: { pattern: "ser + article + hour", explanation: "Spanish uses a plural verb and article with hours other than one." }, anchor: { pattern: "it is + time", explanation: "English uses a singular frame." }, bridge: { pattern: "là + number + giờ", explanation: "Vietnamese keeps là stable." }, insight: "The same time is organized through three different frames." },
  };
  const scopes = xrayScopes(lesson, "Spanish");
  for (const token of ["Son", "las", "ocho", "y", "media"]) {
    const analysis = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "word" && scope.text === token));
    assert.doesNotMatch(analysis.partOfSpeech, /Contextual sentence element/);
    assert.doesNotMatch(analysis.directMeaning, /spanish element/i);
    assert.ok(analysis.morphology.length > 25);
    assert.ok(analysis.syntacticRole.length > 25);
  }
  const focus = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "phrase" && scope.text === "Son las"));
  assert.equal(focus.directMeaning, "it is [the plural hour]");
  assert.match(focus.morphology, /third-person plural present of ser/);
  assert.deepEqual(Array.from(xraySentenceBreakdown(lesson, "Spanish"), (scope) => scope.text), ["Son las", "ocho", "y", "media"]);
});

test("avoids generic Spanish X-Ray cards across representative curriculum patterns", async () => {
  const { analyzeXRayScope, xrayScopes } = await loadLessonToolsModule();
  const lessons = [
    { id: "request", title: "Request", skill: "querer + noun", vocabulary: [{ word: "quiero", english: "I want", vietnamese: "tôi muốn", note: "First-person present of querer." }, { word: "agua", english: "water", vietnamese: "nước" }, { word: "por favor", english: "please", vietnamese: "làm ơn" }], sentence: { target: "Quiero agua, por favor.", anchor: "I would like water, please.", bridge: "Tôi muốn nước, làm ơn.", note: "A courteous request." }, grammar: { focus: "Quiero", target: { pattern: "quiero + noun", explanation: "Quiero is the first-person form of querer." }, anchor: { pattern: "I would like + noun", explanation: "English softens the request." }, bridge: { pattern: "tôi + muốn + noun", explanation: "Vietnamese keeps muốn stable." }, insight: "Tone travels through different structures." } },
    { id: "price", title: "Price", skill: "quantity question", vocabulary: [{ word: "cuánto", english: "how much", vietnamese: "bao nhiêu" }, { word: "cuesta", english: "costs", vietnamese: "giá" }, { word: "esto", english: "this", vietnamese: "cái này" }], sentence: { target: "¿Cuánto cuesta esto?", anchor: "How much does this cost?", bridge: "Cái này giá bao nhiêu?", note: "Ask a price." }, grammar: { focus: "Cuánto cuesta", target: { pattern: "question word + verb + demonstrative", explanation: "Spanish leads with the quantity question." }, anchor: { pattern: "how much + does", explanation: "English adds does." }, bridge: { pattern: "demonstrative + price + how much", explanation: "Vietnamese ends with the quantity phrase." }, insight: "Order changes while meaning remains." } },
    { id: "plans", title: "Plans", skill: "ir a + infinitive", vocabulary: [{ word: "mañana", english: "tomorrow", vietnamese: "ngày mai" }, { word: "voy", english: "I am going", vietnamese: "tôi sẽ" }, { word: "visitar", english: "to visit", vietnamese: "thăm" }], sentence: { target: "Mañana voy a visitar a un amigo.", anchor: "Tomorrow I am going to visit a friend.", bridge: "Ngày mai tôi sẽ đi thăm một người bạn.", note: "A near-future plan." }, grammar: { focus: "Voy a visitar", target: { pattern: "ir a + infinitive", explanation: "Voy carries first person and present tense." }, anchor: { pattern: "be going to + infinitive", explanation: "English uses a future frame." }, bridge: { pattern: "time + sẽ + verb", explanation: "Vietnamese uses sẽ." }, insight: "The plan is shared." } },
  ];
  for (const lesson of lessons) {
    for (const scope of xrayScopes(lesson, "Spanish").filter((item) => item.kind === "word")) {
      const analysis = analyzeXRayScope(lesson, scope);
      assert.doesNotMatch(analysis.partOfSpeech, /Contextual sentence element/);
      assert.doesNotMatch(analysis.directMeaning, /spanish element/i);
    }
  }
});

test("ships no generic Spanish word analysis anywhere in the current curriculum", async () => {
  const [{ curriculum }, { analyzeXRayScope, xrayScopes }] = await Promise.all([loadCurriculumModule(), loadLessonToolsModule()]);
  const failures = [];
  for (const lesson of curriculum) {
    for (const scope of xrayScopes(lesson, "Spanish").filter((item) => item.kind === "word")) {
      const analysis = analyzeXRayScope(lesson, scope);
      if (/Contextual sentence element/.test(analysis.partOfSpeech) || /spanish element/i.test(analysis.directMeaning)) failures.push(`${lesson.id}:${scope.text}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("ships no generic Vietnamese word analysis anywhere in the current curriculum", async () => {
  const [{ curriculum }, { analyzeXRayScope, resolveXRayTokenScope, xrayScopes }] = await Promise.all([loadCurriculumModule(), loadLessonToolsModule()]);
  const failures = [];
  for (const lesson of curriculum) {
    for (const scope of xrayScopes(lesson, "Vietnamese").filter((item) => item.kind === "word")) {
      const resolved = resolveXRayTokenScope(lesson, "Vietnamese", scope.tokenStart) || scope;
      const analysis = analyzeXRayScope(lesson, resolved);
      if (/Contextual Vietnamese word/.test(analysis.partOfSpeech) || /vietnamese element/i.test(analysis.directMeaning)) failures.push(`${lesson.id}:${scope.text}->${resolved.text}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("ships no generic English word analysis anywhere in the current curriculum", async () => {
  const [{ curriculum }, { analyzeXRayScope, resolveXRayTokenScope, xrayScopes }] = await Promise.all([loadCurriculumModule(), loadLessonToolsModule()]);
  const failures = [];
  for (const lesson of curriculum) {
    for (const scope of xrayScopes(lesson, "English").filter((item) => item.kind === "word")) {
      const resolved = resolveXRayTokenScope(lesson, "English", scope.tokenStart) || scope;
      const analysis = analyzeXRayScope(lesson, resolved);
      if (/Contextual sentence element/.test(analysis.partOfSpeech) || /english element/i.test(analysis.directMeaning)) failures.push(`${lesson.id}:${scope.text}->${resolved.text}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("derives X-Ray language tabs from authored language realizations", async () => {
  const { analyzeXRayScope, xrayLanguages, xrayScopes } = await loadLessonToolsModule();
  const lesson = {
    id: "extended-stack", title: "Extended stack", skill: "practical pattern",
    vocabulary: [{ word: "soy", english: "I am", vietnamese: "tôi là", translations: { Italian: "io sono" } }],
    sentence: { target: "Soy de Indiana.", anchor: "I am from Indiana.", bridge: "Tôi đến từ Indiana.", translations: { Italian: "Vengo dall'Indiana." }, note: "A shared origin thought." },
    grammar: { focus: "Soy", target: { pattern: "soy + de", explanation: "Spanish pattern." }, anchor: { pattern: "I + am + from", explanation: "English pattern." }, bridge: { pattern: "tôi + đến từ", explanation: "Vietnamese pattern." }, additional: { Italian: { pattern: "venire da + place", explanation: "Italian pattern." } }, insight: "Meaning is shared." },
    xray: { Italian: { units: { "vengo": { meaning: "I come; here, I am from", baseForm: "venire", partOfSpeech: "Finite verb", syntacticRole: "Carries first-person singular and introduces origin with da.", morphology: "Present indicative, first-person singular of the irregular verb venire.", usage: "Vengo da is a natural way to state origin in Italian.", contrast: "Spanish uses soy de; Vietnamese uses đến từ." }, "dall'indiana": { meaning: "from Indiana", baseForm: "da + l'Indiana", partOfSpeech: "Contracted origin phrase", syntacticRole: "Names the place of origin introduced by da.", morphology: "Da combines with the definite article before the place name.", usage: "The contraction belongs to the complete origin expression.", contrast: "English writes from Indiana without an article contraction." } }, preferredPhrases: ["dall'Indiana"] } },
  };
  assert.deepEqual(Array.from(xrayLanguages(lesson, true)), ["Spanish", "English", "Vietnamese", "Italian"]);
  const scopes = xrayScopes(lesson, "Italian");
  assert.ok(scopes.some((scope) => scope.kind === "sentence" && scope.text === "Vengo dall'Indiana."));
  const vengo = analyzeXRayScope(lesson, scopes.find((scope) => scope.kind === "word" && scope.text === "Vengo"));
  assert.equal(vengo.baseForm, "venire");
  assert.equal(vengo.partOfSpeech, "Finite verb");
  assert.doesNotMatch(vengo.directMeaning, /italian element/i);
});

test("composes a finite Daily Lesson with review, vocabulary, application, rotation, and quiet completion", async () => {
  const { createDailyLessonPlan } = await loadLessonToolsModule();
  const makeLesson = (id, word, spanish, english, vietnamese) => ({
    id, title: id, skill: "practical pattern", vocabulary: [{ word, english: word === "voy" ? "I am going" : "I want", vietnamese: word === "voy" ? "tôi sẽ" : "tôi muốn" }],
    sentence: { target: spanish, anchor: english, bridge: vietnamese, note: "A practical thought in context." },
    grammar: { focus: spanish.split(" ").slice(0, 2).join(" "), target: { pattern: "target pattern", explanation: "Target explanation." }, anchor: { pattern: "anchor pattern", explanation: "Anchor explanation." }, bridge: { pattern: "bridge pattern", explanation: "Bridge explanation." }, insight: "The same meaning travels." },
  });
  const review = makeLesson("review", "quiero", "Quiero agua.", "I want water.", "Tôi muốn nước.");
  const current = makeLesson("current", "voy", "Voy a pagar.", "I am going to pay.", "Tôi sẽ trả tiền.");
  const plan = createDailyLessonPlan([review, current], current, ["review"], [], 4);
  assert.equal(plan.review.id, "review");
  assert.equal(plan.newVocabulary.length, 1);
  assert.equal(plan.application.target, "Voy a pagar.");
  assert.deepEqual(Array.from(plan.exercises, (item) => item.scope), ["sentence", "word", "sentence", "phrase"]);
  assert.ok(plan.exercises.some((item) => item.from === "Spanish" && item.to === "English"));
  assert.ok(plan.exercises.some((item) => item.from === "Spanish" && item.to === "Vietnamese"));
  const directions = new Set(Array.from({ length: 6 }, (_, day) => createDailyLessonPlan([review, current], current, [], ["review"], day).exercises.map((item) => `${item.from}->${item.to}`)).flat());
  for (const direction of ["English->Spanish", "Spanish->English", "English->Vietnamese", "Vietnamese->English", "Spanish->Vietnamese", "Vietnamese->Spanish"]) assert.ok(directions.has(direction));
});

test("adds Spanish and Vietnamese reverse recall to every ordinary curriculum lesson", async () => {
  const [{ curriculum }, { createReverseRecallExercises }] = await Promise.all([loadCurriculumModule(), loadLessonToolsModule()]);
  for (const lesson of curriculum) {
    const exercises = createReverseRecallExercises(lesson, true);
    assert.deepEqual(Array.from(exercises, (item) => `${item.from}->${item.to}`), ["Spanish->English", "Vietnamese->English"]);
    for (const exercise of exercises) {
      assert.ok(exercise.prompt.trim(), `${lesson.id} has a source prompt`);
      assert.equal(exercise.answer, lesson.sentence.anchor);
      assert.ok(exercise.accepted.includes(lesson.sentence.anchor));
    }
  }
});

test("keeps the voy X-Ray specific, concise, and transformational", async () => {
  const [{ curriculum }, { analyzeXRayScope, xrayScopes }] = await Promise.all([loadCurriculumModule(), loadLessonToolsModule()]);
  const lesson = curriculum.find((item) => xrayScopes(item, "Spanish").some((scope) => scope.kind === "word" && scope.text.toLocaleLowerCase() === "voy"));
  assert.ok(lesson);
  const scope = xrayScopes(lesson, "Spanish").find((item) => item.kind === "word" && item.text.toLocaleLowerCase() === "voy");
  const analysis = analyzeXRayScope(lesson, scope);
  assert.equal(analysis.baseForm, "ir, “to go”");
  assert.match(analysis.morphology, /first-person singular/i);
  assert.match(analysis.pronunciation, /\/boj\//);
  assert.match(analysis.transformation, /voy.*vas.*va.*vamos.*van/);
  assert.doesNotMatch(JSON.stringify(analysis), /Contextual sentence element|meaningful part of this complete thought/i);
});

test("uses the approved primary navigation language", async () => {
  const [page, daily, xray] = await Promise.all([read("../app/page.tsx"), read("../app/daily-lesson.tsx"), read("../app/universal-xray.tsx")]);
  assert.match(page, /<UniversalXRay/);
  assert.match(page, /"Daily Learning Path" : "Writing System"/);
  assert.match(page, />Language Path<\/button>/);
  assert.match(page, />Writing System<\/button>/);
  assert.match(page, />Expression X-Ray<\/button>/);
  assert.match(await read("../app/language-path.tsx"), /Customize stack/);
  assert.doesNotMatch(page, />Current Lesson<\/button>/);
  assert.doesNotMatch(page, />Today<\/button>|>Course<\/button>|>X-Ray<\/button>/);
  assert.match(daily, /Skip this part for now/);
  assert.match(daily, /The thread is in motion/);
  assert.match(daily, /Return to self-directed learning/);
  assert.match(xray, /aria-label="Expression X-Ray"/);
  assert.match(xray, /Close Expression X-Ray/);
  assert.match(xray, /aria-label="Full expression"/);
  assert.match(xray, /dialog.showModal\(\)/);
  assert.match(xray, /One meaning across languages/);
  assert.match(xray, /Reveal model answer/);
});

test("uses one destination state and offers evidence-based unit placement", async () => {
  const page = await read("../app/page.tsx");
  assert.match(page, /type AppDestination = "lesson" \| "review" \| "path" \| "writing" \| "xray"/);
  assert.match(page, /aria-current=\{visibleDestination === \(studyCommunication \? "lesson"/);
  assert.match(await read("../app/language-path.tsx"), /Check this unit’s foundations/);
  assert.match(page, /const required = unit\.lessons\.length/);
  assert.match(page, /The check never reveals a model before you answer/);
  assert.match(await read("../app/language-path.tsx"), /Customize stack/);
  assert.match(page, /onCancel=\{\(\) => setEditingProfile\(false\)\}/);
});

test("uses provider-neutral outside-practice guidance", async () => {
  const [map, validator] = await Promise.all([read("../app/course-map.ts"), read("../scripts/validate-course-map.mjs")]);
  assert.match(map, /conversational AI you prefer/);
  assert.match(map, /Listen to or watch something in the language/);
  assert.match(map, /someone who knows the language/);
  assert.doesNotMatch(map, /GPT Live/);
  assert.match(validator, /provider-neutral outside practice guidance/);
});

test("derives private ownership only from a server-issued HttpOnly session", async () => {
  const [session, progress, profile, schema, migration] = await Promise.all([
    read("../app/learner-session.ts"),
    read("../app/api/progress/route.ts"),
    read("../app/api/profile/route.ts"),
    read("../db/schema.ts"),
    read("../drizzle/0004_private_learner_identity.sql"),
  ]);
  assert.match(session, /randomBytes\(32\)/);
  assert.match(session, /createHash\("sha256"\)/);
  assert.match(session, /HttpOnly; Secure; SameSite=Lax/);
  assert.match(progress, /learnerForRequest\(request\)/);
  assert.match(profile, /learnerForRequest\(request\)/);
  assert.doesNotMatch(`${progress}\n${profile}`, /x-linguathread-learner-id/);
  assert.match(schema, /learnerSessions/);
  assert.match(schema, /legacyLearnerClaims/);
  assert.match(schema, /references\(\(\) => learners\.id/);
  assert.match(migration, /FOREIGN KEY \(learner_id\) REFERENCES learners\(id\) ON DELETE CASCADE/);
});

test("only the revision-aware profile endpoint may mutate language settings", async () => {
  const [profile, progress, page] = await Promise.all([
    read("../app/api/profile/route.ts"), read("../app/api/progress/route.ts"), read("../app/page.tsx"),
  ]);
  assert.match(profile, /incoming\.revision/);
  assert.match(profile, /status: 409/);
  assert.doesNotMatch(progress, /learnerProfiles|profileJson|body\.profile/);
  assert.doesNotMatch(page, /type: "complete"[^\n]+profile/);
  assert.match(page, /chooseAuthoritativeProfile/);
});

test("fresh installs bootstrap privately and legacy state has a one-time claim path", async () => {
  const [page, route, documentation] = await Promise.all([
    read("../app/page.tsx"),
    read("../app/api/session/route.ts"),
    read("../docs/learner-identity.md"),
  ]);
  assert.match(page, /fetch\("\/api\/session"/);
  assert.match(page, /fetch\("\/api\/profile"/);
  assert.match(page, /if \(!loaded\) return <main className="app-shell launch-loading"/);
  assert.match(page, /if \(launchState === "intro"\) return <FirstLaunchIntro/);
  assert.match(page, /if \(!profile\) return <LanguageSetup/);
  assert.match(route, /onConflictDoNothing\(\)/);
  assert.match(route, /legacyLearnerClaims/);
  assert.match(route, /legacyClaimed/);
  assert.match(documentation, /Cross-device recovery remains disabled until an identity provider is selected/);
});

test("defines the complete CEFR progression from A1 through C2", async () => {
  const source = await read("../app/cefr.ts");
  for (const level of ["A1", "A2", "B1", "B2", "C1", "C2"]) assert.match(source, new RegExp(`level: "${level}"`));
  assert.match(source, /Basic user/);
  assert.match(source, /Independent user/);
  assert.match(source, /Proficient user/);
});

test("multilingual lessons expose quiet optional audio without autoplay", async () => {
  const [preview, readiness, script, audio] = await Promise.all([
    read("../app/multilingual-preview/preview-client.tsx"),
    read("../app/multilingual-preview/readiness.tsx"),
    read("../app/multilingual-preview/script-course-view.tsx"),
    read("../app/listen-button.tsx"),
  ]);
  assert.match(preview, /<ListenButton/);
  assert.match(readiness, /<ListenButton/);
  assert.match(script, /<ListenButton/);
  assert.match(audio, /speechSynthesis\.speak\(utterance\)/);
  assert.doesNotMatch(audio, /autoPlay|autoplay/);
});

test("official course retains its progression while adding optional audio", async () => {
  const [page, sentence, daily, nativeShell] = await Promise.all([
    read("../app/page.tsx"),
    read("../app/sentence-anatomy.tsx"),
    read("../app/daily-lesson.tsx"),
    read("../ios/LinguaThread/ContentView.swift"),
  ]);
  assert.match(page, /failedAttempts < 3/);
  assert.match(page, /createReverseRecallExercises/);
  assert.match(page, /<InteractiveSentence/);
  assert.match(page, /<ListenButton/);
  assert.match(sentence, /<ListenButton/);
  assert.match(daily, /<ListenButton/);
  assert.match(nativeShell, /https:\/\/linguathread\.vercel\.app\//);
  assert.doesNotMatch(nativeShell, /multilingual-preview/);
});

test("every sentence realization exposes audio by language identity, not its descriptive label", async () => {
  const sentence = await read("../app/sentence-anatomy.tsx");
  assert.match(sentence, /speechLanguage\(realization\.language\)/);
  assert.match(sentence, /speechLanguage\(item\.language\)/);
  assert.doesNotMatch(sentence, /speechLanguage\((?:realization|item)\.label\)/);
  assert.match(sentence, /ComparisonChoreography[\s\S]*<ListenButton/);
});

test("highlighted learned-language material remains hearable across daily and literacy paths", async () => {
  const [daily, readiness, script] = await Promise.all([
    read("../app/daily-lesson.tsx"),
    read("../app/multilingual-preview/readiness.tsx"),
    read("../app/multilingual-preview/script-course-view.tsx"),
  ]);
  assert.match(daily, /text=\{plan\.application\.target\} language="es"/);
  assert.match(daily, /text=\{plan\.application\.anchor\} language="en"/);
  assert.match(daily, /text=\{plan\.application\.bridge\} language="vi"/);
  assert.match(readiness, /text=\{foundationContent\[language\]\[objective\]\.text\} language=\{language\}/);
  assert.match(script, /script-choice-row[\s\S]*practice\.phase === "visual"[\s\S]*<ListenButton text=\{choice === unit.answer \? scriptAudioText\(unit\) : choice\}/);
});

test("script prompts always render the matching response control and a correct-answer continuation", async () => {
  const script = await read("../app/multilingual-preview/script-course-view.tsx");
  assert.match(script, /practice\.phase === "visual" \|\| practice\.phase === "sound"/);
  assert.match(script, /className="script-choice-row"/);
  assert.match(script, /<AnswerField label="Write the form requested"/);
  assert.match(script, /canAdvanceScript\(practice\)[\s\S]*>Continue</);
});

test("writing-system inventory is complete, progressive, and assessed in four directions", async () => {
  const [curriculum, inventories, view] = await Promise.all([
    read("../app/writing-system/curriculum.ts"),
    read("../app/writing-system/inventories.ts"),
    read("../app/writing-system/view.tsx"),
  ]);
  for (const language of ["en", "es", "vi", "fr", "pt", "de", "it", "zh", "ja", "ko", "ar", "hi", "ru"]) {
    assert.match(inventories, new RegExp(`\\n ${language}: \\[`));
  }
  for (const direction of ["recognize", "sound-form", "form-sound", "input"]) assert.match(curriculum, new RegExp(`direction: "${direction}"`));
  assert.match(view, /Complete inventory/);
  assert.match(view, /inventoryEvidence/);
  assert.match(view, /Locked/);
  assert.match(view, /choiceAudio/);
  assert.match(view, /v\.version >= \(\(language === "es" \|\| language === "vi"\) \? 6 : 5\)/);
  assert.match(view, /v\.inventory\.length/);
});

test("native speech callbacks encode scalar request identifiers without JSONSerialization crashes", async () => {
  const nativeShell = await read("../ios/LinguaThread/ContentView.swift");
  assert.match(nativeShell, /JSONEncoder\(\)\.encode\(requestID\)/);
  assert.doesNotMatch(nativeShell, /JSONSerialization\.data\(withJSONObject: payload\)/);
});
