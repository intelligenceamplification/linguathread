import type { LessonDefinition } from "./curriculum";
import { edgeEvidenceKey, type ReviewItem } from "./learning-engine";

const day = 86_400_000;
export const reviewObjective = (lesson: LessonDefinition) => lesson.objectiveId || lesson.id;
export const reviewScheduleKey = (item: ReviewItem) => edgeEvidenceKey(reviewObjective(item.lesson), item.evidence.edge!);

export type ReviewRotation = { seen: Record<string, number>; finished: Record<string, number> };
export const emptyReviewRotation = (): ReviewRotation => ({ seen: {}, finished: {} });

export function readReviewRotation(value: unknown, now = Date.now()): ReviewRotation {
  const saved = value && typeof value === "object" ? value as Partial<ReviewRotation> : {};
  const clean = (entries?: Record<string, number>) => Object.fromEntries(
    Object.entries(entries || {}).filter(([, at]) => Number.isFinite(at) && at <= now && now - at < day),
  );
  return { seen: clean(saved.seen), finished: clean(saved.finished) };
}

// This is presentation history, not a grade. Never credit an untested skill.
export function noteReviewExposure(rotation: ReviewRotation, lesson: LessonDefinition, item?: ReviewItem, now = Date.now()): ReviewRotation {
  const next = readReviewRotation(rotation, now);
  next.seen[reviewObjective(lesson)] = now;
  if (item) next.finished[reviewScheduleKey(item)] = now;
  return next;
}

export function wasReviewFinished(item: ReviewItem, rotation: ReviewRotation, now = Date.now()) {
  const finished = rotation.finished[reviewScheduleKey(item)];
  return finished !== undefined && now - finished < day && Date.parse(item.evidence.lastPracticedAt) <= finished;
}

export function orderByReviewExposure<T extends { lesson: LessonDefinition }>(items: T[], rotation: ReviewRotation, now = Date.now()): T[] {
  const seenAt = (item: T) => {
    const at = rotation.seen[reviewObjective(item.lesson)] ?? 0;
    return now - at < day ? at : 0;
  };
  return [...items].sort((a, b) => seenAt(a) - seenAt(b));
}

export function planReviewItems(items: ReviewItem[], rotation: ReviewRotation, limit: number, onePerLesson = false, now = Date.now()): ReviewItem[] {
  const seen = new Set<string>();
  const first: ReviewItem[] = [], later: ReviewItem[] = [];
  for (const item of orderByReviewExposure(items.filter(item => !wasReviewFinished(item, rotation, now)), rotation, now)) {
    const objective = reviewObjective(item.lesson);
    if (seen.has(objective)) later.push(item);
    else first.push(item);
    seen.add(objective);
  }
  return (onePerLesson ? first : [...first, ...later]).slice(0, limit);
}

/** Cap only after checking eligibility, and continue past missing recordings. */
export async function planPlayableReview(items: ReviewItem[], rotation: ReviewRotation, playable: (item: ReviewItem) => Promise<boolean>, limit = 12, now = Date.now()) {
  const eligible: ReviewItem[] = [];
  const ordered = orderByReviewExposure(items.filter(item => !wasReviewFinished(item, rotation, now)), rotation, now);
  const seen = new Set<string>();
  for (let index = 0; index < ordered.length && seen.size < limit; index += limit) {
    const batch = ordered.slice(index, index + limit);
    const checks = await Promise.all(batch.map(playable));
    batch.forEach((item, offset) => {
      if (checks[offset]) { eligible.push(item); seen.add(reviewObjective(item.lesson)); }
    });
  }
  return planReviewItems(eligible, rotation, limit, false, now);
}
