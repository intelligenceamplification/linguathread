"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { curriculum, LessonDefinition, normalizeAnswer, sentenceAnatomyForLesson } from "./curriculum";
import { InteractiveSentence } from "./sentence-anatomy";
import { UniversalXRay } from "./universal-xray";
import { FirstLaunchIntro } from "./first-launch-intro";
import { BrandLogo } from "./brand-mark";
import { LivePractice } from "./live-practice";
import { practiceHandoff, practiceCapsule } from "./live-practice-context";
import ListenButton from "./listen-button";
import { AnswerField } from "./answer-field";
import { prepareNativeAudioWindow } from "./audio-pack";
import type { DailyCards } from "./flashcard-round";
import { flashcardCatalog, flashcardQueue, planFlashcards, recordFlashcardRating, type Flashcard } from "./reinforcement";
import { speechLanguage } from "./speech";
import type { FoundationLanguage } from "./multilingual-foundation";
import "./multilingual-preview/preview.css";
import { createReverseRecallExercises, type LessonTranslationExercise } from "./lesson-tools";
import { loadCurriculum } from "./curriculum-cache";
import { outsidePracticeFor } from "./course-map";
import { planStackSession } from "./stack-coordination";
import {
  activeSelections, chooseAuthoritativeProfile, LanguageName, LanguageProfile,
  LanguageSelection, markProfileSynchronized, normalizeLanguageProfile,
  launchLanguageChoices, isLaunchLanguageName, launchProfileView, updateSelections,
} from "./language-profile";
import {
  completeSession, coordinateLanguageProgress, emptyLearnerModel, LearnerModel, RetrievalEdge,
  hasSessionProduction, migrateCompletedLessons, normalizeLearnerModel, recordEvidence, selectNextLesson,
} from "./learning-engine";

type Stage = "listening" | "transcript" | "vocabulary" | "recall" | "sentence" | "grammar" | "transform" | "mastery" | "reverse" | "spoken" | "complete";
type AppDestination = "lesson" | "review" | "path" | "writing" | "xray";
type FeedbackState = "idle" | "correct" | "gentle";
type Confidence = "developing" | "comfortable" | "strong";
type ProductionLanguage = "Spanish" | "Vietnamese";

const commonLanguages = [...launchLanguageChoices];

const stages: Stage[] = ["listening", "transcript", "vocabulary", "recall", "sentence", "grammar", "transform", "mastery", "reverse", "spoken", "complete"];
const learnerIdKey = "linguathread.learner-id.v1";
const learnerModelKey = "linguathread.learner-model.v1";
const lessonSessionKey = "linguathread.main-lesson-session.v1";
const dailyCardsKey = "nuevo-flow.daily-reinforcement.v1";
const skippedLessonsKey = "linguathread.skipped-lessons.v1";
const legacyLanguageProfileKey = "linguathread.language-profile.v1";
const languageProfileKey = "linguathread.language-profile.v2";

const jsonHeaders = { "content-type": "application/json" };
const ScriptCourseView = dynamic(() => import("./writing-system/view"), { loading: () => <p role="status">Opening writing foundations…</p> });
const FlashcardRound = dynamic(() => import("./flashcard-round"), { loading: () => <p role="status">Opening reinforcement…</p> });
const LanguagePath = dynamic(() => import("./language-path"), { loading: () => <p role="status">Opening language path…</p> });
const ReviewSection = dynamic(() => import("./review-section"), { loading: () => <p role="status">Opening review…</p> });

export default function Home() {
  const [profile, setProfile] = useState<LanguageProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [launchState, setLaunchState] = useState<"intro" | "app">("intro");
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);

  // Profile reconciliation is intentionally a one-time installation bootstrap.
  useEffect(() => {
    const saved = window.localStorage.getItem(languageProfileKey) || window.localStorage.getItem(legacyLanguageProfileKey);
    const legacyLearnerId = window.localStorage.getItem(learnerIdKey);
    let localProfile: LanguageProfile | null = null;
    if (saved) try {
      localProfile = normalizeLanguageProfile(JSON.parse(saved));
    } catch { /* Keep the legacy record available for a future recovery attempt. */ }

    // The launch scene is server-rendered. Restore a valid local profile
    // without waiting for the separate server reconciliation to finish.
    if (localProfile) queueMicrotask(() => { setProfile(localProfile); setLoaded(true); });

    fetch("/api/session", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ legacyLearnerId }) })
      .then(async (response) => {
        const session = response.ok ? await response.json() as { legacyClaimed?: boolean } : {};
        if (session.legacyClaimed) window.localStorage.removeItem(learnerIdKey);
        const profileResponse = await fetch("/api/profile");
        const data = profileResponse.ok ? await profileResponse.json() as { profile?: unknown; updatedAt?: number } : {};
        const remoteProfile = normalizeLanguageProfile(data.profile, data.updatedAt);
        const nextProfile = chooseAuthoritativeProfile(localProfile, remoteProfile);
        if (nextProfile) window.localStorage.setItem(languageProfileKey, JSON.stringify(nextProfile));
        setProfile(nextProfile);
        if (nextProfile?.syncPending) void synchronizeProfile(nextProfile);
      })
      .catch(() => {
        setProfile(localProfile);
      })
      .finally(() => setLoaded(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function synchronizeProfile(pending: LanguageProfile) {
    try {
      const response = await fetch("/api/profile", { method: "PUT", headers: jsonHeaders, body: JSON.stringify(pending), keepalive: true });
      const data = await response.json().catch(() => ({})) as { profile?: unknown; localOnly?: boolean; error?: string };
      if (response.status === 409) {
        const current = normalizeLanguageProfile(data.profile);
        const resolved = chooseAuthoritativeProfile(pending, current);
        if (resolved === pending) return synchronizeProfile({ ...pending, revision: Math.max(pending.revision, current?.revision || 0) + 1, modifiedAt: Date.now() });
        if (resolved) {
          window.localStorage.setItem(languageProfileKey, JSON.stringify(resolved));
          setProfile(resolved);
        }
        return;
      }
      if (!response.ok) throw new Error(data.error || "Language settings could not be synchronized.");
      const canonical = normalizeLanguageProfile(data.profile) || (data.localOnly ? pending : markProfileSynchronized(pending));
      window.localStorage.setItem(languageProfileKey, JSON.stringify(canonical));
      setProfile(canonical);
      setProfileSaveError(data.localOnly ? "Saved on this device. Cloud synchronization is unavailable." : null);
    } catch {
      setProfileSaveError("Saved on this device. Nuevo Flow will synchronize these language settings when the connection returns.");
    }
  }

  function saveProfile(nextProfile: LanguageProfile) {
    const current = profile || nextProfile;
    const pending = updateSelections({ ...nextProfile, revision: current.revision, modifiedAt: current.modifiedAt }, nextProfile.selections);
    window.localStorage.setItem(languageProfileKey, JSON.stringify(pending));
    try {
      const model = normalizeLearnerModel(JSON.parse(window.localStorage.getItem(learnerModelKey) || "null"));
      window.localStorage.setItem(learnerModelKey, JSON.stringify(coordinateLanguageProgress(model, pending.selections)));
    } catch { /* Language settings remain authoritative even if old progress is unreadable. */ }
    setProfile(pending);
    setEditingProfile(false);
    setProfileSaveError(null);
    void synchronizeProfile(pending);
  }

  if (launchState === "intro") return <FirstLaunchIntro onBegin={() => setLaunchState("app")} />;
  if (!loaded) return <main className="app-shell launch-loading" role="status">Opening your learning path…</main>;
  if (!profile) return <LanguageSetup onComplete={saveProfile} />;
  return <>
    <div inert={editingProfile ? true : undefined} aria-hidden={editingProfile || undefined}>
      <Lesson profile={launchProfileView(profile)} onEditLanguages={() => setEditingProfile(true)} />
    </div>
    {profileSaveError && <p className="profile-save-status" role="status">{profileSaveError}</p>}
    {editingProfile && <div className="language-editor-overlay" role="dialog" aria-modal="true" aria-label="Languages"><LanguageSetup initialProfile={profile} onComplete={saveProfile} onCancel={() => setEditingProfile(false)} /></div>}
  </>;
}

type Appearance = "system" | "light" | "dark";
const appearanceEvent = "nuevo-flow:appearance";
function readAppearance(): Appearance {
  try { const saved = localStorage.getItem("nuevo-flow.appearance"); return saved === "light" || saved === "dark" ? saved : "system"; } catch { return "system"; }
}
function subscribeAppearance(notify: () => void) {
  window.addEventListener(appearanceEvent, notify); window.addEventListener("storage", notify);
  return () => { window.removeEventListener(appearanceEvent, notify); window.removeEventListener("storage", notify); };
}
const systemAppearance = (): Appearance => "system";

function Lesson({ profile, onEditLanguages }: { profile: LanguageProfile; onEditLanguages: () => void }) {
  const [stage, setStage] = useState<Stage>("listening");
  const [wordIndex, setWordIndex] = useState(0);
  const [lessonIndex, setLessonIndex] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<FeedbackState>("idle");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [mastery, setMastery] = useState(false);
  const [lessonSkipped, setLessonSkipped] = useState(false);
  const [productionLanguage, setProductionLanguage] = useState<ProductionLanguage>("Spanish");
  const [spanishConfirmed, setSpanishConfirmed] = useState(false);
  const [reverseIndex, setReverseIndex] = useState(0);
  const [accelerated, setAccelerated] = useState(false);
  const [deepGrammar, setDeepGrammar] = useState(false);
  const [learnerModel, setLearnerModel] = useState<LearnerModel>(emptyLearnerModel());
  const [sessionMode, setSessionMode] = useState<"new" | "review" | "strengthen" | "complete">("new");
  const [course, setCourse] = useState<LessonDefinition[]>(curriculum);
  const [dailyPractice, setDailyPractice] = useState<DailyCards | null>(null);
  const [dailyRoundCards, setDailyRoundCards] = useState<Flashcard[]>([]);
  const [destination, setDestination] = useState<AppDestination>("lesson");
  const appearance = useSyncExternalStore(subscribeAppearance, readAppearance, systemAppearance);
  useEffect(() => { document.documentElement.dataset.appearance = appearance; }, [appearance]);
  function chooseAppearance(choice: Appearance) {
    try { window.localStorage.setItem("nuevo-flow.appearance", choice); } catch { /* The current page still updates. */ }
    document.documentElement.dataset.appearance = choice;
    window.dispatchEvent(new Event(appearanceEvent));
  }

  const [xrayOpen, setXrayOpen] = useState(false);
  const [scriptLanguage, setScriptLanguage] = useState<FoundationLanguage | null>(null);
  const [placementUnit, setPlacementUnit] = useState<{ level: string; unit: number } | null>(null);
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const lessonStageRef = useRef<HTMLElement>(null);
  const attemptStartedAtRef = useRef(0);
  const learningSessionIdRef = useRef("");
  const initialCardLanguagesRef = useRef(activeSelections(profile).map(item => item.language));
  const initialScriptLanguageRef = useRef(speechLanguage(activeSelections(profile)[0]?.language || ""));
  const lesson = course[lessonIndex] || course[0];
  const recallPartial = lesson.recall.partial;
  const recallPartialHint = feedback === "gentle" && recallPartial && normalizeAnswer(answer) === normalizeAnswer(recallPartial.answer) ? recallPartial.hint : null;
  useEffect(() => {
    if (!sessionHydrated) return;
    const now = Date.now();
    const dueObjectives = new Set(Object.values(learnerModel.evidence).filter((item) => new Date(item.nextReviewAt).getTime() <= now).map((item) => item.objectiveId.split("::card:")[0]));
    const due = course.filter((item) => dueObjectives.has(item.objectiveId || item.id)).map((item) => item.id);
    prepareNativeAudioWindow(course, lesson.id, due);
  }, [course, lesson.id, learnerModel, sessionHydrated]);

  useEffect(() => {
    attemptStartedAtRef.current = Date.now();
  }, [stage, wordIndex, productionLanguage, reverseIndex, destination, scriptLanguage]);

  useEffect(() => {
    const resetLessonScroll = () => lessonStageRef.current?.scrollTo({ top: 0, behavior: "auto" });
    let portrait = window.innerHeight >= window.innerWidth;
    const resetAfterRotation = () => {
      const nextPortrait = window.innerHeight >= window.innerWidth;
      if (nextPortrait !== portrait) {
        portrait = nextPortrait;
        resetLessonScroll();
      }
    };
    resetLessonScroll();
    window.addEventListener("orientationchange", resetLessonScroll);
    window.addEventListener("resize", resetAfterRotation);
    return () => {
      window.removeEventListener("orientationchange", resetLessonScroll);
      window.removeEventListener("resize", resetAfterRotation);
    };
  }, [stage, wordIndex, productionLanguage, reverseIndex, destination, scriptLanguage]);

  useEffect(() => {
    let localCompleted: string[] = [];
    try {
      const stored = JSON.parse(window.localStorage.getItem("linguathread.completed-lessons.v1") || "[]");
      localCompleted = Array.isArray(stored) ? stored.filter((item): item is string => typeof item === "string") : [];
    } catch {
      window.localStorage.removeItem("linguathread.completed-lessons.v1");
    }
    let localSkipped: string[] = [];
    try {
      const stored = JSON.parse(window.localStorage.getItem(skippedLessonsKey) || "[]");
      localSkipped = Array.isArray(stored) ? stored.filter((item): item is string => typeof item === "string") : [];
    } catch { window.localStorage.removeItem(skippedLessonsKey); }
    const savedModel = window.localStorage.getItem(learnerModelKey);
    Promise.all([
      loadCurriculum(curriculum).then((result) => result.lessons),
      fetch("/api/progress")
        .then((response) => response.ok ? response.json() : Promise.reject())
        .catch(() => ({ completedLessonIds: [], reviewDueLessonIds: [] })),
    ]).then(([loadedCourse, data]: [
      LessonDefinition[],
      { completedLessonIds?: string[]; reviewDueLessonIds?: string[] },
    ]) => {
        const completed = [...new Set([...localCompleted, ...(data.completedLessonIds || [])])];
        let localModel = migrateCompletedLessons(completed, loadedCourse);
        if (savedModel) {
          try {
            localModel = normalizeLearnerModel(JSON.parse(savedModel));
          } catch {
            window.localStorage.removeItem(learnerModelKey);
          }
        }
        setCourse(loadedCourse);
        setLearnerModel(localModel);
        window.localStorage.setItem(learnerModelKey, JSON.stringify(localModel));
        setCompletedIds(completed);
        setSkippedIds(localSkipped.filter((id) => !completed.includes(id)));
        try {
          const saved = JSON.parse(window.localStorage.getItem(dailyCardsKey) || "null") as DailyCards | null;
          if (saved && Array.isArray(saved.ids) && saved.ids.length <= 2 && typeof saved.session === "string" && Number.isInteger(saved.position) && saved.position >= 0 && saved.position <= saved.ids.length) {
            const catalog = flashcardCatalog(loadedCourse, localModel, completed, initialCardLanguagesRef.current);
            const cards = saved.ids.map(id => catalog.find(card => card.id === id)).filter((card): card is Flashcard => Boolean(card));
            if (cards.length === saved.ids.length && cards.length) { setDailyPractice(saved); setDailyRoundCards(cards); }
            else window.localStorage.removeItem(dailyCardsKey);
          }
        } catch { window.localStorage.removeItem(dailyCardsKey); }

        let restored = false;
        try {
          const savedSession = JSON.parse(window.localStorage.getItem(lessonSessionKey) || "null") as { lessonId?: string; stage?: Stage; audioFirstVersion?: number; progressionVersion?: number; lessonSkipped?: boolean; wordIndex?: number; answer?: string; feedback?: FeedbackState; failedAttempts?: number; productionLanguage?: ProductionLanguage; spanishConfirmed?: boolean; reverseIndex?: number; destination?: AppDestination; scriptLanguage?: FoundationLanguage; sessionId?: string; sessionMode?: "new" | "review" | "strengthen" } | null;
          const restoredIndex = savedSession?.lessonId ? loadedCourse.findIndex((item) => item.id === savedSession.lessonId) : -1;
          if (savedSession && savedSession.sessionMode !== "review" && restoredIndex >= 0 && savedSession.stage && savedSession.stage !== "complete" && !savedSession.lessonSkipped && stages.includes(savedSession.stage) && !completed.includes(savedSession.lessonId || "")) {
            learningSessionIdRef.current = savedSession.sessionId || crypto.randomUUID();
            setLessonIndex(restoredIndex); setStage(savedSession.audioFirstVersion === 1 ? savedSession.stage : "listening"); setWordIndex(Math.max(0, savedSession.wordIndex || 0));
            setLessonSkipped(false);
            setAnswer(savedSession.answer || ""); setFeedback(savedSession.feedback || "idle"); setFailedAttempts(Math.max(0, savedSession.failedAttempts || 0));
            const restoredLesson = loadedCourse[restoredIndex];
            const resumedLanguage = savedSession.productionLanguage === "Vietnamese" ? "Vietnamese" : "Spanish";
            const spanishDone = hasSessionProduction(localModel, restoredLesson.objectiveId || restoredLesson.id, "Spanish", learningSessionIdRef.current);
            const currentProductionDone = hasSessionProduction(localModel, restoredLesson.objectiveId || restoredLesson.id, resumedLanguage, learningSessionIdRef.current);
            const resumeBridge = savedSession.stage === "mastery" && resumedLanguage === "Spanish" && spanishDone
              && initialCardLanguagesRef.current.includes("Vietnamese");
            setSpanishConfirmed(Boolean(savedSession.spanishConfirmed || spanishDone || resumedLanguage === "Vietnamese"));
            setProductionLanguage(resumeBridge ? "Vietnamese" : resumedLanguage);
            if (resumeBridge) { setAnswer(""); setFeedback("idle"); setFailedAttempts(0); }
            else if (savedSession.stage === "mastery" && currentProductionDone) {
              setFeedback("correct");
              setAnswer(savedSession.answer || (resumedLanguage === "Spanish" ? restoredLesson.mastery.answer : restoredLesson.bridgeMastery.answer));
            }
            setReverseIndex(Math.max(0, savedSession.reverseIndex || 0));
            const restoredDestination = savedSession.destination && ["lesson", "review", "path", "writing", "xray"].includes(savedSession.destination) ? savedSession.destination : "lesson";
            setDestination(restoredDestination); setXrayOpen(restoredDestination === "xray");
            if (restoredDestination === "writing") setScriptLanguage(savedSession.scriptLanguage || initialScriptLanguageRef.current || null);
            setSessionMode(savedSession.sessionMode || "new");
            restored = true;
          }
        } catch { /* A malformed session cannot affect durable progress. */ }
        if (!restored) {
          const selection = selectNextLesson(loadedCourse, localModel, completed, new Date(), "Spanish", localSkipped);
          learningSessionIdRef.current = crypto.randomUUID();
          if (selection.lesson) {
            setLessonIndex(loadedCourse.findIndex((item) => item.id === selection.lesson.id));
            if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reverse") {
              setStage("reverse");
              setReverseIndex(Math.max(0, createReverseRecallExercises(selection.lesson, true).findIndex((exercise) => exercise.from === selection.reviewEdge?.fromLanguage && exercise.to === selection.reviewEdge?.toLanguage)));
            }
            else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reconstruction") setStage("transform");
            else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "production") setStage("mastery");
            else if (selection.mode === "review" && selection.reviewEdge?.fromModality === "written" && selection.reviewEdge?.toModality === "meaning") setStage("recall");
          }
          else { setDestination("path"); setStage("complete"); }
          setSessionMode(selection.mode);
        }
        setSessionHydrated(true);
        window.localStorage.setItem("linguathread.completed-lessons.v1", JSON.stringify(completed));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!sessionHydrated || !lesson) return;
    window.localStorage.setItem(lessonSessionKey, JSON.stringify({
      lessonId: lesson.id, stage, audioFirstVersion: 1, progressionVersion: 1, lessonSkipped, wordIndex, answer, feedback, failedAttempts,
      productionLanguage, spanishConfirmed, reverseIndex, destination, scriptLanguage, sessionId: learningSessionIdRef.current, sessionMode,
    }));
  }, [answer, destination, failedAttempts, feedback, lesson, lessonSkipped, productionLanguage, reverseIndex, scriptLanguage, sessionHydrated, sessionMode, spanishConfirmed, stage, wordIndex]);

  const selectedLearningLanguages = activeSelections(profile).map((item) => item.language)
    .filter((language) => language !== profile.native);
  const stackSession = planStackSession(profile.selections, coordinateLanguageProgress(learnerModel, profile.selections));
  const activeLanguages = selectedLearningLanguages
    .map((language) => language.trim().toLocaleLowerCase());
  const bridgeEnabled = activeLanguages.includes("vietnamese");
  const stageIndex = Math.max(0, stages.indexOf(stage));
  const progress = ((stageIndex + (stage === "vocabulary" ? wordIndex / lesson.vocabulary.length : 0)) / (stages.length - 1)) * 100;
  const currentWord = lesson.vocabulary[wordIndex];
  const outsidePractice = outsidePracticeFor(lesson.level, lesson.unit);
  const reverseExercises = createReverseRecallExercises(lesson, bridgeEnabled);
  const literacyLanguages = [...new Set([...selectedLearningLanguages, ...(profile.native === "English" ? ["English" as const] : [])])]
    .map((language) => ({ name: language, id: speechLanguage(language) }))
    .filter((item): item is { name: LanguageName; id: FoundationLanguage } => item.id !== null);
  const visibleScriptLanguage = literacyLanguages.some((item) => item.id === scriptLanguage) ? scriptLanguage : literacyLanguages[0]?.id || null;
  const courseUnits = course.reduce<Array<{ key: string; level: string; unit: number; title: string; lessons: LessonDefinition[] }>>((units, item) => {
    const key = `${item.level}-${item.unit}`;
    const existing = units.find((unit) => unit.key === key);
    if (existing) existing.lessons.push(item);
    else units.push({ key, level: item.level, unit: item.unit, title: item.unitTitle, lessons: [item] });
    return units;
  }, []);

  function openDestination(next: AppDestination) {
    if (menuRef.current) menuRef.current.open = false;
    setDestination(next);
    setXrayOpen(next === "xray");
    setPlacementUnit(null);
    if (next === "writing") setScriptLanguage((current) => current || literacyLanguages[0]?.id || null);
    else setScriptLanguage(null);
  }

  function advanceVocabulary() {
    if (wordIndex < lesson.vocabulary.length - 1) setWordIndex((value) => value + 1);
    else setStage("recall");
  }

  function checkLevel() {
    setAccelerated(true);
    setAnswer("");
    setFeedback("idle");
    setStage("mastery");
  }

  function checkRecall() {
    const passed = lesson.recall.accepted.map(normalizeAnswer).includes(normalizeAnswer(answer));
    setFeedback(passed ? "correct" : "gentle");
    if (!passed) setFailedAttempts((value) => value + 1);
    recordAttempt("recall", passed, "Spanish", lesson, {
      fromLanguage: "Spanish", toLanguage: "English", fromModality: "written", toModality: "meaning", retrievalType: "recognition",
    }, passed ? undefined : "lexical", failedAttempts > 0);
  }

  function checkMastery() {
    const production = productionLanguage === "Spanish" ? lesson.mastery : lesson.bridgeMastery;
    const passed = production.accepted.map(normalizeAnswer).includes(normalizeAnswer(answer));
    recordAttempt("mastery", passed, productionLanguage, lesson, {
      fromLanguage: "English", toLanguage: productionLanguage, fromModality: "meaning", toModality: "written", retrievalType: "production",
    }, passed ? undefined : "production", failedAttempts > 0);
    if (passed && productionLanguage === "Spanish" && bridgeEnabled && sessionMode !== "review") {
      setSpanishConfirmed(true);
      setProductionLanguage("Vietnamese");
      setAnswer("");
      setFeedback("idle");
      setFailedAttempts(0);
      return;
    }
    if (!passed) setFailedAttempts((value) => value + 1);
    setFeedback(passed ? "correct" : "gentle");
    setMastery(passed);
  }

  function recordAttempt(
    kind: string,
    correct: boolean,
    language = "Spanish",
    evidenceLesson = lesson,
    edge?: RetrievalEdge,
    errorType?: "lexical" | "structural" | "script" | "listening" | "production" | "unknown",
    supported = false,
    sessionId = learningSessionIdRef.current || (learningSessionIdRef.current = crypto.randomUUID()),
    measuredLatencyMs?: number,
    eventId?: string,
  ) {
    const learningLanguage = language;
    const latencyMs = measuredLatencyMs ?? Math.max(0, Date.now() - attemptStartedAtRef.current);
    attemptStartedAtRef.current = Date.now();
    const updateEvidence = (current: LearnerModel) => {
      const next = recordEvidence(
        current,
        evidenceLesson.objectiveId || evidenceLesson.id,
        learningLanguage,
        correct,
        supported || kind === "supported-reconstruction" || kind === "transform-model",
        new Date(),
        edge,
        latencyMs,
        errorType,
        sessionId,
        eventId,
      );
      window.localStorage.setItem(learnerModelKey, JSON.stringify(next));
      return next;
    };
    if (eventId) {
      let current = learnerModel;
      try { current = normalizeLearnerModel(JSON.parse(window.localStorage.getItem(learnerModelKey) || "null")); } catch { /* Use the in-memory model. */ }
      setLearnerModel(updateEvidence(current));
    } else setLearnerModel(updateEvidence);
    fetch("/api/progress", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        type: "attempt",
        eventId,
        lessonId: evidenceLesson.id,
        objectiveId: evidenceLesson.objectiveId || evidenceLesson.id,
        skill: evidenceLesson.skill,
        kind,
        language,
        correct,
        supported: supported || kind === "supported-reconstruction" || kind === "transform-model",
        edgeKey: edge ? [edge.fromLanguage, edge.toLanguage, edge.fromModality, edge.toModality, edge.retrievalType].join(":") : undefined,
        fromLanguage: edge?.fromLanguage,
        toLanguage: edge?.toLanguage,
        fromModality: edge?.fromModality,
        toModality: edge?.toModality,
        retrievalType: edge?.retrievalType,
        errorType,
        latencyMs,
      }),
      keepalive: true,
    }).catch(() => undefined);
  }

  function recordScriptEvidence(unitId: string, mode: import("./script-literacy").ScriptTaskMode, correct: boolean, supported: boolean) {
    const languageName = literacyLanguages.find((item) => item.id === visibleScriptLanguage)?.name || visibleScriptLanguage || "script";
    const modalities: Record<string, [import("./learning-engine").RetrievalModality, import("./learning-engine").RetrievalModality]> = {
      "visual-recognition": ["script", "meaning"], "sound-to-form": ["sound", "script"], "form-to-sound": ["script", "sound"],
      "component-assembly": ["component", "script"], "keyboard-reconstruction": ["meaning", "input"], "device-dictation": ["sound", "input"],
      "meaning-retrieval": ["script", "meaning"], "unseen-transfer": ["structure", "script"],
    };
    const [fromModality, toModality] = modalities[mode];
    const retrievalType = mode === "unseen-transfer" ? "transfer" : mode.includes("reconstruction") || mode === "component-assembly" ? "reconstruction" : "recognition";
    const edge: RetrievalEdge = { fromLanguage: languageName, toLanguage: languageName, fromModality, toModality, retrievalType };
    setLearnerModel((current) => {
      const next = recordEvidence(current, unitId, languageName, correct, supported, new Date(), edge, Math.max(0, Date.now() - attemptStartedAtRef.current), correct ? undefined : mode === "sound-to-form" ? "listening" : mode === "component-assembly" ? "composition" : mode.includes("dictation") || mode.includes("keyboard") ? "input" : "script", learningSessionIdRef.current);
      window.localStorage.setItem(learnerModelKey, JSON.stringify(next));
      return next;
    });
    fetch("/api/progress", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ type: "attempt", lessonId: unitId, objectiveId: unitId, skill: "writing-system", kind: mode, language: languageName, correct, supported, edgeKey: [languageName, languageName, fromModality, toModality, retrievalType].join(":"), fromLanguage: languageName, toLanguage: languageName, fromModality, toModality, retrievalType, errorType: correct ? undefined : "script" }), keepalive: true }).catch(() => undefined);
  }

  function resetAnswer(nextStage?: Stage) {
    setAnswer("");
    setFeedback("idle");
    if (nextStage) {
      setFailedAttempts(0);
      setStage(nextStage);
    }
  }

  function learnFoundation() {
    setAccelerated(false);
    setWordIndex(0);
    resetAnswer("vocabulary");
  }

  function finishLesson() {
    if (lessonSkipped) { markLessonDeferred(); setStage("complete"); return; }
    const nextCompleted = completedIds.includes(lesson.id) ? completedIds : [...completedIds, lesson.id];
    setCompletedIds(nextCompleted);
    window.localStorage.setItem("linguathread.completed-lessons.v1", JSON.stringify(nextCompleted));
    const remainingSkipped = skippedIds.filter((id) => id !== lesson.id);
    setSkippedIds(remainingSkipped);
    window.localStorage.setItem(skippedLessonsKey, JSON.stringify(remainingSkipped));
    setLearnerModel((current) => {
      const next = completeSession(current);
      window.localStorage.setItem(learnerModelKey, JSON.stringify(next));
      return next;
    });
    fetch("/api/progress", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ type: "complete", lessonId: lesson.id, skill: lesson.skill, accelerated }), keepalive: true }).catch(() => undefined);
    setStage("complete");
  }

  function markLessonDeferred() {
    setLessonSkipped(true);
    const nextSkipped = [...new Set([...skippedIds, lesson.id])];
    setSkippedIds(nextSkipped);
    window.localStorage.setItem(skippedLessonsKey, JSON.stringify(nextSkipped));
    setMastery(false);
  }

  function skipLesson(language: string) {
    // Skipping is navigation, not evidence of an attempted response.
    void language;
    markLessonDeferred();
    setStage("complete");
  }

  function resetLesson(nextIndex = lessonIndex, mode: "new" | "review" | "strengthen" = "new") {
    setSessionMode(mode);
    learningSessionIdRef.current = crypto.randomUUID();
    setLessonIndex(nextIndex);
    setStage("listening");
    setWordIndex(0);
    setAnswer("");
    setFeedback("idle");
    setFailedAttempts(0);
    setMastery(false);
    setLessonSkipped(false);
    setProductionLanguage("Spanish");
    setSpanishConfirmed(false);
    setReverseIndex(0);
    setAccelerated(false);
    setDeepGrammar(false);
  }

  function saveDailyPractice(value: DailyCards) {
    setDailyPractice(value);
    window.localStorage.setItem(dailyCardsKey, JSON.stringify(value));
  }

  function closeDailyPractice() {
    setDailyPractice(null); setDailyRoundCards([]);
    window.localStorage.removeItem(dailyCardsKey);
  }

  function recordCardRating(card: Flashcard, known: boolean, session: string, latency: number, eventId?: string) {
    let current = learnerModel;
    if (eventId) try { current = normalizeLearnerModel(JSON.parse(window.localStorage.getItem(learnerModelKey) || "null")); } catch { /* Use the in-memory model. */ }
    const result = recordFlashcardRating(current, card, known, session, latency, new Date(), eventId);
    if (!result.reviewDelayDays) return;
    setLearnerModel(result.model);
    window.localStorage.setItem(learnerModelKey, JSON.stringify(result.model));
    fetch("/api/progress", { method: "POST", headers: jsonHeaders, body: JSON.stringify({
      type: "attempt", eventId, lessonId: card.lesson.id, objectiveId: card.objectiveId, skill: card.lesson.skill,
      kind: "flashcard-self-rating", language: card.language, correct: known, supported: true, latencyMs: latency,
      reviewDelayDays: result.reviewDelayDays,
      edgeKey: [card.edge.fromLanguage, card.edge.toLanguage, card.edge.fromModality, card.edge.toModality, card.edge.retrievalType].join(":"),
      ...card.edge,
    }), keepalive: true }).catch(() => undefined);
  }

  function continueLearning() {
    const cards = planFlashcards(flashcardQueue(course, learnerModel, completedIds, selectedLearningLanguages, new Date(), lesson.id), 2);
    // Advance the lesson first. A brief review cannot reset the communication position.
    if (cards.length) {
      setDailyRoundCards(cards);
      saveDailyPractice({ ids: cards.map(card => card.id), session: crypto.randomUUID(), position: 0, revealed: false });
    }

    const selection = selectNextLesson(course, learnerModel, completedIds, new Date(), "Spanish", skippedIds);
    setSessionMode(selection.mode);
    if (selection.lesson) {
      resetLesson(course.findIndex((item) => item.id === selection.lesson.id), selection.mode);
      if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reverse") {
        setStage("reverse");
        setReverseIndex(Math.max(0, createReverseRecallExercises(selection.lesson, bridgeEnabled).findIndex((exercise) => exercise.from === selection.reviewEdge?.fromLanguage && exercise.to === selection.reviewEdge?.toLanguage)));
      }
      else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reconstruction") setStage("transform");
      else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "production") setStage("mastery");
      else if (selection.mode === "review" && selection.reviewEdge?.fromModality === "written" && selection.reviewEdge?.toModality === "meaning") setStage("recall");
    }
    else { setDestination("path"); setStage("complete"); }
  }

  function completeSupportedRecall() {
    recordAttempt("supported-reconstruction", true, "Spanish", lesson, {
      fromLanguage: "English", toLanguage: "Spanish", fromModality: "meaning", toModality: "written", retrievalType: "reconstruction",
    });
    setFailedAttempts(0);
    if (sessionMode === "review") setFeedback("correct");
    else resetAnswer("sentence");
  }

  function completeSupportedMastery() {
    recordAttempt("supported-reconstruction", true, productionLanguage, lesson, {
      fromLanguage: "English", toLanguage: productionLanguage, fromModality: "meaning", toModality: "written", retrievalType: "reconstruction",
    });
    setFailedAttempts(0);
    if (productionLanguage === "Spanish" && bridgeEnabled && sessionMode !== "review") {
      setSpanishConfirmed(true);
      setProductionLanguage("Vietnamese");
      setAnswer("");
      setFeedback("idle");
      return;
    }
    setFeedback("correct");
    setMastery(false);
  }

  function closeXRay() {
    setXrayOpen(false);
    setDestination("lesson");
    requestAnimationFrame(() => menuRef.current?.querySelector("summary")?.focus());
  }

  function completeUnitPlacement(unitLessons: LessonDefinition[], passed: boolean) {
    if (!passed) return;
    const placementSessionId = crypto.randomUUID();
    const ids = unitLessons.map((item) => item.id);
    const nextCompleted = [...new Set([...completedIds, ...ids])];
    setCompletedIds(nextCompleted);
    setSkippedIds((current) => current.filter((id) => !ids.includes(id)));
    window.localStorage.setItem("linguathread.completed-lessons.v1", JSON.stringify(nextCompleted));
    let nextModel = learnerModel;
    for (const item of unitLessons) {
      nextModel = recordEvidence(nextModel, item.objectiveId || item.id, "Spanish", true, false, new Date(), {
        fromLanguage: "English", toLanguage: "Spanish", fromModality: "meaning", toModality: "written", retrievalType: "production",
      }, undefined, undefined, placementSessionId);
      fetch("/api/progress", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ type: "complete", lessonId: item.id, skill: item.skill, accelerated: true }), keepalive: true }).catch(() => undefined);
    }
    setLearnerModel(nextModel);
    window.localStorage.setItem(learnerModelKey, JSON.stringify(nextModel));
  }

  if (!sessionHydrated) return <main className="app-shell" aria-busy="true"><header className="topline"><BrandLogo /></header><section className="lesson-stage"><p role="status">Restoring your lesson…</p></section></main>;

  return (
    <main className={`app-shell stage-${stage} destination-${destination}`}>
      <header className="topline">
        <button className="wordmark" onClick={() => openDestination("lesson")} aria-label="Open current lesson"><BrandLogo /></button>
        <div className="lesson-context">
          <span className="language-mark">ES</span>
          <span>{lesson.level} · {lesson.unitTitle} · {String(lesson.lesson).padStart(2, "0")} · {sessionMode === "new" ? "New" : sessionMode === "review" ? "Review" : sessionMode === "complete" ? "Complete" : "Strengthen"}</span>
        </div>
        <nav className="header-actions" aria-label="Learning destinations">
          <button className="quiet-action today-action" aria-current={destination === "lesson" ? "page" : undefined} onClick={() => openDestination("lesson")}>Daily Learning Path</button>
          <button className="quiet-action" aria-current={destination === "review" ? "page" : undefined} onClick={() => openDestination("review")}>Review</button>
          <button className="quiet-action" aria-current={destination === "path" ? "page" : undefined} onClick={() => openDestination("path")}>Language Path</button>
        </nav>
        <details ref={menuRef} className="app-menu"><summary>☰ &nbsp; Menu</summary><div className="app-menu-panel">
            {literacyLanguages[0] && <button onClick={() => openDestination("writing")}>Writing System</button>}
            <button onClick={() => openDestination("xray")}>Expression X-Ray</button>
            <fieldset><legend>Appearance</legend>{(["system", "light", "dark"] as const).map(choice => <label key={choice}><input type="radio" name="appearance" aria-label={choice[0].toUpperCase() + choice.slice(1)} checked={appearance === choice} onChange={() => chooseAppearance(choice)} /> {choice[0].toUpperCase() + choice.slice(1)}</label>)}</fieldset>
        </div></details>
      </header>

      {destination === "lesson" && !dailyPractice && stage !== "complete" && (
        <div className="progress-track" aria-label={`Lesson ${Math.round(progress)}% complete`}>
          <span style={{ width: `${Math.max(4, progress)}%` }} />
        </div>
      )}

      <section ref={lessonStageRef} className="lesson-stage" aria-live="polite">
        {destination === "review" ? <ReviewSection key={selectedLearningLanguages.join(":")} course={course} model={learnerModel} languages={[...new Set([...selectedLearningLanguages, ...(profile.native === "English" ? ["English"] : [])])]}
          completedIds={completedIds} onCardRating={recordCardRating}
          onRevealed={(item, task, eventId) => {
            let current = learnerModel;
            try { current = normalizeLearnerModel(JSON.parse(window.localStorage.getItem(learnerModelKey) || "null")); } catch { /* Use the in-memory model. */ }
            if (!current.reviewEvents?.some(event => event.id === eventId)) {
              const next = { ...current, reviewEvents: [...(current.reviewEvents || []), { id: eventId, objectiveId: item.lesson.objectiveId || item.lesson.id, outcome: "revealed" as const, at: new Date().toISOString() }] };
              window.localStorage.setItem(learnerModelKey, JSON.stringify(next)); setLearnerModel(next);
            }
            fetch("/api/progress", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ type: "attempt", eventId, lessonId: item.lesson.id, objectiveId: item.lesson.objectiveId || item.lesson.id, skill: item.lesson.skill, kind: "review-revealed", language: task.language }), keepalive: true }).catch(() => undefined);
          }}
          onAttempt={(item, task, correct, supported, session, latency, eventId) => recordAttempt("targeted-review", correct, task.language, item.lesson, task.edge, correct ? undefined : task.edge.fromModality === "audio" ? "listening" : task.edge.toModality === "written" ? "production" : "lexical", supported, session, latency, eventId)}
          onContinue={() => { if (stage === "complete") continueLearning(); openDestination("lesson"); }} /> : destination === "writing" && visibleScriptLanguage ? <div className="focus-content"><ScriptCourseView key={visibleScriptLanguage} language={visibleScriptLanguage} languages={literacyLanguages} currentLesson={lesson} onLanguage={setScriptLanguage} onClose={() => openDestination("lesson")} onEvidence={recordScriptEvidence} /></div> : destination === "path" ? (
          placementUnit ? (() => {
            const unit = courseUnits.find((item) => item.level === placementUnit.level && item.unit === placementUnit.unit)!;
            return <UnitPlacement unit={unit} onClose={() => setPlacementUnit(null)} onFinish={(passed) => completeUnitPlacement(unit.lessons, passed)} onStudy={() => { const index = course.findIndex((item) => item.id === unit.lessons[0].id); resetLesson(index); openDestination("lesson"); }} />;
          })() : <LanguagePath course={course} profile={profile} model={learnerModel} completedIds={completedIds} skippedIds={skippedIds} currentId={lesson.id} writingLanguages={literacyLanguages}
            onEdit={() => { closeDailyPractice(); onEditLanguages(); }} onWriting={language => { setScriptLanguage(language); setDestination("writing"); }}
            onLesson={item => { resetLesson(course.findIndex(candidate => candidate.id === item.id)); openDestination("lesson"); }}
            onPlacement={(level, unit) => setPlacementUnit({ level, unit })} />
        ) : dailyPractice && dailyRoundCards.length > 0 ? <FlashcardRound key={dailyPractice.session} cards={dailyRoundCards} daily={dailyPractice} onDailyChange={saveDailyPractice} onRating={recordCardRating} onFinish={closeDailyPractice} /> : <LivePractice key={lesson.id} languages={selectedLearningLanguages} focus={`${lesson.title} · ${lesson.skill}`} prepareContext={() => practiceHandoff(practiceCapsule(lesson, profile, learnerModel, course, stage))}>
        {stage === "listening" && <AudioFirstListening key={lesson.id} lesson={lesson} course={course} onAttempt={(correct, supported) => recordAttempt("sound-to-meaning", correct, "Spanish", lesson, {
          fromLanguage: "Spanish", toLanguage: "English", fromModality: "audio", toModality: "meaning", retrievalType: "recognition",
        }, correct ? undefined : "listening", supported)} onContinue={() => sessionMode === "review" ? finishLesson() : setStage("transcript")} onTextContinue={() => setStage("transcript")} />}

        {stage === "transcript" && <div className="focus-content audio-first-content">
          <p className="eyebrow">Written form</p>
          <h1 lang="es">{lesson.sentence.target}</h1>
          <ListenButton text={lesson.sentence.target} language="es" />
          <div className="language-stack compact-stack">
            <StackLine role="Meaning anchor" language="English" value={lesson.sentence.anchor} />
            {bridgeEnabled && <StackLine role="Supporting bridge" language="Vietnamese" value={lesson.sentence.bridge} />}
          </div>
          <p className="instruction">Now connect the sounds to their written form. Next, examine the words and structure.</p>
          <button className="primary-action" onClick={() => setStage("vocabulary")}>Explore the words <span aria-hidden="true">→</span></button>
        </div>}

        {stage === "vocabulary" && (
          <div className="focus-content vocab-content" key={currentWord.word}>
            <p className="eyebrow">{lesson.title} · {wordIndex + 1} of {lesson.vocabulary.length}</p>
            <h1>{currentWord.word}</h1>
            <ListenButton text={currentWord.word} language="es" contextText={lesson.sentence.target} vocabulary />
            <div className="language-stack compact-stack">
              <StackLine role="Meaning anchor" language="English" value={currentWord.english} contextText={lesson.sentence.anchor} vocabulary />
              {bridgeEnabled && <StackLine role="Supporting bridge" language="Vietnamese" value={currentWord.vietnamese} contextText={lesson.sentence.bridge} vocabulary alternatives={lesson.id === "es-u1-l1-identity-origin" && currentWord.word === "soy" ? ["mình là", "tôi là"] : undefined} />}
            </div>
            <button className="selected-stack-ribbon" onClick={onEditLanguages}><span>Your selected stack</span>{selectedLearningLanguages.join(" · ")}</button>
            <p className="stack-session-note">{stackSession.explanation}</p>
            <p className="contemplative-note">{currentWord.note}</p>
            <button className="primary-action" onClick={advanceVocabulary}>
              {wordIndex === lesson.vocabulary.length - 1 ? "Practice the foundation" : "Continue"}
              <span aria-hidden="true">→</span>
            </button>
            {wordIndex === 0 && <button className="text-action calibration-action" onClick={checkLevel}>Already familiar? Check my level</button>}
          </div>
        )}

        {stage === "recall" && (
          <div className="focus-content exercise-content">
            <p className="eyebrow">Active recall</p>
            <h1 className="exercise-title">{lesson.recall.prompt}</h1>
            <p className="instruction">{lesson.recall.instruction}</p>
            {failedAttempts < 3 ? (
              <>
                <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkRecall} placeholder="Type your answer" label="Your answer" />
                {recallPartialHint && <div className="feedback gentle recall-partial" role="status">{recallPartialHint}</div>}
                {(feedback === "idle" || recallPartialHint) && <button className="primary-action" disabled={!answer.trim()} onClick={checkRecall}>{recallPartial && failedAttempts > 0 ? "Check again" : "Check"}</button>}
              </>
            ) : (
              <RecoveryBuilder
                answer={lesson.recall.rescue.answer}
                language="English"
                onComplete={completeSupportedRecall}
                onSkip={() => skipLesson("English")}
              />
            )}
            {feedback === "correct" && <Feedback kind="correct" title={lesson.recall.correct} detail="The answer is now connected to the structure beneath it." action={sessionMode === "review" ? "Finish review" : "See the stack"} onClick={() => sessionMode === "review" ? finishLesson() : resetAnswer("sentence")} />}
            {feedback === "gentle" && !recallPartialHint && failedAttempts < 3 && <Feedback kind="gentle" title="Make the meaning explicit." detail={`${lesson.recall.hint} · ${failedAttempts} of 3 attempts`} action="Try again" onClick={() => resetAnswer()} />}
          </div>
        )}

        {stage === "sentence" && (
          <InteractiveSentence model={sentenceAnatomyForLesson(lesson)} lesson={lesson} showBridge={bridgeEnabled} onContinue={() => resetAnswer("grammar")} />
        )}

        {stage === "grammar" && (
          <div className="focus-content grammar-content">
            <p className="eyebrow">{deepGrammar ? "Grammar studio" : "The stack beneath the sentence"}</p>
            <h1 className="grammar-line"><span>{lesson.grammar.focus}</span></h1>
            {!deepGrammar ? (
              <>
                <div className={`grammar-grid language-grammar-grid ${bridgeEnabled ? "" : "two-layers"}`}>
                  <article><span className="grammar-language">Spanish · target</span><strong>{lesson.grammar.target.pattern}</strong><p>{lesson.grammar.target.explanation}</p></article>
                  <article><span className="grammar-language">English · meaning anchor</span><strong>{lesson.grammar.anchor.pattern}</strong><p>{lesson.grammar.anchor.explanation}</p></article>
                  {bridgeEnabled && <article><span className="grammar-language">Vietnamese · supporting bridge</span><strong>{lesson.grammar.bridge.pattern}</strong><p>{lesson.grammar.bridge.explanation}</p></article>}
                </div>
                <p className="insight">{lesson.grammar.insight}</p>
                <button className="text-action grammar-depth-action" onClick={() => setDeepGrammar(true)}>Go deeper into the grammar</button>
                <button className="primary-action" onClick={() => setStage("transform")}>Build the Spanish <span aria-hidden="true">→</span></button>
              </>
            ) : (
              <>
                <div className="deep-grammar-grid">
                  {lesson.grammar.deep.map((item, index) => <article key={item.title}><span>{String(index + 1).padStart(2, "0")} · {item.title}</span><strong>{item.principle}</strong><p>{item.explanation}</p></article>)}
                </div>
                <p className="deep-grammar-summary">{lesson.grammar.summary}</p>
                <button className="text-action grammar-depth-action" onClick={() => setDeepGrammar(false)}>Return to the lesson view</button>
                <button className="primary-action" onClick={() => { setDeepGrammar(false); setStage("transform"); }}>Build the Spanish <span aria-hidden="true">→</span></button>
              </>
            )}
          </div>
        )}

        {stage === "transform" && <TransformExercise lesson={lesson} onAttempt={(correct, supported, language) => recordAttempt(supported ? "transform-model" : "transform", correct, language, lesson, {
          fromLanguage: "English", toLanguage: language, fromModality: "meaning", toModality: "written", retrievalType: "reconstruction",
        }, correct ? undefined : "structural", supported)} onComplete={() => sessionMode === "review" ? finishLesson() : resetAnswer("mastery")} onSkip={() => skipLesson(lesson.transform.language)} />}

        {stage === "mastery" && (
          <div className="focus-content exercise-content">
            <p className="eyebrow">{accelerated ? "Fluency check" : "Foundation check"} · {productionLanguage}</p>
            <h1 className="exercise-title">{productionLanguage === "Spanish" ? lesson.mastery.prompt : lesson.bridgeMastery.prompt}</h1>
            <p className="instruction">{productionLanguage === "Spanish" ? lesson.mastery.instruction : lesson.bridgeMastery.instruction}</p>
            {bridgeEnabled && <p className="production-path"><span className={productionLanguage === "Spanish" ? "active" : "complete"}>English meaning</span><i>→</i><span className={productionLanguage === "Spanish" ? "active" : "complete"}>Spanish</span><i>→</i><span className={productionLanguage === "Vietnamese" ? "active" : ""}>Vietnamese</span></p>}
            {spanishConfirmed && productionLanguage === "Vietnamese" && <p className="production-confirmation">Spanish secured · {lesson.mastery.answer}</p>}
            {failedAttempts < 3 ? (
              <>
                <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkMastery} placeholder={productionLanguage === "Spanish" ? "Escribe en español" : "Viết bằng tiếng Việt"} label={`${productionLanguage} answer`} />
                {feedback === "idle" && <button className="primary-action" disabled={!answer.trim()} onClick={checkMastery}>Check understanding</button>}
              </>
            ) : (
              <RecoveryBuilder
                answer={productionLanguage === "Spanish" ? lesson.mastery.answer : lesson.bridgeMastery.answer}
                language={productionLanguage}
                onComplete={completeSupportedMastery}
                onSkip={() => skipLesson(productionLanguage)}
              />
            )}
            {feedback === "gentle" && failedAttempts < 3 && accelerated && productionLanguage === "Spanish" && <Feedback kind="gentle" title="This foundation is worth making explicit." detail={lesson.mastery.hint} action="Learn the foundation" onClick={learnFoundation} />}
            {feedback === "gentle" && failedAttempts < 3 && !(accelerated && productionLanguage === "Spanish") && <Feedback kind="gentle" title={productionLanguage === "Spanish" ? lesson.mastery.hint : lesson.bridgeMastery.hint} detail={`${failedAttempts} of 3 attempts · Try once more from memory.`} action="Try again" onClick={() => resetAnswer()} />}
            {feedback === "correct" && (productionLanguage === "Vietnamese" || !bridgeEnabled || sessionMode === "review") && <Feedback kind="correct" title={productionLanguage === "Vietnamese" ? lesson.bridgeMastery.answer : lesson.mastery.answer} detail="Now recover the shared meaning from each language." action={sessionMode === "review" ? "Finish review" : "Reverse the direction"} onClick={() => sessionMode === "review" ? finishLesson() : resetAnswer("reverse")} />}
          </div>
        )}

        {stage === "reverse" && <ReverseRecall
          key={reverseExercises[reverseIndex]?.id}
          exercise={reverseExercises[reverseIndex]}
          position={reverseIndex + 1}
          total={reverseExercises.length}
          onAttempt={(correct, language) => recordAttempt("reverse-recall", correct, language, lesson, {
            fromLanguage: reverseExercises[reverseIndex].from,
            toLanguage: reverseExercises[reverseIndex].to,
            fromModality: "written", toModality: "meaning", retrievalType: "reverse",
          }, correct ? undefined : "structural")}
          onComplete={() => sessionMode === "review" ? finishLesson() : reverseIndex < reverseExercises.length - 1 ? setReverseIndex((value) => value + 1) : setStage("spoken")}
          onSkip={() => {
            // A skipped reverse prompt supplies no competence or failure evidence.
            markLessonDeferred();
            if (reverseIndex < reverseExercises.length - 1) setReverseIndex((value) => value + 1);
            else setStage("spoken");
          }}
        />}

        {stage === "spoken" && <SpokenSelfComparison lesson={lesson} onAttempt={() => recordAttempt("spoken-self-comparison", true, "Spanish", lesson, {
          fromLanguage: "English", toLanguage: "Spanish", fromModality: "meaning", toModality: "sound", retrievalType: "production",
        }, undefined, true)} onContinue={() => lessonSkipped ? setStage("complete") : finishLesson()} />}

        {stage === "complete" && (
          <div className="focus-content completion-content">
            <div className="completion-mark" aria-hidden="true">{lessonSkipped ? "·" : "✓"}</div>
            <p className="eyebrow">Lesson {lesson.lesson} {lessonSkipped ? "paused" : "mapped"}</p>
            <h1>{lessonSkipped ? "Return to this lesson later." : accelerated ? "This is already familiar." : lesson.title}</h1>
            <p className="completion-copy">{lessonSkipped ? "The skipped work remains open. No completion or mastery was recorded." : accelerated ? "Nuevo Flow recorded this foundation as familiar and will keep raising the level." : lesson.completion}</p>
            {!lessonSkipped && <div className="learning-signal">
              <span>{accelerated ? "Advance quickly" : "Review later to stabilize"}</span>
              <strong>Spanish · {lesson.skill}</strong>
              <p>{lesson.vocabulary.map((item) => item.word).join(" · ")}</p>
            </div>}
            {!lessonSkipped && outsidePractice && lesson.lesson % 4 === 0 && <aside className="outside-practice">
              <span>Beyond Nuevo Flow · optional practice</span>
              <p>{outsidePractice.prompt}</p>
            </aside>}
            <button className="primary-action" onClick={continueLearning}>Continue learning <span aria-hidden="true">→</span></button>
            <button className="text-action" onClick={() => openDestination("review")}>Focused review</button>
            <button className="text-action edit-languages-action" onClick={onEditLanguages}>Edit language stack</button>
          </div>
        )}

        </LivePractice>}
      </section>

      {xrayOpen && <UniversalXRay key={lesson.id} lesson={lesson} showBridge={bridgeEnabled} model={lesson.anatomy} initialLanguage={productionLanguage} onClose={closeXRay} />}

      <footer className="lesson-footer">
        <span>{stage === "complete" ? `${completedIds.length} of ${course.length} published lessons mapped` : `Spanish course · English meaning anchor · ${selectedLearningLanguages.length} selected language${selectedLearningLanguages.length === 1 ? "" : "s"}`}</span>
        <span>{mastery ? "Written attempt recorded" : "Sound, meaning and writing · No streaks"}</span>
      </footer>
    </main>
  );
}

function UnitPlacement({ unit, onClose, onFinish, onStudy }: {
  unit: { level: string; unit: number; title: string; lessons: LessonDefinition[] };
  onClose: () => void;
  onFinish: (passed: boolean) => void;
  onStudy: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [score, setScore] = useState(0);
  const [result, setResult] = useState<"idle" | "correct" | "gentle" | "passed" | "review">("idle");
  const current = unit.lessons[index];
  const required = Math.max(1, Math.ceil(unit.lessons.length * .75));

  function check() {
    const correct = current.mastery.accepted.map(normalizeAnswer).includes(normalizeAnswer(answer));
    setResult(correct ? "correct" : "gentle");
  }

  function advance() {
    const earned = result === "correct" ? 1 : 0;
    const nextScore = score + earned;
    if (index === unit.lessons.length - 1) {
      const passed = nextScore >= required;
      setScore(nextScore);
      setResult(passed ? "passed" : "review");
      onFinish(passed);
      return;
    }
    setScore(nextScore);
    setIndex((value) => value + 1);
    setAnswer("");
    setResult("idle");
  }

  if (result === "passed" || result === "review") return <div className="focus-content placement-content">
    <p className="eyebrow">{unit.level} · Unit {unit.unit}</p>
    <h1>{result === "passed" ? "This unit is already yours." : "A little focused study will help."}</h1>
    <p className="instruction">You recalled {score} of {unit.lessons.length} independently. {result === "passed" ? "The unit is marked complete and your next available material has moved forward." : `Passing requires ${required}. No lesson was marked complete.`}</p>
    {result === "passed" ? <button className="primary-action" onClick={onClose}>Return to the path <span aria-hidden="true">→</span></button> : <button className="primary-action" onClick={onStudy}>Begin this unit <span aria-hidden="true">→</span></button>}
    <button className="text-action" onClick={onClose}>Return to the course map</button>
  </div>;

  return <div className="focus-content placement-content">
    <button className="back-action" onClick={onClose} aria-label="Leave unit check">←</button>
    <p className="eyebrow">Test out · {unit.level} Unit {unit.unit} · {index + 1} of {unit.lessons.length}</p>
    <h1>{unit.title}</h1>
    <p className="instruction">{current.mastery.prompt}</p>
    <AnswerField value={answer} onChange={(value) => { setAnswer(value); setResult("idle"); }} onEnter={check} placeholder="Write in Spanish" label="Unit check answer" />
    {result === "idle" && <button className="primary-action" disabled={!answer.trim()} onClick={check}>Check answer</button>}
    {result === "correct" && <Feedback kind="correct" title="Independent recall confirmed." detail={current.mastery.answer} action={index === unit.lessons.length - 1 ? "Finish check" : "Next question"} onClick={advance} />}
    {result === "gentle" && <Feedback kind="gentle" title="This pathway needs review." detail={`Model: ${current.mastery.answer}`} action={index === unit.lessons.length - 1 ? "Finish check" : "Continue check"} onClick={advance} />}
    <p className="placement-standard">Pass with {required} of {unit.lessons.length} independent responses. The check never reveals a model before you answer.</p>
  </div>;
}

function LanguageSetup({ initialProfile, onComplete, onCancel }: { initialProfile?: LanguageProfile; onComplete: (profile: LanguageProfile) => void; onCancel?: () => void }) {
  const launchProfile = initialProfile ? launchProfileView(initialProfile) : undefined;
  const [step, setStep] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [native, setNative] = useState<LanguageName>(launchProfile?.native ?? "English");
  const [second, setSecond] = useState<LanguageName | null>(launchProfile ? launchProfile.second : "Vietnamese");
  const [secondConfidence, setSecondConfidence] = useState<Confidence>(launchProfile?.secondConfidence ?? "developing");
  const [additional, setAdditional] = useState<LanguageName[]>(launchProfile?.additional ?? ["Spanish"]);
  const [startingChoices, setStartingChoices] = useState<Record<string, { communicationStart: "foundations" | "check"; writingStart: "foundations" | "check" }>>(() => Object.fromEntries(
    (launchProfile?.selections || []).map((item) => [item.language, { communicationStart: item.communicationStart, writingStart: item.writingStart }]),
  ));

  const selectedLearningLanguages = Array.from(new Set([...(second ? [second] : []), ...additional]));
  const totalSteps = 4;

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      headingRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  const goToStep = (nextStep: number) => setStep(Math.max(0, Math.min(totalSteps - 1, nextStep)));

  function setLearningOrder(next: LanguageName[]) {
    setSecond(next[0] || null);
    setAdditional(next.slice(1));
  }

  function moveLanguage(index: number, delta: number) {
    const next = [...selectedLearningLanguages] as LanguageName[];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setLearningOrder(next);
  }

  function completeSetup() {
    // Called only by the explicit save event.
    // eslint-disable-next-line react-hooks/purity
    const now = Date.now();
    const selected = selectedLearningLanguages as LanguageName[];
    const retained = new Map((initialProfile?.selections || []).map((item) => [item.language, item]));
    const active: LanguageSelection[] = selected.map((name, priority) => {
      const previous = retained.get(name);
      const choice = startingChoices[name];
      return {
        language: name, status: "active", priority,
        communicationStart: choice?.communicationStart || previous?.communicationStart || "foundations",
        writingStart: choice?.writingStart || previous?.writingStart || "foundations",
        addedAt: previous?.addedAt || now,
      };
    });
    const paused: LanguageSelection[] = [...retained.values()]
      .filter((item) => isLaunchLanguageName(item.language) && !selected.includes(item.language) && item.language !== native)
      .map((item, index) => ({ ...item, status: "paused", priority: active.length + index }));
    // The visible picker cannot change archived languages or their history.
    const archived = [...retained.values()].filter((item) => !isLaunchLanguageName(item.language))
      .map((item, index) => ({ ...item, priority: active.length + paused.length + index }));
    const base = normalizeLanguageProfile({
      ...(initialProfile || {}), schemaVersion: 2, revision: initialProfile?.revision || 0,
      modifiedAt: initialProfile?.modifiedAt || now, native, second: active[0]?.language || null,
      secondConfidence: active.length ? secondConfidence : null,
      additional: active.slice(1).map((item) => item.language), selections: [...active, ...paused, ...archived],
    }, now)!;
    onComplete(base);
  }

  return (
    <main className="app-shell setup-shell">
      <header className="topline setup-topline">
        <span className="wordmark static-wordmark"><BrandLogo /></span>
        <div className="lesson-context"><span>Your language stack</span></div>
        <div className="setup-exit">{onCancel && <button className="text-action" onClick={onCancel}>Cancel</button>}<span className="setup-step-count">{step + 1} of {totalSteps}</span></div>
      </header>
      <div className="progress-track"><span style={{ width: `${((step + 1) / totalSteps) * 100}%` }} /></div>

      <section className="lesson-stage setup-stage">
        {step === 0 && (
          <SetupFrame headingRef={headingRef} eyebrow="Your native anchor" title="What language shaped your first thoughts?" description="Nuevo Flow uses your native language to make unfamiliar grammar immediately intelligible.">
            <LanguagePicker selected={[native]} excluded={[]} onSelect={(language) => setNative(language)} />
            <button className="primary-action" onClick={() => { if (second === native) setSecond(null); goToStep(1); }}>Continue <span aria-hidden="true">→</span></button>
          </SetupFrame>
        )}

        {step === 1 && (
          <SetupFrame headingRef={headingRef} onBack={() => goToStep(0)} eyebrow="Your first learning priority" title="Which language would you like to learn?" description="This language keeps its own curriculum position and mastery. You can add more without restarting it.">
            <LanguagePicker selected={second ? [second] : []} excluded={[native]} onSelect={(language) => setSecond(language)} />
            {second && <ConfidencePicker value={secondConfidence} onChange={setSecondConfidence} />}
            <button className="primary-action" onClick={() => goToStep(2)}>Continue <span aria-hidden="true">→</span></button>
            <button className="text-action" onClick={() => { setSecond(null); goToStep(2); }}>Choose several languages together</button>
          </SetupFrame>
        )}

        {step === 2 && (
          <SetupFrame headingRef={headingRef} onBack={() => goToStep(1)} eyebrow="Your complete learning stack" title="Which other languages would you like to learn?" description="Add, pause, and reorder languages without losing the independent progress already earned in any of them.">
            <LanguagePicker
              selected={additional}
              excluded={[native, ...(second ? [second] : [])]}
              multiple
              onSelect={(language) => setAdditional((current) => current.includes(language) ? current.filter((item) => item !== language) : [...current, language])}
            />
            <button className="primary-action" onClick={() => goToStep(3)}>Shape my stack <span aria-hidden="true">→</span></button>
            <button className="text-action" onClick={() => goToStep(3)}>That is enough for now</button>
          </SetupFrame>
        )}

        {step === 3 && (
          <div className="focus-content setup-content ready-content">
            <button className="setup-back" onClick={() => goToStep(2)} aria-label="Return to additional languages">←</button>
            <p className="eyebrow">Your learning architecture</p>
            <h1 ref={headingRef} tabIndex={-1}>Your languages can help one another.</h1>
            <div className="profile-stack">
              <ProfileLanguage index="01" role="Native anchor" language={native} />
              {selectedLearningLanguages.map((language, index) => <div className="profile-language-editor" key={language}>
                <ProfileLanguage index={String(index + 2).padStart(2, "0")} role={index === 0 ? "First learning priority" : "Selected learning language"} language={language} detail={index === 0 ? confidenceLabels[secondConfidence] : undefined} />
                <div className="profile-language-actions" aria-label={`${language} settings`}>
                  <button disabled={index === 0} onClick={() => moveLanguage(index, -1)} aria-label={`Move ${language} earlier`}>↑</button>
                  <button disabled={index === selectedLearningLanguages.length - 1} onClick={() => moveLanguage(index, 1)} aria-label={`Move ${language} later`}>↓</button>
                  <button onClick={() => setLearningOrder(selectedLearningLanguages.filter((item) => item !== language) as LanguageName[])}>Pause</button>
                </div>
                {!initialProfile?.selections.some((item) => item.language === language) && <div className="language-starting-points">
                  <span>{language} · communication</span>
                  <button className={(startingChoices[language]?.communicationStart || "foundations") === "foundations" ? "selected" : ""} onClick={() => setStartingChoices((current) => ({ ...current, [language]: { communicationStart: "foundations", writingStart: current[language]?.writingStart || "foundations" } }))}>Begin foundations</button>
                  <button className={startingChoices[language]?.communicationStart === "check" ? "selected" : ""} onClick={() => setStartingChoices((current) => ({ ...current, [language]: { communicationStart: "check", writingStart: current[language]?.writingStart || "foundations" } }))}>Check my knowledge</button>
                  <span>{language} · writing system</span>
                  <button className={(startingChoices[language]?.writingStart || "foundations") === "foundations" ? "selected" : ""} onClick={() => setStartingChoices((current) => ({ ...current, [language]: { communicationStart: current[language]?.communicationStart || "foundations", writingStart: "foundations" } }))}>Begin script foundations</button>
                  <button className={startingChoices[language]?.writingStart === "check" ? "selected" : ""} onClick={() => setStartingChoices((current) => ({ ...current, [language]: { communicationStart: current[language]?.communicationStart || "foundations", writingStart: "check" } }))}>Check script knowledge</button>
                </div>}
              </div>)}
            </div>
            <p className="setup-description ready-description">Your complete {selectedLearningLanguages.length}-language selection is retained and remains available from every primary screen. Spanish currently has the reviewed communication course; each selected language has its own independent Writing System path where applicable. Explanations remain grounded in {native}, and Nuevo Flow will never silently substitute an unreviewed lesson for a language you chose.</p>
            <button className="primary-action" onClick={completeSetup}>{initialProfile ? "Save language stack" : "Begin with foundations"} <span aria-hidden="true">→</span></button>
            <button className="text-action" onClick={() => goToStep(0)}>Edit my languages</button>
          </div>
        )}
      </section>

      <footer className="lesson-footer"><span>Language begins from what you already know</span><span>The Language Stacking App · Language stacking</span></footer>
    </main>
  );
}

function SetupFrame({ eyebrow, title, description, children, headingRef, onBack }: { eyebrow: string; title: string; description: string; children: React.ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>; onBack?: () => void }) {
  return <div className="focus-content setup-content">{onBack && <button className="setup-back" onClick={onBack} aria-label="Return to previous step">←</button>}<p className="eyebrow">{eyebrow}</p><h1 ref={headingRef} tabIndex={-1}>{title}</h1><p className="setup-description">{description}</p>{children}</div>;
}

const confidenceLabels: Record<Confidence, string> = { developing: "Developing", comfortable: "Comfortable", strong: "Strong" };

function ConfidencePicker({ value, onChange }: { value: Confidence; onChange: (confidence: Confidence) => void }) {
  return (
    <div className="confidence-field">
      <span>How available does this language feel?</span>
      <div className="confidence-options" role="radiogroup" aria-label="Language confidence">
        {(Object.keys(confidenceLabels) as Confidence[]).map((confidence) => <button key={confidence} className={value === confidence ? "selected" : ""} role="radio" aria-checked={value === confidence} onClick={() => onChange(confidence)}>{confidenceLabels[confidence]}</button>)}
      </div>
    </div>
  );
}

function LanguagePicker({ selected, excluded, multiple = false, onSelect }: { selected: LanguageName[]; excluded: LanguageName[]; multiple?: boolean; onSelect: (language: LanguageName) => void }) {
  const [query, setQuery] = useState("");
  const choices = commonLanguages.filter((language) => !excluded.includes(language) && language.toLowerCase().includes(query.trim().toLowerCase())).slice(0, query ? 12 : 9);

  return (
    <div className="language-picker">
      <input className="language-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search languages" aria-label="Search languages" />
      <div className="language-options" role={multiple ? "group" : "radiogroup"} aria-label="Languages">
        {choices.map((language) => <button key={language} className={selected.includes(language) ? "selected" : ""} onClick={() => onSelect(language)} role={multiple ? undefined : "radio"} aria-checked={multiple ? undefined : selected.includes(language)}><span>{language}</span>{selected.includes(language) && <em>{multiple ? "Added" : "Selected"}</em>}</button>)}
      </div>
      {multiple && selected.length > 0 && <div className="selected-languages" aria-label="Selected additional languages">{selected.map((language) => <button key={language} onClick={() => onSelect(language)}>{language}<span aria-hidden="true">×</span></button>)}</div>}
    </div>
  );
}

function ProfileLanguage({ index, role, language, detail }: { index: string; role: string; language: string; detail?: string }) {
  return <div className="profile-language"><span>{index}</span><div><small>{role}{detail && <em> · {detail}</em>}</small><strong>{language}</strong></div></div>;
}

function StackLine({ role, language, value, contextText, vocabulary = false, alternatives }: { role: string; language: string; value: string; contextText?: string; vocabulary?: boolean; alternatives?: string[] }) {
  const audioLanguage = speechLanguage(language);
  const [selectedAlternative, setSelectedAlternative] = useState("");
  const selectedForm = alternatives?.includes(selectedAlternative) ? selectedAlternative : alternatives?.[0];
  if (alternatives && audioLanguage && selectedForm) return (
    <div className="stack-line">
      <span>{role}<small>{language}</small></span>
      <div className="stack-audio-alternatives">
        <div className="stack-phrase-picker" role="group" aria-label="Vietnamese phrase to hear">
          {alternatives.map((form, i) => <span key={form}>{i > 0 && <span className="stack-phrase-divider" aria-hidden="true">/</span>}<button type="button" lang={audioLanguage} aria-pressed={form === selectedForm} onClick={() => setSelectedAlternative(form)}>{form}</button></span>)}
        </div>
        <ListenButton key={selectedForm} text={selectedForm} language={audioLanguage} vocabulary approvedOnly compact labelText={selectedForm} />
      </div>
    </div>
  );
  return <div className="stack-line"><span>{role}<small>{language}</small></span><div><strong>{value}</strong>{audioLanguage && <ListenButton text={value} language={audioLanguage} contextText={contextText} vocabulary={vocabulary} compact />}</div></div>;
}

function Feedback({ kind, title, detail, action, onClick }: { kind: "correct" | "gentle"; title: string; detail?: string; action: string; onClick: () => void }) {
  return <div className={`feedback ${kind}`}><div><strong>{title}</strong>{detail && <p>{detail}</p>}</div><button onClick={onClick}>{action} <span aria-hidden="true">→</span></button></div>;
}

function RecoveryBuilder({ answer, language, onComplete, onSkip }: { answer: string; language: string; onComplete: () => void; onSkip: () => void }) {
  const [typedAnswer, setTypedAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const isCorrect = normalizeAnswer(typedAnswer) === normalizeAnswer(answer);

  return (
    <div className="recovery-builder">
      <p className="recovery-intro"><strong>Here is the model.</strong><span>Type it to reinforce the pattern, or skip this lesson for now.</span></p>
      <div className="target-model"><span>Target model</span><strong>{answer}</strong>{speechLanguage(language) && <ListenButton text={answer} language={speechLanguage(language)!} />}</div>
      <AnswerField value={typedAnswer} onChange={(value) => { setTypedAnswer(value); setChecked(false); }} onEnter={() => setChecked(true)} placeholder="Type the model" label="Supported answer" />
      {!checked && <button className="primary-action" onClick={() => setChecked(true)}>Check model</button>}
      {checked && isCorrect && <Feedback kind="correct" title="You rebuilt the meaning." detail="This will return in review so it can become available without support." action="Continue" onClick={onComplete} />}
      {checked && !isCorrect && <Feedback kind="gentle" title="Keep the model in view." detail="Type the model exactly, then continue." action="Try again" onClick={() => { setTypedAnswer(""); setChecked(false); }} />}
      <button className="text-action" onClick={onSkip}>Skip this lesson for now</button>
    </div>
  );
}

function TransformExercise({ lesson, onAttempt, onComplete, onSkip }: { lesson: LessonDefinition; onAttempt: (correct: boolean, supported: boolean, language: string) => void; onComplete: () => void; onSkip: () => void }) {
  const [answer, setAnswer] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [feedback, setFeedback] = useState<"idle" | "correct" | "gentle">("idle");
  const modelVisible = failedAttempts >= 3;
  const targetLanguage = lesson.transform.language;
  const placeholder = targetLanguage === "Spanish" ? "Escribe en español" : targetLanguage === "Vietnamese" ? "Viết bằng tiếng Việt" : `Write in ${targetLanguage}`;

  function checkAnswer() {
    const passed = lesson.transform.accepted.map(normalizeAnswer).includes(normalizeAnswer(answer));
    onAttempt(passed, failedAttempts > 0 || modelVisible, targetLanguage);
    if (!passed) setFailedAttempts((value) => value + 1);
    setFeedback(passed ? "correct" : "gentle");
  }

  return (
    <div className="focus-content transform-content">
      <p className="eyebrow">Build the target</p>
      <h1 className="exercise-title">{lesson.transform.prompt}</h1>
      <p className="bridge-reminder">{lesson.transform.bridgeReminder}</p>
      <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkAnswer} placeholder={placeholder} label={`${targetLanguage} target answer`} />
      {feedback === "idle" && <button className="primary-action" onClick={checkAnswer}>Check structure</button>}
      {modelVisible && <div className="target-model" role="status"><span>Target model</span><strong>{lesson.transform.answer}</strong>{speechLanguage(targetLanguage) && <ListenButton text={lesson.transform.answer} language={speechLanguage(targetLanguage)!} />}<p>Type this sentence to secure the pattern, or skip this lesson for now.</p></div>}
      {feedback === "gentle" && !modelVisible && <Feedback kind="gentle" title={lesson.transform.hint} detail={`${failedAttempts} of 3 attempts. Try again from the structure.`} action="Try again" onClick={() => { setAnswer(""); setFeedback("idle"); }} />}
      {feedback === "gentle" && modelVisible && <Feedback kind="gentle" title="Here is the model." detail="Read it, type it, and let the sentence settle into the stack." action="Try again" onClick={() => { setAnswer(""); setFeedback("idle"); }} />}
      {feedback === "correct" && <Feedback kind="correct" title="Natural and complete." detail="You produced the target sentence from the structure." action="Final check" onClick={onComplete} />}
      {modelVisible && <button className="text-action" onClick={onSkip}>Skip this lesson for now</button>}
    </div>
  );
}

function AudioFirstListening({ lesson, course, onAttempt, onContinue, onTextContinue }: { lesson: LessonDefinition; course: LessonDefinition[]; onAttempt: (correct: boolean, supported: boolean) => void; onContinue: () => void; onTextContinue: () => void }) {
  const [playbacks, setPlaybacks] = useState(0);
  const [played, setPlayed] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [reviewedAudio, setReviewedAudio] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const index = course.findIndex((item) => item.id === lesson.id);
  const distractors = course.filter((item) => item.id !== lesson.id && item.sentence.anchor !== lesson.sentence.anchor);
  const choices = [lesson.sentence.anchor, ...[distractors[(index + 1) % distractors.length], distractors[(index + 2) % distractors.length]].map((item) => item?.sentence.anchor).filter((item): item is string => !!item)];
  const orderedChoices = [choices[1], choices[0], choices[2]].filter((item): item is string => !!item);
  return <div className="focus-content audio-first-content">
    <p className="eyebrow">Listen · understand</p>
    <h1>What does the speaker mean?</h1>
    <p className="instruction">Play the Spanish first. Its written form appears after your meaning choice.</p>
    <ListenButton text={lesson.sentence.target} language="es" onComplete={(reviewed) => { setReviewedAudio(Boolean(reviewed)); setAudioError(false); setPlayed(true); setPlaybacks((count) => count + 1); }} onError={() => setAudioError(true)} />
    {played && <p className="audio-quality-note">{reviewedAudio ? "Reviewed lesson audio" : "Instructional audio · pronunciation not reviewed"}</p>}
    {audioError && <div role="alert"><p>Audio could not play. Retry Listen, or continue this lesson through text.</p><p className="instruction">Continuing through text does not count as a listening attempt.</p><button className="primary-action" onClick={onTextContinue}>Continue with text <span aria-hidden="true">→</span></button></div>}
    {played && choice === null && <fieldset className="listening-choices"><legend>Choose the meaning you heard</legend>{orderedChoices.map((meaning) => <button type="button" key={meaning} className="quiet-action" onClick={() => { setChoice(meaning); onAttempt(meaning === lesson.sentence.anchor, !reviewedAudio || playbacks > 1); }}>{meaning}</button>)}</fieldset>}
    {choice !== null && <div role="status"><p>{choice === lesson.sentence.anchor ? "Meaning connected." : `The meaning is: ${lesson.sentence.anchor}`}</p><p className="instruction">The transcript is ready. This attempt stays separate from reading and writing.</p><button className="primary-action" onClick={onContinue}>Reveal the written form <span aria-hidden="true">→</span></button></div>}
  </div>;
}

function SpokenSelfComparison({ lesson, onAttempt, onContinue }: { lesson: LessonDefinition; onAttempt: () => void; onContinue: () => void }) {
  const [said, setSaid] = useState(false);
  return <div className="focus-content audio-first-content">
    <p className="eyebrow">Produce · spoken self-check</p>
    <h1>Say the phrase aloud.</h1>
    <p className="instruction">Imagine saying this to someone in the situation you just studied. Speak naturally, then replay the model and compare what you heard.</p>
    <p className="spoken-model" lang="es">{lesson.sentence.target}</p>
    <ListenButton text={lesson.sentence.target} language="es" />
    {!said ? <button className="primary-action" onClick={() => { setSaid(true); onAttempt(); }}>I said it aloud</button> : <div role="status"><p>Compare your rhythm, sounds and word order with the model. Repeat once if useful.</p><p className="instruction">This is a self-reported spoken attempt. Nuevo Flow has not graded your pronunciation.</p><button className="primary-action" onClick={onContinue}>Finish lesson <span aria-hidden="true">→</span></button></div>}
    {!said && <button className="text-action" onClick={onContinue}>Continue without speaking</button>}
  </div>;
}

function ReverseRecall({ exercise, position, total, onAttempt, onComplete, onSkip }: { exercise: LessonTranslationExercise; position: number; total: number; onAttempt: (correct: boolean, language: string) => void; onComplete: () => void; onSkip: () => void }) {
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<FeedbackState>("idle");
  const [failedAttempts, setFailedAttempts] = useState(0);

  function checkAnswer() {
    const passed = exercise.accepted.map(normalizeAnswer).includes(normalizeAnswer(answer));
    onAttempt(passed, exercise.evidenceLanguage);
    if (!passed) setFailedAttempts((value) => value + 1);
    setFeedback(passed ? "correct" : "gentle");
  }

  return <div className="focus-content exercise-content reverse-recall">
    <p className="eyebrow">Reverse recall · {position} of {total}</p>
    <p className="translation-direction">{exercise.from} <span aria-hidden="true">→</span> {exercise.to}</p>
    <h1 className="exercise-title" lang={exercise.from === "Spanish" ? "es" : "vi"}>{exercise.prompt}</h1>
    <p className="instruction">{exercise.instruction}</p>
    {speechLanguage(exercise.from) && <div className="reverse-audio"><ListenButton text={exercise.prompt} language={speechLanguage(exercise.from)!} /></div>}
    {failedAttempts < 3 ? <>
      <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkAnswer} placeholder="Write the English meaning" label="English answer" />
      {feedback === "idle" && <button className="primary-action" disabled={!answer.trim()} onClick={checkAnswer}>Check meaning</button>}
    </> : <RecoveryBuilder answer={exercise.answer} language={exercise.to} onComplete={onComplete} onSkip={onSkip} />}
    {feedback === "gentle" && failedAttempts < 3 && <Feedback kind="gentle" title="Return to the complete meaning." detail={`${failedAttempts} of 3 attempts · Read the ${exercise.from} as a whole.`} action="Try again" onClick={() => { setAnswer(""); setFeedback("idle"); }} />}
    {feedback === "correct" && <Feedback kind="correct" title={exercise.answer} detail={`You recovered the meaning directly from ${exercise.from}.`} action={position < total ? "Continue reverse recall" : "Complete lesson"} onClick={onComplete} />}
  </div>;
}
