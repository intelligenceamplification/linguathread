import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
const file = path => readFile(new URL(`../${path}`, import.meta.url));
const json = async path => JSON.parse(await file(path));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

test("Build 30 maps all 262 approved assets on web and iPhone without losing the X-ray build", async () => {
  const web = await json("public/audio/packs/approved.json");
  const native = await json("public/audio/native/library.json");
  const seed = await json("ios/LinguaThread/NativeAudio/manifest.json");
  const rows = native.clips.filter(clip => clip.id.startsWith("dot30-"));
  const browser = new Map(web.clips.filter(clip => clip.id.startsWith("dot30-")).map(clip => [clip.id, clip]));
  assert.equal(rows.length, 263);
  assert.equal(browser.size, 263);
  assert.equal(new Set(rows.map(clip => clip.sha256)).size, 262);
  assert.equal(web.packVersion, native.packVersion);
  assert.ok(seed.packVersion && seed.inventorySha256);
  for (const clip of rows) {
    const webUrl = "/audio/native/assets/" + clip.file;
    assert.deepEqual(browser.get(clip.id), { ...clip, url: webUrl });
    assert.equal(clip.qualityCheck, "human-text-pace-clarity");
    assert.equal(clip.voiceApprovalBasis, "explicit-listening-approval");
    assert.equal(sha(await file("public" + webUrl)), clip.sha256);
    assert.ok(!native.blockedAudioSha256.includes(clip.sha256));
  }
  assert.equal(rows.filter(clip => clip.language === "es" && clip.legacyVoiceReplacement).length, 220);
  assert.equal(seed.clips.length, 114); // Build 36 deliberately scoped the signed seed; full hosted catalog remains intact.
  const slow = rows.filter(clip => clip.language === "es" && clip.normalTempo === .84);
  const planned = await json("audio/spanish-dora-listening-overrides.json");
  assert.deepEqual(slow.map(clip => clip.sha256).sort(), planned.approvedClipSha256);
});
