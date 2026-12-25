import { correctLessonAudioText } from "./lesson-audio-corrections";
import type { LessonDefinition } from "./curriculum";
import { communicationCourseId, isDeliveredCourse, isCompletePublishedCourse } from "./curriculum-contract";

type CachedCurriculum = {
  revision: number;
  source: "published" | "bundled";
  savedAt: string;
  lessons: LessonDefinition[];
};

const databaseName = "linguathread-content-v2";
const storeName = "curriculum";
const recordKey = "english-spanish-vietnamese:reviewed-lessons:v2";

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readCachedCurriculum(): Promise<CachedCurriculum | null> {
  if (!("indexedDB" in window)) return null;
  const database = await openDatabase();
  return new Promise<CachedCurriculum | null>((resolve, reject) => {
    const request = database.transaction(storeName).objectStore(storeName).get(recordKey);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  }).finally(() => database.close());
}

async function saveCachedCurriculum(value: CachedCurriculum) {
  if (!("indexedDB" in window)) return;
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(value, recordKey);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  }).finally(() => database.close());
}

export type CurriculumResult = {
  lessons: LessonDefinition[];
  revision: number;
  source: "published" | "cache" | "bundled";
  complete: boolean;
};

function valid(value: unknown): value is CachedCurriculum {
  const candidate = value as Partial<CachedCurriculum> | null;
  return Boolean(candidate && Number.isInteger(candidate.revision) && candidate.revision! >= 0 &&
    (candidate.source === "published" || candidate.source === "bundled") &&
    isDeliveredCourse(candidate.lessons));
}

function result(lessons: LessonDefinition[], revision: number, source: CurriculumResult["source"]): CurriculumResult {
  return { lessons, revision, source, complete: isCompletePublishedCourse(lessons) };
}

export async function loadCurriculum(fallback: LessonDefinition[]): Promise<CurriculumResult> {
  const cached = await readCachedCurriculum().then(value => {
    if (!valid(value)) return null;
    const lessons = correctLessonAudioText(value.lessons);
    return isDeliveredCourse(lessons) ? { ...value, lessons } : null;
  }).catch(() => null);
  const fallbackResult = () => cached
    ? result(cached.lessons, cached.revision, "cache")
    : result(correctLessonAudioText(fallback), 0, "bundled");
  try {
    const response = await fetch("/api/curriculum", { cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Curriculum unavailable");
    const payload = await response.json() as CachedCurriculum & { courseId?: string; lessonCount?: number };
    if (!valid(payload) || payload.courseId !== communicationCourseId || payload.lessonCount !== payload.lessons.length)
      throw new Error("Invalid curriculum payload");
    const lessons = correctLessonAudioText(payload.lessons);
    if (!isDeliveredCourse(lessons)) throw new Error("Invalid corrected curriculum");
    // An incomplete or older response must never evict the last full course.
    if (payload.source !== "published" || !isCompletePublishedCourse(lessons) ||
        (cached && isCompletePublishedCourse(cached.lessons) && cached.revision > payload.revision)) return fallbackResult();
    await saveCachedCurriculum({ ...payload, lessons, savedAt: new Date().toISOString() }).catch(() => undefined);
    return result(lessons, payload.revision, "published");
  } catch {
    return fallbackResult();
  }
}
