// Regenerate whenever either release audio catalog changes. Only assets
// reviewed, byte-identical and selectable in both catalogs are eligible.
import { readFileSync, writeFileSync } from "node:fs";
const web = JSON.parse(readFileSync(new URL("../public/audio/packs/approved.json", import.meta.url)));
const ios = JSON.parse(readFileSync(new URL("../public/audio/native/library.json", import.meta.url)));
const normalize = text => text.normalize("NFC").trim().replace(/\s+/g," ");
const key = clip => clip.language + "\0" + normalize(clip.text);
const blocked = new Set([...web.blockedAudioSha256, ...ios.blockedAudioSha256]);
const eligible = c => Boolean(c.reviewedAt) && !blocked.has(c.sha256) && c.normalizedText === normalize(c.text);
const native = new Set(ios.clips.filter(eligible).map(c => key(c) + "\0" + c.sha256));
const pairs = web.clips.filter(c => eligible(c) && native.has(key(c) + "\0" + c.sha256));
pairs.sort((a,b) => Number(Boolean(b.preferred)) - Number(Boolean(a.preferred)) ||
  b.reviewedAt.localeCompare(a.reviewedAt) || a.sha256.localeCompare(b.sha256));
const selected = new Map();
for (const clip of pairs) if (!selected.has(key(clip))) selected.set(key(clip), clip.sha256);
const file = new URL("../app/shared-context-audio-hashes.json", import.meta.url);
const contents = JSON.stringify([...new Set(selected.values())].sort(),null,2)+"\n";
if (process.argv.includes("--check")) {
  if (readFileSync(file,"utf8") !== contents) throw new Error("Run scripts/build-context-audio-index.mjs after updating either catalog.");
} else writeFileSync(file, contents);
console.log("Shared reviewed context assets:", selected.size);
