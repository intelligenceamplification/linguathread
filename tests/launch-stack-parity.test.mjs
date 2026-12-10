import assert from "node:assert/strict";
import test from "node:test";
import { activeSelections, launchProfileView, normalizeLanguageProfile } from "../app/language-profile.ts";

test("stale desktop and mobile profiles expose only the released stack without deleting history", () => {
  const raw = normalizeLanguageProfile({ native: "English", second: "Korean", secondConfidence: "strong",
    additional: ["Mandarin Chinese", "Vietnamese", "Spanish", "French"] }, 500);
  const original = structuredClone(raw);
  const live = launchProfileView(raw);
  assert.deepEqual(activeSelections(live).map(item => item.language), ["Vietnamese", "Spanish"]);
  assert.equal(live.native, "English");
  assert.equal(live.second, "Vietnamese");
  assert.equal(live.secondConfidence, "developing");
  assert.deepEqual(live.additional, ["Spanish"]);
  assert.deepEqual(raw, original);
});

test("an old tentative anchor is hidden while active and paused release choices retain their status", () => {
  const raw = normalizeLanguageProfile({ native: "Mandarin Chinese", second: "Spanish", additional: ["Korean"],
    selections: [{ language: "Vietnamese", priority: 4, status: "paused" }] }, 500);
  const live = launchProfileView(raw);
  assert.equal(live.native, "English");
  assert.deepEqual(live.selections.map(item => [item.language, item.status]), [["Spanish", "active"], ["Vietnamese", "paused"]]);
  assert.equal(raw.native, "Mandarin Chinese");
  assert.ok(raw.selections.some(item => item.language === "Korean"));
});

test("the Language Path stack hides the two paused tentative cards shown on desktop", () => {
  const raw = normalizeLanguageProfile({
    native: "English", second: "Vietnamese", additional: ["Spanish"], selections: [
      { language: "Vietnamese", priority: 0, status: "active" },
      { language: "Spanish", priority: 1, status: "active" },
      { language: "Mandarin Chinese", priority: 2, status: "paused" },
      { language: "Korean", priority: 3, status: "paused" },
    ],
  }, 127);
  const display = launchProfileView(raw);
  assert.deepEqual([display.native, ...display.selections.map(item => item.language)], ["English", "Vietnamese", "Spanish"]);
  assert.deepEqual(raw.selections.slice(2).map(item => item.status), ["paused", "paused"]);
});
