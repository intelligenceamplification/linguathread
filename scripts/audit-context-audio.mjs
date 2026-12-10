// Pass the published curriculum and regenerated all-language inventory from
// export-native-audio-inventory.mjs. Optionally pass the Python edge scanner with a local FFmpeg decoder.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { audioContextParts, normalizeAudioText, vocabularySentenceModel } from "../app/audio-pack.ts";
const [curriculumFile, inventoryFile, output, scanner] = process.argv.slice(2);
if (!curriculumFile || !inventoryFile || !output) throw new Error("Usage: node scripts/audit-context-audio.mjs CURRICULUM.json INVENTORY.json REPORT.json [EDGE_SCANNER]");
const local = name => fileURLToPath(new URL("../" + name, import.meta.url));
const json = name => JSON.parse(readFileSync(name, "utf8"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const curriculum = json(curriculumFile), inventory = json(inventoryFile);
if (curriculum.source !== "published" || inventory.sourceLessonCount !== curriculum.lessons.length ||
    inventory.publishedCurriculumSha256 !== hash(readFileSync(curriculumFile))) throw new Error("Inventory/curriculum mismatch");
const sharedContext = new Set(json(local("app/shared-context-audio-hashes.json")));
const defects = json(local("audio/known-audio-defects.json")).defects;
const files = new Map();
const key = (language, text) => language + "\0" + normalizeAudioText(text);
const catalogs = ["audio/packs/approved.json", "audio/native/library.json"].map(name => {
  const pack = json(local("public/" + name)), blocked = new Set(pack.blockedAudioSha256);
  const index = new Map();
  for (const clip of pack.clips) {
    const path = clip.url.startsWith("linguathread-audio:") ? "/audio/native/assets/" + clip.url.split("/").at(-1) : clip.url;
    const file = local("public" + path);
    if (!files.has(file)) files.set(file, existsSync(file) ? hash(readFileSync(file)) : null);
    if (blocked.has(clip.sha256) || files.get(file) !== clip.sha256) continue;
    const id = key(clip.language, clip.text);
    index.set(id, [...(index.get(id) || []), { ...clip, file }]);
  }
  return {blocked, index, clips: pack.clips};
});
const [web, ios] = catalogs;
const shared = (language, text) => {
  const id = key(language, text);
  const native = new Set((ios.index.get(id) || []).filter(c => c.reviewedAt).map(c => c.sha256));
  return (web.index.get(id) || []).filter(c => c.reviewedAt && native.has(c.sha256));
};
const edges = new Map();
const scanned = [...files].filter(([, sha]) => sha).map(([file]) => file);
if (scanner) {
  const scan = spawnSync(scanner, {input: scanned.join("\n") + "\n", encoding: "utf8", maxBuffer: 8 * 1024 * 1024});
  const lines = scan.stdout?.trimEnd().split("\n");
  if (scan.status !== 0 || !lines || lines.length !== scanned.length) throw new Error("Edge scanner failed: " + (scan.stderr || scan.error));
  scanned.forEach((f,i) => {
    const [flags, duration, attack, tail, peaks] = lines[i].split("\t");
    edges.set(f, {flags: flags.split(",").filter(Boolean), duration: Number(duration), attack: Number(attack), tail: Number(tail), peaks: Number(peaks)});
  });
}
const full = new Map(curriculum.lessons.map(l => [l.id,l.sentence]));
const sentenceField = {en:"anchor",es:"target",vi:"bridge"};
const flagged = new Set(defects.map(d => key(d.language,d.text)));
const byArea = {};
const options = [], listen = [], catalogGaps = [];
for (const item of inventory.items) {
  const {language,text,sources} = item, id = key(language,text);
  const available = catalogs.map(c => c.index.get(id) || []);
  for (const group of new Set(sources.map(source => source.startsWith("foundation:") ? "preview foundation"
    : full.has(source.split(":")[0]) ? source.split(":")[1] : source.includes(":inventory:") ? "writing drills" : "writing and script models"))) {
    const counts = byArea[group] ||= {checked:0, webExact:0, iosExact:0};
    counts.checked++; counts.webExact += Number(Boolean(available[0].length)); counts.iosExact += Number(Boolean(available[1].length));
  }
  const recorded = [...new Map(available.flat().map(c => [c.sha256,c])).values()];
  const risk = recorded.filter(c => edges.get(c.file)?.flags.length).map(c => ({id:c.id,sha256:c.sha256,reviewed:Boolean(c.reviewedAt),...edges.get(c.file)}));
  const exact = shared(language,text);
  const pinned = vocabularySentenceModel(text,language);
  const candidates = [...new Set(sources.map(s => full.get(s.split(":")[0])?.[sentenceField[language]]).filter(Boolean))]
    .filter(s => key(language,s) !== id && audioContextParts(s,text).some(p => p.highlight))
    .flatMap(s => shared(language,s).filter(c => sharedContext.has(c.sha256) && !edges.get(c.file)?.flags.some(f => ["decode-error","no-detectable-speech","peak-review"].includes(f))));
  const row = {language,text,sources,webExact:available[0].length,iosExact:available[1].length,reviewedSharedExact:exact.length,
    knownDefect:flagged.has(id), pinnedContext:pinned, candidateContext:candidates[0] && {text:candidates[0].text,sha256:candidates[0].sha256}};
  if (risk.length) listen.push({ ...row, risk });
  if (pinned || (candidates.length && !exact.length && (!available[0].length || !available[1].length || risk.length || flagged.has(id)))) options.push(row);
  if (flagged.has(id) && !exact.length || Boolean(available[0].length) !== Boolean(available[1].length)) catalogGaps.push(row);
}
const blocked = new Set([...web.blocked, ...ios.blocked, ...defects.filter(x => x.status === "blocked").map(x => x.sha256)]);
const includedBlocked = catalogs.flatMap(c => c.clips.filter(x => blocked.has(x.sha256)).map(x => x.id));
const result = {lessonCount:curriculum.lessons.length, inventoryTexts:inventory.items.length, webCatalogEntries:web.clips.length, iosCatalogEntries:ios.clips.length,
  filesChecked:files.size, missingFiles:[...files].filter(([,sha])=>!sha).map(([file])=>file.replace(local(""),"")),
  badHashes:catalogs.flatMap(c => c.clips.filter(x => {
    const path = x.url.startsWith("linguathread-audio:") ? "/audio/native/assets/" + x.url.split("/").at(-1) : x.url;
    const actual = files.get(local("public" + path));
    return actual && actual !== x.sha256;
  }).map(x=>x.id)), includedBlocked, audioScanned:edges.size, byArea, options, listen, catalogGaps};
writeFileSync(output, JSON.stringify(result,null,2)+"\n");
console.log(JSON.stringify({lessonCount:result.lessonCount, inventoryTexts:result.inventoryTexts, filesChecked:files.size, missing:result.missingFiles.length,
  badHashes:result.badHashes.length, includedBlocked:includedBlocked.length, audioScanned:edges.size, riskTexts:listen.length, options:options.length, gaps:catalogGaps.length}));
