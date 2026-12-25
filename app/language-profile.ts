export const supportedLanguageNames = [
  "English", "Spanish", "Vietnamese", "French", "Portuguese", "German",
  "Italian", "Mandarin Chinese", "Japanese", "Korean", "Arabic", "Hindi", "Russian",
] as const;

// Launch choices are separate from persisted names: never erase older selections.
export const launchLearningLanguages = ["English", "Spanish", "Vietnamese"] as const;
export const launchLanguageChoices = launchLearningLanguages;

export type LanguageName = typeof supportedLanguageNames[number];
export type Confidence = "developing" | "comfortable" | "strong";
export type LanguageStatus = "active" | "paused";
export type StartingChoice = "foundations" | "check";

export type LanguageSelection = {
  language: LanguageName;
  status: LanguageStatus;
  priority: number;
  communicationStart: StartingChoice;
  writingStart: StartingChoice;
  addedAt: number;
};

export type LanguageProfile = {
  schemaVersion: 2;
  revision: number;
  modifiedAt: number;
  syncPending?: boolean;
  englishCourseOptIn?: boolean;
  communicationPrimary?: "Spanish" | "Vietnamese";
  native: LanguageName;
  second: LanguageName | null;
  secondConfidence: Confidence | null;
  additional: LanguageName[];
  selections: LanguageSelection[];
};

const supported = new Set<string>(supportedLanguageNames);
const launchChoices = new Set<string>(launchLanguageChoices);

export function isLaunchLanguageName(value: string): boolean {
  return launchChoices.has(value);
}

/** View-only projection. Keep tentative languages and their progress in storage. */
export function launchProfileView(profile: LanguageProfile): LanguageProfile {
  const native = isLaunchLanguageName(profile.native) ? profile.native : "English";
  const selections = profile.selections.filter((item) => isLaunchLanguageName(item.language) && item.language !== native);
  if (native === profile.native && selections.length === profile.selections.length) return profile;
  const second = profile.second && selections.some((item) => item.language === profile.second && item.status === "active") ? profile.second : null;
  return normalizeLanguageProfile({
    ...profile, native, selections, second,
    secondConfidence: second ? profile.secondConfidence : null,
    additional: selections.filter((item) => item.status === "active" && item.language !== second).map((item) => item.language),
  }, profile.modifiedAt)!;
}
const confidence = new Set<Confidence>(["developing", "comfortable", "strong"]);

function language(value: unknown): LanguageName | null {
  return typeof value === "string" && supported.has(value) ? value as LanguageName : null;
}

function integer(value: unknown, fallback = 0) {
  return Number.isInteger(value) && Number(value) >= 0 ? Number(value) : fallback;
}

export function normalizeLanguageProfile(value: unknown, migrationTime = Date.now()): LanguageProfile | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Partial<LanguageProfile> & { native?: unknown; second?: unknown; additional?: unknown; secondConfidence?: unknown };
  const native = language(source.native);
  if (!native) return null;
  const second = language(source.second);
  const legacyAdditional = Array.isArray(source.additional) ? source.additional.map(language).filter((item): item is LanguageName => Boolean(item)) : [];
  const ordered = [...new Set([...(second ? [second] : []), ...legacyAdditional])].filter(item => item !== native);
  const incoming = Array.isArray(source.selections) ? source.selections : [];
  const byLanguage = new Map<LanguageName, LanguageSelection>();
  for (const [index, item] of incoming.entries()) {
    if (!item || typeof item !== "object") continue;
    const name = language(item.language);
    if (!name || name === native || byLanguage.has(name)) continue;
    byLanguage.set(name, {
      language: name,
      status: item.status === "paused" ? "paused" : "active",
      priority: integer(item.priority, index),
      communicationStart: item.communicationStart === "check" ? "check" : "foundations",
      writingStart: item.writingStart === "check" ? "check" : "foundations",
      addedAt: integer(item.addedAt, migrationTime),
    });
  }
  for (const [index, name] of ordered.entries()) if (!byLanguage.has(name)) byLanguage.set(name, {
    language: name, status: "active", priority: index,
    communicationStart: "foundations", writingStart: "foundations", addedAt: migrationTime,
  });
  const selections = [...byLanguage.values()].sort((a, b) => a.priority - b.priority || a.addedAt - b.addedAt)
    .map((item, priority) => ({ ...item, priority }));
  const active = selections.filter(item => item.status === "active").map(item => item.language);
  const activeSecond = second && active.includes(second) ? second : active[0] || null;
  const revision = source.schemaVersion === 2 ? integer(source.revision) : 0;
  const modifiedAt = source.schemaVersion === 2 ? integer(source.modifiedAt, migrationTime) : migrationTime;
  const secondConfidence = activeSecond && confidence.has(source.secondConfidence as Confidence)
    ? source.secondConfidence as Confidence : activeSecond ? "developing" : null;
  return {
    schemaVersion: 2, revision, modifiedAt, syncPending: source.syncPending === true,
    ...(source.englishCourseOptIn === true ? { englishCourseOptIn: true } : {}),
    ...(source.communicationPrimary === "Spanish" || source.communicationPrimary === "Vietnamese" ? { communicationPrimary: source.communicationPrimary } : {}),
    native, second: activeSecond, secondConfidence,
    additional: active.filter(item => item !== activeSecond), selections,
  };
}

export function activeSelections(profile: LanguageProfile) {
  return profile.selections.filter(item => item.status === "active").sort((a, b) => a.priority - b.priority);
}

export function updateSelections(profile: LanguageProfile, selections: LanguageSelection[], now = Date.now()): LanguageProfile {
  return normalizeLanguageProfile({
    ...profile,
    schemaVersion: 2,
    revision: profile.revision + 1,
    modifiedAt: now,
    syncPending: true,
    selections,
    second: selections.find(item => item.status === "active")?.language || null,
    additional: selections.filter(item => item.status === "active").slice(1).map(item => item.language),
  }, now)!;
}

export function chooseAuthoritativeProfile(local: LanguageProfile | null, remote: LanguageProfile | null) {
  if (!local) return remote;
  if (!remote) return local;
  if (local.syncPending && local.revision >= remote.revision) return local;
  if (local.revision !== remote.revision) return local.revision > remote.revision ? local : remote;
  return local.modifiedAt >= remote.modifiedAt ? local : remote;
}

export function markProfileSynchronized(profile: LanguageProfile) {
  return { ...profile, syncPending: false };
}

export function newLanguageProfile(now = Date.now()): LanguageProfile {
  return normalizeLanguageProfile({
    schemaVersion: 2, revision: 0, modifiedAt: now,
    native: "English", second: "Vietnamese", secondConfidence: "developing", additional: ["Spanish"],
  }, now)!;
}

/** Both communication paths use English explanations, independent of a
 * learner's native language. Legacy two-language profiles keep Spanish first. */
export type CommunicationLanguage = "Spanish" | "Vietnamese";
export function activeCommunicationLanguages(profile: LanguageProfile): CommunicationLanguage[] {
  if (profile.native !== "English" && profile.englishCourseOptIn !== true) return [];
  const selected = activeSelections(profile).map(item => item.language).filter((item): item is CommunicationLanguage => item === "Spanish" || item === "Vietnamese");
  const preferred = profile.communicationPrimary || (selected.includes("Spanish") ? "Spanish" : selected[0]);
  return preferred && selected.includes(preferred) ? [preferred,...selected.filter(item => item !== preferred)] : selected;
}
export function canStudySpanish(profile: LanguageProfile): boolean { return activeCommunicationLanguages(profile).includes("Spanish"); }
export function canStudyVietnamese(profile: LanguageProfile): boolean { return activeCommunicationLanguages(profile).includes("Vietnamese"); }
export type CourseEntry =
  | { kind: "communication"; language: CommunicationLanguage; start: StartingChoice }
  | { kind: "writing"; language: "en" | "es" | "vi"; name: "English" | "Spanish" | "Vietnamese" }
  | { kind: "path" };

export function courseEntry(profile: LanguageProfile): CourseEntry {
  const projected = launchProfileView(profile);
  const target = activeCommunicationLanguages(projected)[0];
  if (target) return { kind: "communication", language: target, start: activeSelections(projected).find(item => item.language === target)?.communicationStart || "foundations" };
  const first = activeSelections(projected)[0];
  if (!first) return { kind: "path" };
  if (first.language === "English") return { kind: "writing", language: "en", name: "English" };
  if (first.language === "Spanish") return { kind: "writing", language: "es", name: "Spanish" };
  if (first.language === "Vietnamese") return { kind: "writing", language: "vi", name: "Vietnamese" };
  return { kind: "path" };
}

export function courseEntryLabel(entry: CourseEntry): string {
  if (entry.kind === "writing") return `Open ${entry.name} writing path`;
  if (entry.kind === "communication") return entry.start === "check" ? `Check my ${entry.language} foundations` : `Begin ${entry.language} foundations`;
  return "Open Language Path";
}
