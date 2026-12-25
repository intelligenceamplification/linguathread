import sharedContextAudioHashes from "./shared-context-audio-hashes.json" with { type: "json" };
import type { FoundationLanguage } from "./multilingual-foundation";

export type ApprovedAudioClip = {
  id: string;
  language: FoundationLanguage;
  text: string;
  normalizedText: string;
  url: string;
  sha256: string;
  reviewedAt?: string;
  sampledBatchApproval?: { batchId: string; approvedAt: string };
  voice?: "male" | "female";
  preferred?: boolean;
  legacyVoiceReplacement?: boolean;
};

export type ApprovedAudioPack = {
  schemaVersion: 1;
  packVersion: string;
  model: string;
  approvedAt: string | null;
  clips: ApprovedAudioClip[];
  blockedAudioSha256?: string[];
};

const sharedContextAudio = new Set(sharedContextAudioHashes);

let packPromise: Promise<ApprovedAudioPack | null> | null = null;
let packRequestedAt = 0;

type NativeAudioWindow = Window & { __LINGUATHREAD_NATIVE_AUDIO_PACK__?: ApprovedAudioPack; webkit?: { messageHandlers?: { linguathreadAudio?: { postMessage: (payload: unknown) => void } } } };
let nativeRefresh: Promise<void> | null = null;

function refreshNativeLibrary() {
  if (nativeRefresh) return nativeRefresh;
  const native = (window as NativeAudioWindow).webkit?.messageHandlers?.linguathreadAudio;
  if (!native) return Promise.resolve();
  nativeRefresh = new Promise<void>((resolve) => {
    const finish = () => { window.removeEventListener("linguathread:native-audio-library-ready", finish); window.clearTimeout(timeout); nativeRefresh = null; resolve(); };
    const timeout = window.setTimeout(finish, 13_000);
    window.addEventListener("linguathread:native-audio-library-ready", finish, { once: true });
    try { native.postMessage({ action: "refreshLibrary" }); } catch { finish(); }
  });
  return nativeRefresh;
}

export function nativeAudioLessonWindow(course: Array<{ id: string; level: string; unit: number }>, currentId: string, reviewIds: string[] = []) {
  const current = course.find((lesson) => lesson.id === currentId);
  if (!current) return [];
  const units = [...new Set(course.map((lesson) => `${lesson.level}:${lesson.unit}`))];
  const start = units.indexOf(`${current.level}:${current.unit}`);
  const windowUnits = new Set(units.slice(start, start + 2));
  const known = new Set(course.map((lesson) => lesson.id));
  return [...new Set([...course.filter((lesson) => windowUnits.has(`${lesson.level}:${lesson.unit}`)).map((lesson) => lesson.id), ...reviewIds.filter((id) => known.has(id))])].slice(0, 16);
}

export function prepareNativeAudioWindow(course: Array<{ id: string; level: string; unit: number }>, currentId: string, reviewIds: string[] = []) {
  if (!requiresNativeApprovedAudio("es") || nativeAudioNeedsUpdate("es")) return;
  const lessonIds = nativeAudioLessonWindow(course, currentId, reviewIds);
  if (lessonIds.length) (window as NativeAudioWindow).webkit?.messageHandlers?.linguathreadAudio?.postMessage({ action: "prepareLessons", lessonIds });
}

export function requiresNativeApprovedAudio(language: FoundationLanguage) {
  return typeof window !== "undefined" && (language === "es" || language === "vi") && Boolean(
    (window as NativeAudioWindow).__LINGUATHREAD_NATIVE_AUDIO_PACK__ || (window as NativeAudioWindow).webkit?.messageHandlers?.linguathreadAudio,
  );
}

export function mayUseDeviceVoice(language: FoundationLanguage) {
  // The three launch languages use recorded audio or stay readable as text.
  // Do not silently substitute a device voice after a recording fails.
  return !["en", "es", "vi"].includes(language) && !requiresNativeApprovedAudio(language);
}

export function nativeAudioNeedsUpdate(language: FoundationLanguage) {
  return requiresNativeApprovedAudio(language) && !(window as NativeAudioWindow).__LINGUATHREAD_NATIVE_AUDIO_PACK__;
}

function selectClip(pack: ApprovedAudioPack | null, text: string, language: FoundationLanguage) {
  if (!pack?.approvedAt) return null;
  const normalized = normalizeAudioText(text);
  const blocked = new Set(pack.blockedAudioSha256 ?? []);
  const matches = pack.clips.filter((clip) => clip.language === language && clip.normalizedText === normalized && !blocked.has(clip.sha256));
  const reviewed = matches.filter((clip) => Boolean(clip.reviewedAt));
  const preferred = reviewed.filter((clip) => clip.preferred);
  const ranked = preferred.length ? preferred : reviewed.length ? reviewed : matches;
  const candidates = language === "es" && ranked.some(clip => clip.legacyVoiceReplacement)
    ? [...ranked, ...matches.filter(clip => clip.voice === "male" && !ranked.includes(clip))]
    : ranked;
  return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null;
}

export function normalizeAudioText(text: string) {
  return text.normalize("NFC").trim().replace(/\s+/g, " ");
}

// A sampled batch supports an explicitly labelled sentence model only when it
// actually contains the requested phrase, not an unrelated lesson sentence.
export function audioContextParts(text: string, phrase: string, allowCuePunctuation = true) {
  const context = normalizeAudioText(text);
  const wanted = normalizeAudioText(phrase);
  if (!wanted || !/[\p{L}\p{N}]/u.test(wanted)) return [];
  // Daily vocabulary cues may omit internal punctuation in their own lesson sentence.
  // Preserve word boundaries and every word; sentence-ending punctuation is not optional.
  const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = allowCuePunctuation ? escaped.replace(/(?<=[\p{L}\p{M}\p{N}'”’"]) (?=[\p{L}\p{M}\p{N}])/gu, "[,;:]? ") : escaped;
  const matches = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${pattern}(?![\\p{L}\\p{M}\\p{N}])`, "giu");
  const parts: { text: string; highlight: boolean }[] = [];
  let offset = 0;
  for (const match of context.matchAll(matches)) {
    if (match.index > offset) parts.push({text: context.slice(offset, match.index), highlight: false});
    parts.push({text: match[0], highlight: true});
    offset = match.index + match[0].length;
  }
  if (offset < context.length) parts.push({text: context.slice(offset), highlight: false});
  return parts;
}

function containsWholePhrase(text: string, phrase: string) {
  return audioContextParts(text, phrase, false).some(part => part.highlight);
}

const approvedSpanishVocabularyContexts: Readonly<Record<string, { text: string; sha256: string }>> = {
  "de": {
    text: "Soy de Indiana.",
    sha256: "5ed8ab8732b55399369cc433d51b8146f03f9ea02d1e898536c8d70d1688c6fd"
  },
  "al": {
    "text": "¿Este autobús lleva al centro?",
    "sha256": "983465fab70ed2e083c66b71fc4f113f6340590aa808b4d54c5baf7d2a9a324e"
  },
  "si": {
    "text": "Si cambia el horario, te avisaré enseguida.",
    "sha256": "ed6c8044c6d14326ad09b248f0d95b5e12d78df79def61bb7f06f46867d111f3"
  },
  "me": {
    "text": "Me llamo Desmond.",
    "sha256": "6b0679d2ce032c6bc38ff580566d93a7428c38a2108d4c8d9e01e94e98687ab8"
  },
  "llamo": {
    "text": "Me llamo Desmond.",
    "sha256": "6b0679d2ce032c6bc38ff580566d93a7428c38a2108d4c8d9e01e94e98687ab8"
  },
  "café": {
    "text": "¿Quieres tomar un café mañana?",
    "sha256": "fe053697428b611ecbb3ce9535e028f6e3d087f1fd2c2481d6c6b0dbfe9769a1"
  },
  "hoy": {
    "text": "Hoy hace frío y llueve.",
    "sha256": "df55e363401b8fa3268ccfaf366978cde25004cb4a153022966d75de3cb11152"
  },
  "mudé": {
    "text": "Me mudé de ciudad cuando tenía veinte años.",
    "sha256": "ce150d914222d7f87606fae7595b4dc6b08efb9e2270ceba20d3452e1a848c03"
  },
  "ciudad": {
    "text": "Me mudé de ciudad cuando tenía veinte años.",
    "sha256": "ce150d914222d7f87606fae7595b4dc6b08efb9e2270ceba20d3452e1a848c03"
  },
  "leía cuando": {
    "text": "Leía cuando sonó el teléfono.",
    "sha256": "02b220700ab24fa3c44df59c09fa0aef9f76e57eb2333f7c89017152b2ce490d"
  },
  "varias": {
    "text": "He viajado solo varias veces.",
    "sha256": "c89e4daddbf9a2249c7f7db2b8520226e45486de52eb03c4b3f386896437c03e"
  },
  "este": {
    "text": "¿Este autobús lleva al centro?",
    "sha256": "983465fab70ed2e083c66b71fc4f113f6340590aa808b4d54c5baf7d2a9a324e"
  },
  "era": {
    "text": "Cuando era pequeño, vivía cerca del río.",
    "sha256": "3e221ba5449d0fc91fadc53ef26fc10d596784dd88829a54d342e0e28de73d1e"
  },
  "vivía": {
    "text": "Cuando era pequeño, vivía cerca del río.",
    "sha256": "3e221ba5449d0fc91fadc53ef26fc10d596784dd88829a54d342e0e28de73d1e"
  },
  "veces": {
    "text": "He viajado solo varias veces.",
    "sha256": "c89e4daddbf9a2249c7f7db2b8520226e45486de52eb03c4b3f386896437c03e"
  }
};

type VocabularyContext = { text: string; sha256: string; focus?: string; preferSentence?: boolean };

const foundationVocabularyContexts: Partial<Record<FoundationLanguage, Record<string, VocabularyContext>>> = {
  en: {
    i: { text: "I am from Indiana.", sha256: "bbadbd643c06a9ac9d2c8e560ecb01a3a4f43eb60c57a1873fd4da98365e5675", focus: "I", preferSentence: true },
    you: { text: "Can you speak more slowly?", sha256: "60f803b95b920b1af7d828c419eba0f5edd8e1b3df03c36f50451e50870e003f" },
  },
  vi: {
    "bạn": { text: "Bạn có thể nói chậm hơn không?", sha256: "5b587e26f8ab3dcfc64d0d3214c76f356f23443d7a1468015c3ea3163a9fcc49" },
    "mình / tôi": { text: "Mình đến từ Indiana.", sha256: "e4c5068c93948addbb47eae9e2211b0c93ff9e25bc3b7e497979f0d0c8973904", focus: "mình" },
  },
};

function foundationVocabularyContext(text: string, language: FoundationLanguage) {
  const contexts = foundationVocabularyContexts[language];
  const key = normalizeAudioText(text).toLowerCase();
  const model = contexts && Object.hasOwn(contexts, key) ? contexts[key] : undefined;
  const focus = model?.focus ?? key;
  return model && key.split(/\s*[\/／]\s*/).includes(focus.toLowerCase()) && containsWholePhrase(model.text, focus) ? model : undefined;
}

export function vocabularyContextFocus(text: string, language: FoundationLanguage) {
  return foundationVocabularyContext(text, language)?.focus ?? text;
}

const foundationVocabularyExact: Partial<Record<FoundationLanguage, Record<string, string>>> = {
  en: { "I am": "2de3aabf51c7d289210677d77c4ccf181e070e489ce7fde7cc994cf682e0ef40" },
  vi: { "mình là": "c7a3783f6b6633835ec8c06720acea58022304573cc338e6f4aa2e3f3cc29d0d", "tôi là": "42b82d77593f259e24639bdd50bd3eed2caebcd2477a6a58d315a15d96a0ccb1" },
};

export function vocabularyNeedsReviewedAudio(text: string, language: FoundationLanguage) {
  return Boolean(foundationVocabularyContext(text, language) || foundationVocabularyExact[language]?.[normalizeAudioText(text)]) ||
    (language === "vi" && normalizeAudioText(text).toLowerCase() === "mình là / tôi là");
}

const approvedVietnameseVocabularyContexts: Readonly<Record<string, { text: string; sha256: string }>> = {
  gia: {
    text: "Gia đình tôi sống gần đây.",
    sha256: "b1f583ab9f5c90cb439538469b10ade3818bd4843b1e127506771bb7ae004ada"
  }
};

function vocabularySentenceAsset(text: string, language: FoundationLanguage) {
  const contexts = language === "es" ? approvedSpanishVocabularyContexts : language === "vi" ? approvedVietnameseVocabularyContexts : undefined;
  if (!contexts) return undefined;
  const wanted = normalizeAudioText(text).toLocaleLowerCase();
  const model = Object.hasOwn(contexts, wanted) ? contexts[wanted] : undefined;
  return model && containsWholePhrase(model.text, wanted) ? model : undefined;
}

export function vocabularySentenceModel(text: string, language: FoundationLanguage) {
  return (foundationVocabularyContext(text, language) ?? vocabularySentenceAsset(text, language))?.text;
}

export function approvedAudioFor(text: string, language: FoundationLanguage, contextText?: string, vocabulary = false, requireReviewed = false, retry = false) {
  const sentenceModel = vocabulary ? vocabularySentenceAsset(text, language) : undefined;
  const foundationModel = vocabulary ? foundationVocabularyContext(text, language) : undefined;
  const reviewedOnly = vocabulary && vocabularyNeedsReviewedAudio(text, language);
  // Context is explicit lesson material, never an arbitrary substring match.
  const allowSampledContext = Boolean(contextText && (
    containsWholePhrase(contextText, text) ||
    (vocabulary && !requireReviewed && audioContextParts(contextText, text).some(part => part.highlight))
  ));
  const choose = (source: ApprovedAudioPack | null) => {
    const pack = requireReviewed && source ? { ...source, clips: source.clips.filter(clip => Boolean(clip.reviewedAt)) } : source;
    const exactOptions = foundationVocabularyExact[language];
    const exactKey = normalizeAudioText(text);
    const reviewedHash = (vocabulary || language === "en") && exactOptions && Object.hasOwn(exactOptions, exactKey) ? exactOptions[exactKey] : undefined;
    if (reviewedHash) return selectClip(pack ? { ...pack, clips: pack.clips.filter(clip =>
      Boolean(clip.reviewedAt) && clip.sha256 === reviewedHash) } : null, text, language);
    const requiredSentence = sentenceModel ?? (foundationModel?.preferSentence ? foundationModel : undefined);
    if (requiredSentence) return selectClip(pack ? { ...pack, clips: pack.clips.filter(clip =>
      Boolean(clip.reviewedAt) && clip.sha256 === requiredSentence.sha256) } : null, requiredSentence.text, language);
    const exact = selectClip((language === "en" || reviewedOnly) && pack
      ? { ...pack, clips: pack.clips.filter(clip => Boolean(clip.reviewedAt)) }
      : pack, text, language);
    // An exact, individually reviewed take always wins. On fragment study
    // controls only, prefer a vetted lesson statement to an unreviewed clip.
    if (!vocabulary && exact) return exact;
    if (vocabulary) {
      const vettedExact = exact?.reviewedAt ? exact : selectClip(pack ? {
        ...pack, clips: pack.clips.filter(clip => Boolean(clip.reviewedAt))
      } : null, text, language);
      if (vettedExact) return vettedExact;
      if (foundationModel) return selectClip(pack ? { ...pack, clips: pack.clips.filter(clip =>
        Boolean(clip.reviewedAt) && clip.sha256 === foundationModel.sha256) } : null, foundationModel.text, language);
    }
    const contextual = contextText && (!vocabulary || allowSampledContext) ? selectClip(pack ? {
      ...pack, clips: pack.clips.filter(clip => vocabulary ? Boolean(clip.reviewedAt && sharedContextAudio.has(clip.sha256)) : Boolean(clip.reviewedAt) || (
        allowSampledContext && Boolean(clip.sampledBatchApproval?.batchId && clip.sampledBatchApproval.approvedAt)
      ))
    } : null, contextText, language) : null;
    return contextual ?? exact;
  };
  // Prefer reviewed English from the native catalog. If that catalog has not
  // refreshed yet, the approved web recording may still be available.
  if (language === "en" && typeof window !== "undefined") {
    const nativeClip = choose((window as NativeAudioWindow).__LINGUATHREAD_NATIVE_AUDIO_PACK__ ?? null);
    if (nativeClip) return Promise.resolve(nativeClip);
  }
  if (requiresNativeApprovedAudio(language)) {
    // A pre-catalog wrapper cannot handle refreshLibrary or approved clip URLs.
    // Do not wait for its nonexistent response or drop into legacy/system voices.
    if (nativeAudioNeedsUpdate(language)) return Promise.resolve(null);
    // The installed pack is authoritative even when a recording is absent.
    // Never consult the mixed legacy web pack for these native languages.
    const clip = choose((window as NativeAudioWindow).__LINGUATHREAD_NATIVE_AUDIO_PACK__ ?? null);
    if (clip) return Promise.resolve(clip);
    return refreshNativeLibrary().then(() => choose((window as NativeAudioWindow).__LINGUATHREAD_NATIVE_AUDIO_PACK__ ?? null));
  }
  if (retry || !packPromise || Date.now() - packRequestedAt > 30_000) {
    packRequestedAt = Date.now();
    const request = fetch("/audio/packs/approved.json", { cache: retry ? "reload" : "no-store", signal: AbortSignal.timeout(12000) })
      .then(async (response) => {
        if (!response.ok) return null;
        const data = await response.json() as ApprovedAudioPack;
        return data?.schemaVersion === 1 && Array.isArray(data.clips) ? data : null;
      }).catch(() => null);
    packPromise = request;
    // Never cache failures. Explicit Retry also bypasses a successful but stale catalog.
    void request.then(result => { if (!result && packPromise === request) packPromise = null; });
  }
  return packPromise.then(choose);
}
