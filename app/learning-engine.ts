import type { LessonDefinition } from "./curriculum";

export type LearningLanguage = string;
export type ActivityKind = "recall" | "production" | "reconstruction";
export type MasteryState = "introduced" | "forming" | "usable" | "stable" | "maintenance";
export type RetrievalModality = "meaning" | "written" | "audio" | "script" | "structure" | "sound" | "component" | "input";
export type RetrievalType = "recognition" | "reconstruction" | "production" | "transfer" | "reverse";

export type RetrievalEdge = {
  fromLanguage: LearningLanguage;
  toLanguage: LearningLanguage;
  fromModality: RetrievalModality;
  toModality: RetrievalModality;
  retrievalType: RetrievalType;
};

export type SkillEvidence = {
  objectiveId: string;
  language: LearningLanguage;
  attempts: number;
  independentSuccesses: number;
  supportedSuccesses: number;
  independentReviewDays?: string[];
  independentSessionIds?: string[];
  verifiedRecognition?: { successes: number; days: string[]; sessions: string[] };
  reviewEventIds?: string[];
  legacyQualified?: boolean;
  score: number;
  lastPracticedAt: string;
  lastFailureAt?: string;
  lastIndependentSuccessAt?: string;
  nextReviewAt: string;
  edge?: RetrievalEdge;
  lastLatencyMs?: number;
  errorType?: "lexical" | "structural" | "script" | "listening" | "production" | "input" | "composition" | "unknown";
};

export type LanguageProgress = {
  status: "active" | "paused";
  priority: number;
  communicationPosition: string | null;
  writingPosition: string | null;
  reviewHistory: string[];
  weakSkills: string[];
  testOutResults: Record<string, { passed: boolean; score: number; completedAt: string }>;
};

export type LearnerModel = {
  version: 3;
  sessionsCompleted: number;
  evidence: Record<string, SkillEvidence>;
  languages: Record<string, LanguageProgress>;
  reviewEvents?: Array<{ id: string; objectiveId: string; outcome: "revealed"; at: string }>;
};

export const emptyLearnerModel = (): LearnerModel => ({
  version: 3,
  sessionsCompleted: 0,
  evidence: {},
  languages: {},
});

export function normalizeLearnerModel(value: unknown): LearnerModel {
  if (!value || typeof value !== "object") return emptyLearnerModel();
  const candidate = value as Partial<LearnerModel>;
  return {
    version: 3,
    sessionsCompleted: Number.isFinite(candidate.sessionsCompleted) ? Math.max(0, Number(candidate.sessionsCompleted)) : 0,
    evidence: candidate.evidence && typeof candidate.evidence === "object" ? candidate.evidence : {},
    languages: candidate.languages && typeof candidate.languages === "object" ? candidate.languages : {},
    reviewEvents: Array.isArray(candidate.reviewEvents) ? candidate.reviewEvents.filter(event => event && typeof event.id === "string" && typeof event.objectiveId === "string" && event.outcome === "revealed" && typeof event.at === "string") : [],
  };
}

export function coordinateLanguageProgress(
  model: LearnerModel,
  selections: Array<{ language: string; status: "active" | "paused"; priority: number }>,
) {
  const languages = { ...model.languages };
  for (const selection of selections) {
    const key = selection.language.toLocaleLowerCase();
    languages[key] = languages[key]
      ? { ...languages[key], status: selection.status, priority: selection.priority }
      : {
        status: selection.status, priority: selection.priority,
        communicationPosition: null, writingPosition: null,
        reviewHistory: [], weakSkills: [], testOutResults: {},
      };
  }
  return { ...model, languages };
}

export function evidenceKey(objectiveId: string, language: LearningLanguage) {
  return `${objectiveId}:${language.toLocaleLowerCase()}`;
}

export function edgeEvidenceKey(objectiveId: string, edge: RetrievalEdge) {
  return [objectiveId, edge.fromLanguage, edge.toLanguage, edge.fromModality, edge.toModality, edge.retrievalType]
    .map((value) => value.toLocaleLowerCase())
    .join(":");
}

export function evidenceForObjective(model: LearnerModel, objectiveId: string) {
  return Object.values(model.evidence).filter((item) => item.objectiveId === objectiveId);
}

export function weakestEvidence(model: LearnerModel, objectiveId: string) {
  const values = evidenceForObjective(model, objectiveId);
  if (!values.length) return undefined;
  return values.reduce((weakest, item) => item.score < weakest.score ? item : weakest);
}

export function languageMastery(model: LearnerModel, objectiveId: string, language: LearningLanguage) {
  const normalized = language.toLocaleLowerCase();
  const values = evidenceForObjective(model, objectiveId).filter((item) =>
    item.language.toLocaleLowerCase() === normalized || item.edge?.toLanguage.toLocaleLowerCase() === normalized);
  if (!values.length) return masteryState(model.evidence[evidenceKey(objectiveId, language)]);
  return masteryState(values.reduce((weakest, item) => item.score < weakest.score ? item : weakest));
}

function isSoundRecognition(edge?: RetrievalEdge) {
  return edge?.fromModality === "audio" && edge.toModality === "meaning" && edge.retrievalType === "recognition";
}
export function masteryState(evidence?: SkillEvidence): MasteryState | "waiting" {
  if (!evidence) return "waiting";
  // Build 36 listening positions were predictable. Preserve every historical
  // attempt, but only post-fix independent recognition can establish retention.
  if (isSoundRecognition(evidence.edge)) {
    const verified=evidence.verifiedRecognition;
    if (!verified || verified.successes < 2 || verified.sessions.length < 2) return evidence.attempts >= 2 || (verified?.successes||0)>0 ? "forming" : "introduced";
    if (verified.days.length>=2 && verified.sessions.length>=4 && evidence.score>=92) return "maintenance";
    if (verified.days.length>=2 && verified.sessions.length>=3 && evidence.score>=78) return "stable";
    return evidence.score>=58 ? "usable" : "forming";
  }
  const laterRetrieval = (evidence.independentReviewDays?.length || 0) >= 2;
  const separateSessions = evidence.independentSessionIds?.length || 0;
  const legacySessions = evidence.legacyQualified || (evidence.independentSessionIds === undefined && (evidence.independentReviewDays?.length || 0) >= 3) ? 3 : 0;
  if (laterRetrieval && separateSessions >= 4 && evidence.score >= 92) return "maintenance";
  if (laterRetrieval && (separateSessions >= 3 || legacySessions >= 3) && evidence.score >= 78) return "stable";
  if (evidence.score >= 58 && evidence.independentSuccesses >= 2) return "usable";
  if (evidence.attempts >= 2 || evidence.independentSuccesses >= 1) return "forming";
  return "introduced";
}

export function recordEvidence(
  model: LearnerModel,
  objectiveId: string,
  language: LearningLanguage,
  correct: boolean,
  supported: boolean,
  now = new Date(),
  edge?: RetrievalEdge,
  latencyMs?: number,
  errorType?: SkillEvidence["errorType"],
  sessionId?: string,
  eventId?: string,
): LearnerModel {
  const key = edge ? edgeEvidenceKey(objectiveId, edge) : evidenceKey(objectiveId, language);
  const previous = model.evidence[key];
  if (eventId && previous?.reviewEventIds?.includes(eventId)) return model;
  const independentSuccesses = (previous?.independentSuccesses || 0) + (correct && !supported ? 1 : 0);
  const supportedSuccesses = (previous?.supportedSuccesses || 0) + (correct && supported ? 1 : 0);
  const day = now.toISOString().slice(0, 10);
  const independentReviewDays = correct && !supported
    ? [...new Set([...(previous?.independentReviewDays || []), day])]
    : (previous?.independentReviewDays || []);
  const independentSessionIds = correct && !supported && sessionId
    ? [...new Set([...(previous?.independentSessionIds || []), sessionId])]
    : (previous?.independentSessionIds || []);
  const legacyQualified = previous?.legacyQualified || (previous?.independentSessionIds === undefined && (previous?.independentReviewDays?.length || 0) >= 3);
  const priorScore = previous?.score || 0;
  const score = Math.max(0, Math.min(100, priorScore + (correct ? (supported ? 7 : 18) : -8)));
  const recognition = isSoundRecognition(edge);
  const earlierVerified = previous?.verifiedRecognition || {successes:0,days:[],sessions:[]};
  const verifiedRecognition = recognition ? {
    successes: earlierVerified.successes + Number(correct && !supported),
    days: correct && !supported ? [...new Set([...earlierVerified.days,day])] : earlierVerified.days,
    sessions: correct && !supported && sessionId ? [...new Set([...earlierVerified.sessions,sessionId])] : earlierVerified.sessions,
  } : undefined;
  const intervalDays = !correct || (recognition && (verifiedRecognition?.sessions.length||0)<2) ? 1 : score >= 92 ? 30 : score >= 78 ? 14 : score >= 58 ? 7 : score >= 35 ? 3 : 1;
  const nextReview = new Date(now.getTime() + intervalDays * 86_400_000);

  return {
    ...model,
    evidence: {
      ...model.evidence,
      [key]: {
        objectiveId,
        language,
        attempts: (previous?.attempts || 0) + 1,
        independentSuccesses,
        supportedSuccesses,
        independentReviewDays,
        independentSessionIds,
        ...(verifiedRecognition ? {verifiedRecognition} : {}),
        reviewEventIds: eventId ? [...(previous?.reviewEventIds || []), eventId] : previous?.reviewEventIds,
        legacyQualified,
        score,
        lastPracticedAt: now.toISOString(),
        lastIndependentSuccessAt: correct && !supported ? now.toISOString() : previous?.lastIndependentSuccessAt,
        lastFailureAt: correct ? previous?.lastFailureAt : now.toISOString(),
        nextReviewAt: nextReview.toISOString(),
        edge,
        lastLatencyMs: latencyMs,
        errorType: correct ? undefined : (errorType || "unknown"),
      },
    },
  };
}

/** Retire an exact translation only after independent, delayed production. */
export function isPhraseRetired(lesson: LessonDefinition, model: LearnerModel) {
  const objectiveId = lesson.objectiveId || lesson.id;
  const production = model.evidence[edgeEvidenceKey(objectiveId, {
    fromLanguage: "English", toLanguage: "Spanish", fromModality: "meaning", toModality: "written", retrievalType: "production",
  })];
  if (!production) return false;
  return isEvidenceRetired(production);
}

/** Recover a checked production after a process reload without asking it again. */
export function hasSessionProduction(model: LearnerModel, objectiveId: string, language: string, sessionId: string) {
  const evidence = model.evidence[edgeEvidenceKey(objectiveId, {
    fromLanguage: "English", toLanguage: language, fromModality: "meaning", toModality: "written", retrievalType: "production",
  })];
  return Boolean(sessionId && evidence?.independentSessionIds?.includes(sessionId)
    && !evidence.errorType && (!evidence.lastFailureAt || evidence.lastFailureAt < (evidence.lastIndependentSuccessAt || "")));
}

/** Retirement is specific to the demonstrated retrieval edge. */
export function isEvidenceRetired(evidence: SkillEvidence) {
  if (isSoundRecognition(evidence.edge)) return Boolean(evidence.verifiedRecognition && evidence.verifiedRecognition.sessions.length>=3 && evidence.verifiedRecognition.days.length>=2 && !evidence.errorType && (!evidence.lastFailureAt || evidence.lastFailureAt < (evidence.lastIndependentSuccessAt || "")));
  const sessions = evidence.independentSessionIds?.length || 0;
  const legacy = evidence.legacyQualified || (evidence.independentSessionIds === undefined && (evidence.independentReviewDays?.length || 0) >= 3);
  return (sessions >= 3 || legacy) && (evidence.independentReviewDays?.length || 0) >= 2
    && !evidence.errorType
    && (!evidence.lastFailureAt || evidence.lastFailureAt < (evidence.lastIndependentSuccessAt || ""));
}

export function completeSession(model: LearnerModel) {
  return { ...model, sessionsCompleted: model.sessionsCompleted + 1 };
}

function objectiveIsUsable(model: LearnerModel, objectiveId: string, language: LearningLanguage) {
  return ["usable", "stable", "maintenance"].includes(languageMastery(model, objectiveId, language));
}

/** A successful target-language production permits studying the next authored step.
 * This does not complete skipped work or certify stable mastery in other skills. */
function objectiveHasIndependentProduction(model: LearnerModel, objectiveId: string, language: LearningLanguage) {
  return evidenceForObjective(model, objectiveId).some(item =>
    item.language.toLocaleLowerCase() === language.toLocaleLowerCase()
    && item.edge?.toLanguage.toLocaleLowerCase() === language.toLocaleLowerCase()
    && item.edge?.toModality === "written" && item.edge?.retrievalType === "production"
    && item.independentSuccesses > 0
    && !item.errorType
    && (!item.lastFailureAt || item.lastFailureAt < (item.lastIndependentSuccessAt || "")));
}

export function isUnlocked(
  lesson: LessonDefinition,
  model: LearnerModel,
  completedLessonIds: string[],
  curriculum: LessonDefinition[],
  language: LearningLanguage = "Spanish",
) {
  return (lesson.prerequisites || []).every((id) =>
    completedLessonIds.includes(id) ||
    completedLessonIds.includes(curriculum.find((item) => item.objectiveId === id)?.id || "") ||
    objectiveIsUsable(model, id, language) || objectiveHasIndependentProduction(model, id, language));
}

export function selectNextLesson(
  curriculum: LessonDefinition[],
  model: LearnerModel,
  completedLessonIds: string[],
  now = new Date(),
  language: LearningLanguage = "Spanish",
  skippedLessonIds: string[] = [],
  includeScheduledReview = false,
) {
  const unlockedNew = curriculum.find((lesson) =>
    !completedLessonIds.includes(lesson.id) && !skippedLessonIds.includes(lesson.id) && isUnlocked(lesson, model, completedLessonIds, curriculum, language));
  const due = curriculum.flatMap((lesson) => {
    if (!completedLessonIds.includes(lesson.id)) return [];
    return evidenceForObjective(model, lesson.objectiveId || lesson.id)
      .filter((item) => item.language.toLocaleLowerCase() === language.toLocaleLowerCase()
        && Boolean(item.edge) && (item.edge?.toModality === "written" || item.edge?.toModality === "meaning")
        && (item.independentSuccesses > 0 || Boolean(item.errorType))
        && !isEvidenceRetired(item) && new Date(item.nextReviewAt) <= now)
      .map((evidence) => ({ lesson, evidence }));
  }).sort((a, b) => a.evidence.nextReviewAt.localeCompare(b.evidence.nextReviewAt)
    || a.evidence.lastPracticedAt.localeCompare(b.evidence.lastPracticedAt))[0];
  // One brief edge check per four completed sessions; never restart the lesson cycle.
  if (includeScheduledReview && due && (!unlockedNew || (model.sessionsCompleted > 0 && model.sessionsCompleted % 4 === 0))) {
    return { lesson: due.lesson, mode: "review" as const, reviewEdge: due.evidence.edge };
  }
  if (unlockedNew) return { lesson: unlockedNew, mode: "new" as const };

  const deferred = curriculum.find((lesson) => skippedLessonIds.includes(lesson.id) && !completedLessonIds.includes(lesson.id) && isUnlocked(lesson, model, completedLessonIds, curriculum, language));
  if (deferred) return { lesson: deferred, mode: "strengthen" as const };

  return { lesson: undefined, mode: "complete" as const };
}

export type ReviewItem = { lesson: LessonDefinition; evidence: SkillEvidence; reason: "Needs strengthening" | "Due for recall" };
export type ReviewTask = { id: string; prompt: string; answer: string; accepted: string[]; language: string; edge: RetrievalEdge; hint?: string; meaningAnchor?: string };

/** Reveal the translation after a listening build, or use it to guide stacking. */
export function reviewEnglishMeaning(task: ReviewTask, checked: boolean): string | undefined {
  if (task.edge.fromModality === "audio") return checked ? task.meaningAnchor : undefined;
  return task.meaningAnchor;
}

export function listeningBuildEdge(language: LearningLanguage): RetrievalEdge {
  return { fromLanguage: language, toLanguage: language, fromModality: "audio", toModality: "written", retrievalType: "reconstruction" };
}

/** The tiles check reconstruction, not free production or the English meaning. */
export function checkedReviewTask(task: ReviewTask, textFallback: boolean): ReviewTask {
  if (task.edge.fromModality === "audio" && !textFallback) {
    return { ...task, language: task.edge.fromLanguage, edge: listeningBuildEdge(task.edge.fromLanguage) };
  }
  const toEnglish = textFallback && task.edge.fromModality === "audio" && task.edge.toLanguage === task.edge.fromLanguage && task.id === "focus";
  return { ...task, edge: { ...task.edge, ...(textFallback ? { fromModality: "written" as const } : {}),
    ...(toEnglish ? { toLanguage: "English" as const, toModality: "meaning" as const } : {}), retrievalType: "reconstruction" } };
}

/** Focused review is specific to an attempted skill; daily reinforcement shares these records. */
export function reviewQueue(course: LessonDefinition[], model: LearnerModel, activeLanguages: string[], now = new Date(), allCandidates = false): ReviewItem[] {
  const active = new Set(activeLanguages.map(language => language.toLocaleLowerCase()));
  const allowedEdges = new Set([...active,"english"]);
  const items = course.flatMap(lesson => evidenceForObjective(model, lesson.objectiveId || lesson.id).flatMap(evidence => {
    const edge = evidence.edge;
    if (!edge || !["English", "Spanish", "Vietnamese"].includes(evidence.language) || !active.has(evidence.language.toLocaleLowerCase()) || isEvidenceRetired(evidence)) return [];
    const authored = lesson.reviewExercises?.some(exercise => exercise.language === evidence.language && edgeEvidenceKey("", exercise.edge) === edgeEvidenceKey("", edge));
    if (evidence.language === "English" && !authored) return [];
    if (!(evidence.language === "English" && authored) && (!allowedEdges.has(edge.fromLanguage.toLocaleLowerCase()) || !allowedEdges.has(edge.toLanguage.toLocaleLowerCase()))) return [];
    const written = edge.toModality === "written" && ["production", "reconstruction", "transfer"].includes(edge.retrievalType);
    const meaning = edge.toModality === "meaning" && ["written", "audio"].includes(edge.fromModality);
    if (!written && !meaning) return [];
    // A fresh check must not immediately queue the same phrase again.
    if (now.getTime() - Date.parse(evidence.lastPracticedAt) < 15 * 60_000) return [];
    const weak = Boolean(evidence.lastFailureAt && evidence.lastFailureAt >= (evidence.lastIndependentSuccessAt || ""))
      || (evidence.supportedSuccesses > 0 && evidence.independentSuccesses === 0);
    const needsRecognitionRecheck = isSoundRecognition(edge) && !evidence.verifiedRecognition;
    if (!weak && !needsRecognitionRecheck && !(Date.parse(evidence.nextReviewAt) <= now.getTime())) return [];
    return [{ lesson, evidence, reason: weak ? "Needs strengthening" as const : "Due for recall" as const }];
  })).sort((a, b) => Number(b.reason === "Needs strengthening") - Number(a.reason === "Needs strengthening")
    || a.evidence.score - b.evidence.score || a.evidence.nextReviewAt.localeCompare(b.evidence.nextReviewAt)
    || a.evidence.lastPracticedAt.localeCompare(b.evidence.lastPracticedAt));
  if (allCandidates) return items;
  const seen = new Set<string>();
  return items.filter(item => { const id = item.lesson.objectiveId || item.lesson.id; if (seen.has(id)) return false; seen.add(id); return true; }).slice(0, 12);
}

function languageSentenceForReview(lesson: LessonDefinition, language: LearningLanguage) {
  if (language === "Vietnamese") return lesson.sentence.bridge;
  if (language === "English") return lesson.sentence.anchor;
  return lesson.sentence.target;
}

/** Use authored answers only; never invent translations or conflate evidence edges. */
export function reviewTasks(item: ReviewItem, activeLanguages: string[]): ReviewTask[] {
  const { lesson, evidence } = item;
  const edge = evidence.edge!;
  const language = evidence.language;
  const authored = lesson.reviewExercises?.find(exercise => exercise.language === language && edgeEvidenceKey("", exercise.edge) === edgeEvidenceKey("", edge));
  if (authored) return [{ id: authored.id, prompt: authored.prompt, answer: authored.answer, accepted: authored.accepted, hint: authored.hint, language, edge }];
  let focus: ReviewTask;
  if (edge.fromModality === "audio" && edge.toModality === "written" && edge.fromLanguage === edge.toLanguage) {
    const phrase = languageSentenceForReview(lesson, edge.fromLanguage);
    focus = { id: "focus", prompt: phrase, answer: lesson.sentence.anchor, accepted: [lesson.sentence.anchor], language, edge, meaningAnchor: lesson.sentence.anchor };
  } else if (edge.retrievalType === "transfer") {
    const answer = edge.toLanguage === "Vietnamese" ? lesson.sentence.bridge : lesson.sentence.target;
    focus = { id: "focus", prompt: edge.fromLanguage === "Vietnamese" ? lesson.sentence.bridge : lesson.sentence.target, answer, accepted: [answer], language, edge, meaningAnchor: ["Spanish", "Vietnamese"].includes(edge.toLanguage) ? lesson.sentence.anchor : undefined };
  } else if (edge.retrievalType === "reconstruction") {
    focus = edge.toLanguage === "Vietnamese"
      ? { id: "focus", prompt: lesson.sentence.anchor, answer: lesson.sentence.bridge, accepted: [lesson.sentence.bridge], language, edge }
      : { id: "focus", prompt: lesson.transform.prompt, answer: lesson.transform.answer, accepted: lesson.transform.accepted, language, edge };
  } else if (edge.toModality === "written") {
    const model = edge.toLanguage === "Vietnamese" ? lesson.bridgeMastery : lesson.mastery;
    focus = { id: "focus", prompt: edge.toLanguage === "Vietnamese" ? (lesson.bridgeMastery.instruction || lesson.sentence.anchor) : model.prompt, answer: model.answer, accepted: model.accepted, language, edge };
  } else if (edge.fromModality === "audio" || edge.retrievalType === "reverse") {
    focus = { id: "focus", prompt: edge.fromLanguage === "Vietnamese" ? lesson.sentence.bridge : lesson.sentence.target, answer: lesson.sentence.anchor, accepted: [lesson.sentence.anchor], language, edge, meaningAnchor: edge.fromModality === "audio" && ["Spanish", "Vietnamese"].includes(edge.fromLanguage) ? lesson.sentence.anchor : undefined };
  } else {
    focus = language === "Vietnamese" ? { id:"focus", prompt:lesson.sentence.bridge, answer:lesson.sentence.anchor, accepted:[lesson.sentence.anchor], language,edge } : { id: "focus", prompt: `${lesson.sentence.target}\n\n${lesson.recall.prompt}`, answer: lesson.recall.rescue.answer, accepted: lesson.recall.accepted, language, edge };
  }
  const languages = new Set(activeLanguages);
  const tasks = [focus];
  // Practise both active languages through the same authored meaning. Each
  // response earns evidence for its own direction; a bridge is not just a label.
  if (languages.has("Spanish") && languages.has("Vietnamese")) {
    for (const to of ["Spanish", "Vietnamese"]) {
      const from = to === "Spanish" ? "Vietnamese" : "Spanish";
      if (edge.retrievalType === "transfer" && edge.toLanguage === to) continue;
      tasks.push({ id: `stack-${to}`, prompt: from === "Spanish" ? lesson.sentence.target : lesson.sentence.bridge,
        answer: to === "Spanish" ? lesson.sentence.target : lesson.sentence.bridge,
        accepted: [to === "Spanish" ? lesson.sentence.target : lesson.sentence.bridge], language: to, meaningAnchor: lesson.sentence.anchor,
        edge: { fromLanguage: from, toLanguage: to, fromModality: "written", toModality: "written", retrievalType: "transfer" } });
    }
  }
  return tasks;
}

export function migrateCompletedLessons(completedLessonIds: string[], curriculum: LessonDefinition[]) {
  return completedLessonIds.reduce((model, lessonId) => {
    const lesson = curriculum.find((item) => item.id === lessonId);
    if (!lesson) return model;
    // Legacy completion did not distinguish skipped work from independent answers.
    return completeSession(model);
  }, emptyLearnerModel());
}
