"use client";
import { newSessionId } from "./session-id";
import { editorialFor, alignmentCaution } from "./lesson-editorial.ts";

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
import { loadCurriculum, type CurriculumResult } from "./curriculum-cache";
import { assessResponse, formInstruction, listeningMeaningChoices } from "./assessment-integrity";
import { communicationView, productionFor } from "./communication-course";
import { restoredWordIndex } from "./curriculum-contract";
import { outsidePracticeFor } from "./course-map";
import { planStackSession } from "./stack-coordination";
import {
  activeSelections, chooseAuthoritativeProfile, LanguageName, LanguageProfile,
  LanguageSelection, markProfileSynchronized, normalizeLanguageProfile,
  launchLanguageChoices, isLaunchLanguageName, launchProfileView, updateSelections, activeCommunicationLanguages, courseEntry, courseEntryLabel, type CourseEntry, type CommunicationLanguage,
} from "./language-profile";
import {
  completeSession, coordinateLanguageProgress, emptyLearnerModel, LearnerModel, RetrievalEdge,
  hasSessionProduction, migrateCompletedLessons, normalizeLearnerModel, recordEvidence, selectNextLesson,
} from "./learning-engine";

type Stage = "listening" | "transcript" | "vocabulary" | "recall" | "sentence" | "grammar" | "transform" | "mastery" | "reverse" | "spoken" | "complete";
type AppDestination = "lesson" | "review" | "path" | "writing" | "xray";
type FeedbackState = "idle" | "correct" | "gentle" | "unverified";
type Confidence = "developing" | "comfortable" | "strong";
type ProductionLanguage = "Spanish" | "Vietnamese";

const commonLanguages = [...launchLanguageChoices];

const stages: Stage[] = ["listening", "transcript", "vocabulary", "recall", "sentence", "grammar", "transform", "mastery", "reverse", "spoken", "complete"];
const learnerIdKey = "linguathread.learner-id.v1";
const learnerModelKey = "linguathread.learner-model.v1";
const spanishLessonSessionKey = "linguathread.main-lesson-session.v1";
const spanishPlacementEntryKey = "nuevo-flow.spanish-placement-entry.v1";
const spanishDailyCardsKey = "nuevo-flow.daily-reinforcement.v1";
const spanishSkippedLessonsKey = "linguathread.skipped-lessons.v1";
const spanishCompletedKey = "linguathread.completed-lessons.v1";
const vietnameseCompletedKey = "linguathread.completed-lessons.vi.v1";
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
  const [resume, setResume] = useState<{ label: string; detail?: string } | null>(null);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [entryIntent, setEntryIntent] = useState<{ revision: number; entry: CourseEntry } | null>(null);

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
    if (localProfile) queueMicrotask(() => {
      setProfile(localProfile); setLoaded(true);
      setResume(resumeDescription(localProfile));
    });

    fetch("/api/session", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ legacyLearnerId }) })
      .then(async (response) => {
        const session = response.ok ? await response.json() as { legacyClaimed?: boolean } : {};
        if (session.legacyClaimed) window.localStorage.removeItem(learnerIdKey);
        const profileResponse = await fetch("/api/profile");
        const data = profileResponse.ok ? await profileResponse.json() as { profile?: unknown; updatedAt?: number } : {};
        const remoteProfile = normalizeLanguageProfile(data.profile, data.updatedAt);
        let currentLocal = localProfile;
        try { currentLocal = normalizeLanguageProfile(JSON.parse(window.localStorage.getItem(languageProfileKey) || "null")) || localProfile; } catch { /* Retain the previously readable profile. */ }
        const nextProfile = chooseAuthoritativeProfile(currentLocal, remoteProfile);
        if (nextProfile) window.localStorage.setItem(languageProfileKey, JSON.stringify(nextProfile));
        setProfile(nextProfile);
        if (nextProfile) setResume(resumeDescription(nextProfile));
        if (nextProfile?.syncPending) void synchronizeProfile(nextProfile);
      })
      .catch(() => {
        try { setProfile(normalizeLanguageProfile(JSON.parse(window.localStorage.getItem(languageProfileKey) || "null")) || localProfile); } catch { setProfile(localProfile); }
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
      setProfileSaveError("Saved on this device. Cloud synchronization is unavailable.");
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
    setEntryIntent({ revision: pending.revision, entry: courseEntry(pending) });
    setEditingProfile(false);
    setProfileSaveError(null);
    void synchronizeProfile(pending);
  }

  if (launchState === "intro") return <FirstLaunchIntro resume={resume} onBegin={() => setLaunchState("app")} />;
  if (!loaded) return <main className="app-shell launch-loading" role="status">Opening your learning path…</main>;
  if (!profile) return <LanguageSetup onComplete={saveProfile} />;
  const displayProfile = launchProfileView(profile);
  const primary = activeCommunicationLanguages(displayProfile)[0];
  return <>
    <div inert={editingProfile ? true : undefined} aria-hidden={editingProfile || undefined}>
      <Lesson key={primary || "writing"} profile={displayProfile} targetLanguage={primary || "Spanish"} profileStatus={profileSaveError} entryIntent={entryIntent} onEditLanguages={() => setEditingProfile(true)} />
    </div>
    {editingProfile && <div className="language-editor-overlay" role="dialog" aria-modal="true" aria-label="Languages"><LanguageSetup initialProfile={profile} onComplete={saveProfile} onCancel={() => setEditingProfile(false)} /></div>}
  </>;
}

function resumeDescription(profile: LanguageProfile) {
  const primary = activeCommunicationLanguages(profile)[0];
  try {
    const suffix = !primary ? ".writing" : primary === "Vietnamese" ? ".vi" : "";
    const saved = JSON.parse(localStorage.getItem(spanishLessonSessionKey + suffix) || "null");
    const destinationLabels: Record<string, string> = {review:"Review", writing:"Writing System", path:"Language Path", xray:"Expression X-Ray"};
    const activity = destinationLabels[saved?.destination] || (primary ? primary + " course" : "Writing System");
    const lesson = curriculum.find(item => item.id === saved?.lessonId);
    const title = typeof saved?.lessonTitle === "string" ? saved.lessonTitle : lesson?.title;
    const stageLabels: Record<string,string> = {listening:"Listening", transcript:"Written form", vocabulary:"Vocabulary", recall:"Recall", sentence:"Sentence architecture", grammar:"Grammar", transform:"Reconstruction", mastery:"Written practice", reverse:"Meaning recall", spoken:"Speaking practice", complete:"Lesson completed"};
    const detail = saved?.destination === "lesson" || !saved?.destination
      ? [title, stageLabels[saved?.stage]].filter(Boolean).join(" · ") : undefined;
    return {label: "Resume " + activity, detail: detail || undefined};
  } catch { return {label:"Resume learning"}; }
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

function Lesson({ profile, targetLanguage, profileStatus, entryIntent, onEditLanguages }: { profile: LanguageProfile; profileStatus: string | null; targetLanguage: CommunicationLanguage; entryIntent: { revision: number; entry: CourseEntry } | null; onEditLanguages: () => void }) {
  const activeTargets = activeCommunicationLanguages(profile);
  const studyCommunication = activeTargets.length > 0;
  const secondaryLanguage = targetLanguage === "Spanish" ? "Vietnamese" : "Spanish";
  const courseSuffix = !studyCommunication ? ".writing" : targetLanguage === "Vietnamese" ? ".vi" : "";
  const lessonSessionKey = spanishLessonSessionKey + courseSuffix;
  const skippedLessonsKey = spanishSkippedLessonsKey + courseSuffix;
  const dailyCardsKey = spanishDailyCardsKey + courseSuffix;
  const placementEntryKey = spanishPlacementEntryKey + courseSuffix;
  const completedKey = !studyCommunication ? spanishCompletedKey + ".writing" : targetLanguage === "Vietnamese" ? vietnameseCompletedKey : spanishCompletedKey;
  const secondaryCompletedKey = targetLanguage === "Vietnamese" ? spanishCompletedKey : vietnameseCompletedKey;
  const [stage, setStage] = useState<Stage>("listening");
  const [wordIndex, setWordIndex] = useState(0);
  const [lessonIndex, setLessonIndex] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [secondaryCompletedIds, setSecondaryCompletedIds] = useState<string[]>([]);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<FeedbackState>("idle");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [assessmentNote, setAssessmentNote] = useState("");
  const [assistance, setAssistance] = useState(false);
  const assistanceRef = useRef(false);
  const [mastery, setMastery] = useState(false);
  const [lessonSkipped, setLessonSkipped] = useState(false);
  const [productionLanguage, setProductionLanguage] = useState<ProductionLanguage>(targetLanguage);
  const [spanishConfirmed, setSpanishConfirmed] = useState(false);
  const [primaryAcceptedText,setPrimaryAcceptedText] = useState("");
  const [primaryAcceptedSupported,setPrimaryAcceptedSupported] = useState(false);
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
  const [curriculumStatus, setCurriculumStatus] = useState<CurriculumResult | null>(null);
  const [curriculumRecovery, setCurriculumRecovery] = useState(false);
  const initialRouteResolvedRef = useRef(false);
  const restoredSessionRef = useRef(false);
  const appliedEntryRevision = useRef<number | null>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const lessonStageRef = useRef<HTMLElement>(null);
  const attemptStartedAtRef = useRef(0);
  const learningSessionIdRef = useRef("");
  const initialCardLanguagesRef = useRef(activeTargets);
  const initialScriptLanguageRef = useRef(speechLanguage(activeSelections(profile)[0]?.language || ""));
  const lesson = course[lessonIndex] || course[0];
  const view = communicationView(lesson, targetLanguage);
  const editorial = editorialFor(lesson);
  const alignmentNote = alignmentCaution(lesson.id,targetLanguage);
  const recallPartial = view.recall.partial;
  const recallPartialHint = feedback === "gentle" && recallPartial && normalizeAnswer(answer) === normalizeAnswer(recallPartial.answer) ? recallPartial.hint : null;
  useEffect(() => {
    if (!sessionHydrated || !studyCommunication) return;
    const now = Date.now();
    const dueObjectives = new Set(Object.values(learnerModel.evidence).filter((item) => new Date(item.nextReviewAt).getTime() <= now).map((item) => item.objectiveId.split("::card:")[0]));
    const due = course.filter((item) => dueObjectives.has(item.objectiveId || item.id)).map((item) => item.id);
    prepareNativeAudioWindow(course, lesson.id, due);
  }, [course, lesson.id, learnerModel, sessionHydrated, studyCommunication]);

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
    if (!sessionHydrated) return;
    const frame = requestAnimationFrame(() => {
      const container = lessonStageRef.current;
      if (!container || !document.activeElement || container.querySelector("textarea:focus, input:focus")) return;
      const heading = container.querySelector<HTMLElement>("h1, h2");
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    });
    return () => cancelAnimationFrame(frame);
  }, [sessionHydrated, stage, wordIndex, productionLanguage, reverseIndex, destination, scriptLanguage]);

  useEffect(() => {
    let localCompleted: string[] = [];
    try {
      const stored = JSON.parse(window.localStorage.getItem(completedKey) || "[]");
      localCompleted = Array.isArray(stored) ? stored.filter((item): item is string => typeof item === "string") : [];
    } catch {
      window.localStorage.removeItem(completedKey);
    }
    let localSkipped: string[] = [];
    try {
      const stored = JSON.parse(window.localStorage.getItem(skippedLessonsKey) || "[]");
      localSkipped = Array.isArray(stored) ? stored.filter((item): item is string => typeof item === "string") : [];
    } catch { window.localStorage.removeItem(skippedLessonsKey); }
    const savedModel = window.localStorage.getItem(learnerModelKey);
    Promise.all([
      loadCurriculum(curriculum),
      fetch("/api/progress")
        .then((response) => response.ok ? response.json() : Promise.reject())
        .catch(() => ({ completedLessonIds: [], reviewDueLessonIds: [] })),
    ]).then(([loaded, data]: [
      CurriculumResult,
      { completedLessonIds?: string[]; reviewDueLessonIds?: string[] },
    ]) => {
        const loadedCourse = loaded.lessons;
        setCurriculumStatus(loaded);
        // Never overwrite a saved advanced lesson with an elementary fallback.
        // A reconnect can restore the exact session and all existing progress.
        try {
          const savedSession = JSON.parse(window.localStorage.getItem(lessonSessionKey) || "null");
          const savedId = savedSession?.lessonId;
          if (!loaded.complete && typeof savedId === "string" && !loadedCourse.some(item => item.id === savedId)) {
            setCurriculumRecovery(true);
            return;
          }
        } catch { /* Invalid legacy data cannot prevent course recovery. */ }
        const remoteCompleted = studyCommunication && targetLanguage === "Spanish" ? (data.completedLessonIds || []) : [];
        let completed = [...new Set([...localCompleted, ...remoteCompleted])];
        let localModel = migrateCompletedLessons(completed, loadedCourse);
        if (savedModel) {
          try {
            localModel = normalizeLearnerModel(JSON.parse(savedModel));
          } catch {
            window.localStorage.removeItem(learnerModelKey);
          }
        }
        // Legacy stacked learners retain demonstrably practised Vietnamese
        // lessons without treating Spanish-only completion as Vietnamese mastery.
        if (studyCommunication && targetLanguage === "Vietnamese") {
          try {
            const legacySpanish = JSON.parse(window.localStorage.getItem(spanishCompletedKey) || "[]");
            const vietnamesePractised = loadedCourse.filter(item => legacySpanish.includes(item.id) &&
              Object.values(localModel.evidence).some(e => e.objectiveId === (item.objectiveId || item.id) && e.language === "Vietnamese" && e.edge?.toLanguage === "Vietnamese" && e.edge?.retrievalType === "production" && e.independentSuccesses + e.supportedSuccesses > 0)).map(item => item.id);
            completed = [...new Set([...completed, ...vietnamesePractised])];
          } catch { /* Independent stored progress remains authoritative. */ }
        }
        setCourse(loadedCourse);
        setLearnerModel(localModel);
        window.localStorage.setItem(learnerModelKey, JSON.stringify(localModel));
        setCompletedIds(completed);
        try { const previous = JSON.parse(window.localStorage.getItem(secondaryCompletedKey) || "[]"); setSecondaryCompletedIds(Array.isArray(previous) ? previous : []); } catch { /* The other path can recover independently. */ }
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
          const savedSession = JSON.parse(window.localStorage.getItem(lessonSessionKey) || "null") as { lessonId?: string; stage?: Stage; audioFirstVersion?: number; progressionVersion?: number; lessonSkipped?: boolean; wordIndex?: number; answer?: string; feedback?: FeedbackState; failedAttempts?: number; productionLanguage?: ProductionLanguage; spanishConfirmed?: boolean; primaryAcceptedText?: string; primaryAcceptedSupported?: boolean; reverseIndex?: number; destination?: AppDestination; scriptLanguage?: FoundationLanguage; sessionId?: string; assessmentAssisted?: boolean; assessmentNote?: string; accelerated?: boolean; vocabularyWord?: string; placementUnit?: {level: string; unit: number}; sessionMode?: "new" | "review" | "strengthen" } | null;
          const restoredIndex = savedSession?.lessonId ? loadedCourse.findIndex((item) => item.id === savedSession.lessonId) : -1;
          if (savedSession && savedSession.sessionMode !== "review" && restoredIndex >= 0 && savedSession.stage && savedSession.stage !== "complete" && !savedSession.lessonSkipped && stages.includes(savedSession.stage) && !completed.includes(savedSession.lessonId || "")) {
            learningSessionIdRef.current = savedSession.sessionId || newSessionId();
            assistanceRef.current = savedSession.assessmentAssisted === true || window.localStorage.getItem(`nuevo-flow.assessment.help.v1:${learningSessionIdRef.current}`) === "true" || savedSession.destination === "xray";
            setAssistance(assistanceRef.current); setAssessmentNote(savedSession.assessmentNote || "");
            const restoredLesson = loadedCourse[restoredIndex];
            const exactWordIndex = typeof savedSession.vocabularyWord === "string"
              ? restoredLesson.vocabulary.findIndex(item => item.word === savedSession.vocabularyWord) : -1;
            setLessonIndex(restoredIndex); setStage(savedSession.audioFirstVersion === 1 ? savedSession.stage : "listening");
            setWordIndex(exactWordIndex >= 0 ? exactWordIndex : restoredWordIndex(savedSession.wordIndex, restoredLesson));
            setAccelerated(savedSession.accelerated === true);
            setLessonSkipped(false);
            setAnswer(savedSession.answer || ""); setFeedback(savedSession.feedback || "idle"); setFailedAttempts(Math.max(0, savedSession.failedAttempts || 0));
            const resumedLanguage = savedSession.productionLanguage === secondaryLanguage && initialCardLanguagesRef.current.includes(secondaryLanguage) ? secondaryLanguage : targetLanguage;
            const spanishDone = hasSessionProduction(localModel, restoredLesson.objectiveId || restoredLesson.id, targetLanguage, learningSessionIdRef.current);
            const currentProductionDone = hasSessionProduction(localModel, restoredLesson.objectiveId || restoredLesson.id, resumedLanguage, learningSessionIdRef.current);
            const resumeBridge = savedSession.stage === "mastery" && resumedLanguage === targetLanguage && spanishDone
              && initialCardLanguagesRef.current.includes(secondaryLanguage);
            setSpanishConfirmed(Boolean(savedSession.spanishConfirmed || spanishDone || resumedLanguage === secondaryLanguage));
            setPrimaryAcceptedText(savedSession.primaryAcceptedText || ""); setPrimaryAcceptedSupported(savedSession.primaryAcceptedSupported === true);
            setProductionLanguage(resumeBridge ? secondaryLanguage : resumedLanguage);
            if (resumeBridge) { setAnswer(""); setFeedback("idle"); setFailedAttempts(0); }
            else if (savedSession.stage === "mastery" && currentProductionDone) {
              setFeedback("correct");
              setAnswer(savedSession.answer || (productionFor(restoredLesson, resumedLanguage).answer));
            }
            setReverseIndex(Math.max(0, savedSession.reverseIndex || 0));
            const restoredDestination = savedSession.destination && ["lesson", "review", "path", "writing", "xray"].includes(savedSession.destination) ? savedSession.destination : "lesson";
            setDestination(restoredDestination); setXrayOpen(restoredDestination === "xray");
            if (restoredDestination === "writing") setScriptLanguage(savedSession.scriptLanguage || initialScriptLanguageRef.current || null);
            const savedPlacement = savedSession.placementUnit;
            if (savedPlacement && loadedCourse.some(item => item.level === savedPlacement.level && item.unit === savedPlacement.unit)) setPlacementUnit(savedPlacement);
            setSessionMode(savedSession.sessionMode || "new");
            restored = true;
          }
        } catch { /* A malformed session cannot affect durable progress. */ }
        if (!restored) {
          const selection = selectNextLesson(loadedCourse, localModel, completed, new Date(), targetLanguage, localSkipped);
          learningSessionIdRef.current = newSessionId();
          if (selection.lesson) {
            setLessonIndex(loadedCourse.findIndex((item) => item.id === selection.lesson.id));
            if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reverse") {
              setStage("reverse");
              setReverseIndex(Math.max(0, createReverseRecallExercises(selection.lesson, true).filter(item => initialCardLanguagesRef.current.includes(item.from)).sort((a,b)=>Number(b.from===targetLanguage)-Number(a.from===targetLanguage)).findIndex((exercise) => exercise.from === selection.reviewEdge?.fromLanguage && exercise.to === selection.reviewEdge?.toLanguage)));
            }
            else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reconstruction") setStage("transform");
            else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "production") setStage("mastery");
            else if (selection.mode === "review" && selection.reviewEdge?.fromModality === "written" && selection.reviewEdge?.toModality === "meaning") setStage("recall");
          }
          else { setDestination("path"); setStage("complete"); }
          setSessionMode(selection.mode);
        }
        restoredSessionRef.current = restored;
        setSessionHydrated(true);
        window.localStorage.setItem(completedKey, JSON.stringify(completed));
      })
      .catch(() => setCurriculumRecovery(true));
  }, []);

  useEffect(() => {
    if (!sessionHydrated || !lesson) return;
    window.localStorage.setItem(lessonSessionKey, JSON.stringify({
      lessonId: lesson.id, lessonTitle: lesson.title, stage, audioFirstVersion: 1, progressionVersion: 1, lessonSkipped, assessmentAssisted: assistance, assessmentNote, wordIndex, vocabularyWord: lesson.vocabulary[wordIndex]?.word, accelerated, answer, feedback, failedAttempts,
      productionLanguage, spanishConfirmed, primaryAcceptedText, primaryAcceptedSupported, reverseIndex, destination, scriptLanguage, placementUnit, sessionId: learningSessionIdRef.current, sessionMode,
    }));
  }, [accelerated, answer, assistance, assessmentNote, destination, failedAttempts, feedback, lesson, lessonSkipped, placementUnit, primaryAcceptedText, primaryAcceptedSupported, productionLanguage, reverseIndex, scriptLanguage, sessionHydrated, sessionMode, spanishConfirmed, stage, wordIndex]);

  const selectedLearningLanguages = activeSelections(profile).map((item) => item.language)
    .filter((language) => language !== profile.native);

  const bridgeEnabled = studyCommunication && activeTargets.length === 2;
  const communicationLanguages = activeTargets;
  const stackSession = planStackSession(profile.selections.filter(item => communicationLanguages.some(language => language === item.language)), coordinateLanguageProgress(learnerModel, profile.selections));
  const stageIndex = Math.max(0, stages.indexOf(stage));
  const progress = ((stageIndex + (stage === "vocabulary" ? wordIndex / lesson.vocabulary.length : 0)) / (stages.length - 1)) * 100;
  const currentWord = view.vocabulary[wordIndex];
  const outsidePractice = outsidePracticeFor(lesson.level, lesson.unit);
  const reverseExercises = createReverseRecallExercises(lesson, true).filter(item => communicationLanguages.includes(item.from)).sort((a,b)=>Number(b.from===targetLanguage)-Number(a.from===targetLanguage));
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

  // A saved communication session remains intact while the learner uses an
  // independent writing path. Selecting a different stack changes the entry,
  // not the completed lessons or the current communication position.
  useEffect(() => {
    if (!sessionHydrated) return;
    const hasNewIntent = entryIntent && entryIntent.revision === profile.revision && appliedEntryRevision.current !== entryIntent.revision;
    const initial = !initialRouteResolvedRef.current;
    initialRouteResolvedRef.current = true;
    if (hasNewIntent) appliedEntryRevision.current = entryIntent.revision;
    const entry = hasNewIntent ? entryIntent.entry : courseEntry(profile);
    const shouldRoute = hasNewIntent || (initial && !restoredSessionRef.current) ||
      (!studyCommunication && (destination === "lesson" || destination === "review" || destination === "xray"));
    if (!shouldRoute) return;
    setXrayOpen(false);
    setPlacementUnit(null);
    if (entry.kind === "writing") { setScriptLanguage(entry.language); setDestination("writing"); }
    else if (entry.kind === "communication" && studyCommunication) {
      if (entry.start === "check") { window.localStorage.setItem(placementEntryKey, String(profile.revision)); setDestination("path"); setPlacementUnit({ level: lesson.level, unit: lesson.unit }); }
      else setDestination("lesson");
    } else setDestination("path");
  }, [sessionHydrated, entryIntent, profile, destination, studyCommunication, lesson.level, lesson.unit]);

  // Guard the rendered view immediately, including a restored legacy session
  // that cannot be taught in the currently chosen stack.
  const visibleDestination = !studyCommunication && ["lesson", "review", "xray"].includes(destination)
    ? (literacyLanguages.length ? "writing" : "path") : destination;

  function noteAssessmentHelp() {
    assistanceRef.current = true; setAssistance(true);
    try { window.localStorage.setItem(`nuevo-flow.assessment.help.v1:${learningSessionIdRef.current}`, "true"); } catch { /* In-memory evidence remains supported. */ }
  }

  function openDestination(next: AppDestination) {
    if (!studyCommunication && ["lesson", "review", "xray"].includes(next)) next = literacyLanguages.length ? "writing" : "path";
    if (studyCommunication && next === "lesson" && activeSelections(profile).find(item => item.language === targetLanguage)?.communicationStart === "check" &&
        window.localStorage.getItem(placementEntryKey) !== String(profile.revision)) {
      window.localStorage.setItem(placementEntryKey, String(profile.revision));
      if (menuRef.current) menuRef.current.open = false;
      setDestination("path"); setXrayOpen(false); setPlacementUnit({ level: lesson.level, unit: lesson.unit });
      return;
    }

    if (menuRef.current) menuRef.current.open = false;
    if (next === "xray" && ["listening","recall","transform","mastery","reverse"].includes(stage)) noteAssessmentHelp();
    setDestination(next);
    setXrayOpen(next === "xray");
    setPlacementUnit(null);
    if (next === "writing") setScriptLanguage((current) => current || literacyLanguages[0]?.id || null);
    else setScriptLanguage(null);
  }

  useEffect(() => {
    if (!sessionHydrated || !studyCommunication || bridgeEnabled) return;
    if (productionLanguage === secondaryLanguage) {
      setProductionLanguage(targetLanguage);
      if (stage === "mastery" && spanishConfirmed) { setStage("reverse"); setAnswer(""); setFeedback("idle"); setReverseIndex(0); }
    }
    if (stage === "reverse" && reverseIndex >= reverseExercises.length) setReverseIndex(0);
  }, [sessionHydrated, studyCommunication, bridgeEnabled, productionLanguage, stage, spanishConfirmed, reverseIndex, reverseExercises.length, secondaryLanguage, targetLanguage]);

  useEffect(() => {
    if (!sessionHydrated || !dailyPractice) return;
    const enabled = new Set([...activeCommunicationLanguages(profile), "English"]);
    if (!studyCommunication || dailyRoundCards.some(card => !enabled.has(card.language as LanguageName))) {
      setDailyPractice(null); setDailyRoundCards([]); window.localStorage.removeItem(dailyCardsKey);
    }
  }, [sessionHydrated, studyCommunication, profile, dailyPractice, dailyRoundCards]);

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
    if (!answer.trim() || feedback === "correct") return;
    const grade = assessResponse({answer, language:"English", mode:"meaning", model:view.recall.rescue.answer, accepted:view.recall.accepted, lessonId:lesson.id, knownPartial:view.recall.partial});
    setAssessmentNote(grade.message || "");
    if (grade.status === "unverified") { setFailedAttempts(value => value + 1); setFeedback("unverified"); return; }
    const passed = grade.status === "correct";
    setFeedback(passed ? "correct" : "gentle");
    if (!passed) setFailedAttempts(value => value + 1);
    recordAttempt("recall", passed, targetLanguage, lesson, {
      fromLanguage: targetLanguage, toLanguage: "English", fromModality: "written", toModality: "meaning", retrievalType: "recognition",
    }, passed ? undefined : "lexical", failedAttempts > 0);
  }

  function checkMastery() {
    if (!answer.trim() || feedback === "correct") return;
    const production = productionFor(lesson,productionLanguage);
    const grade = assessResponse({answer, language:productionLanguage, mode:"meaning", model:production.answer, accepted:production.accepted,lessonId:lesson.id});
    setAssessmentNote(grade.message || "");
    if (grade.status === "unverified") { setFailedAttempts(value => value + 1); setFeedback("unverified"); return; }
    const passed = grade.status === "correct";
    recordAttempt("mastery", passed, productionLanguage, lesson, {
      fromLanguage: "English", toLanguage: productionLanguage, fromModality: "meaning", toModality: "written", retrievalType: "production",
    }, passed ? undefined : "production", failedAttempts > 0);
    if (passed && productionLanguage === targetLanguage && bridgeEnabled && sessionMode !== "review") {
      setSpanishConfirmed(true); setPrimaryAcceptedText(answer); setPrimaryAcceptedSupported(assistanceRef.current || failedAttempts > 0);
      setProductionLanguage(secondaryLanguage);
      setAnswer("");
      setFeedback("idle");
      setFailedAttempts(0);
      return;
    }
    if (!passed) setFailedAttempts(value => value + 1);
    setFeedback(passed ? "correct" : "gentle");
    setMastery(passed);
  }

  function recordAttempt(
    kind: string,
    correct: boolean,
    language: string = targetLanguage,
    evidenceLesson = lesson,
    edge?: RetrievalEdge,
    errorType?: "lexical" | "structural" | "script" | "listening" | "production" | "unknown",
    supported = false,
    sessionId = learningSessionIdRef.current || (learningSessionIdRef.current = newSessionId()),
    measuredLatencyMs?: number,
    eventId?: string,
  ) {
    const learningLanguage = language;
    const isSupported = supported || Boolean(alignmentCaution(evidenceLesson.id,learningLanguage)) || kind === "supported-reconstruction" || kind === "transform-model" || (sessionId === learningSessionIdRef.current && assistanceRef.current);
    const latencyMs = measuredLatencyMs ?? Math.max(0, Date.now() - attemptStartedAtRef.current);
    attemptStartedAtRef.current = Date.now();
    const updateEvidence = (current: LearnerModel) => {
      const next = recordEvidence(
        current,
        evidenceLesson.objectiveId || evidenceLesson.id,
        learningLanguage,
        correct,
        isSupported,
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
        supported: isSupported,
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
    setAssessmentNote("");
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
    if (sessionMode === "review") { setStage("complete"); return; }
    const nextCompleted = completedIds.includes(lesson.id) ? completedIds : [...completedIds, lesson.id];
    setCompletedIds(nextCompleted);
    window.localStorage.setItem(completedKey, JSON.stringify(nextCompleted));
    const remainingSkipped = skippedIds.filter((id) => id !== lesson.id);
    setSkippedIds(remainingSkipped);
    window.localStorage.setItem(skippedLessonsKey, JSON.stringify(remainingSkipped));
    setLearnerModel((current) => {
      const next = completeSession(current);
      window.localStorage.setItem(learnerModelKey, JSON.stringify(next));
      return next;
    });
    if (bridgeEnabled) {
      try {
        const previous = JSON.parse(window.localStorage.getItem(secondaryCompletedKey) || "[]");
        const nextSecondary = [...new Set<string>([...previous, lesson.id])]; window.localStorage.setItem(secondaryCompletedKey, JSON.stringify(nextSecondary)); setSecondaryCompletedIds(nextSecondary);
      } catch { /* Primary-language progress remains safe. */ }
    }
    if (targetLanguage === "Spanish" || (bridgeEnabled && secondaryLanguage === "Spanish")) fetch("/api/progress", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ type: "complete", lessonId: lesson.id, skill: lesson.skill, accelerated }), keepalive: true }).catch(() => undefined);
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
    learningSessionIdRef.current = newSessionId();
    assistanceRef.current = false; setAssistance(false); setAssessmentNote("");
    setLessonIndex(nextIndex);
    setStage("listening");
    setWordIndex(0);
    setAnswer("");
    setFeedback("idle");
    setFailedAttempts(0);
    setMastery(false);
    setLessonSkipped(false);
    setProductionLanguage(targetLanguage);
    setSpanishConfirmed(false); setPrimaryAcceptedText(""); setPrimaryAcceptedSupported(false);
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
    const cards = planFlashcards(flashcardQueue(course, learnerModel, completedIds, communicationLanguages, new Date(), lesson.id), 2);
    // Advance the lesson first. A brief review cannot reset the communication position.
    if (cards.length) {
      setDailyRoundCards(cards);
      saveDailyPractice({ ids: cards.map(card => card.id), session: newSessionId(), position: 0, revealed: false });
    }

    const selection = selectNextLesson(course, learnerModel, completedIds, new Date(), targetLanguage, skippedIds);
    setSessionMode(selection.mode);
    if (selection.lesson) {
      resetLesson(course.findIndex((item) => item.id === selection.lesson.id), selection.mode);
      if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reverse") {
        setStage("reverse");
        setReverseIndex(Math.max(0, createReverseRecallExercises(selection.lesson, true).filter(item => communicationLanguages.includes(item.from)).sort((a,b)=>Number(b.from===targetLanguage)-Number(a.from===targetLanguage)).findIndex((exercise) => exercise.from === selection.reviewEdge?.fromLanguage && exercise.to === selection.reviewEdge?.toLanguage)));
      }
      else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "reconstruction") setStage("transform");
      else if (selection.mode === "review" && selection.reviewEdge?.retrievalType === "production") setStage("mastery");
      else if (selection.mode === "review" && selection.reviewEdge?.fromModality === "written" && selection.reviewEdge?.toModality === "meaning") setStage("recall");
    }
    else { setDestination("path"); setStage("complete"); }
  }

  function completeSupportedRecall() {
    recordAttempt("supported-reconstruction", true, targetLanguage, lesson, {
      fromLanguage: "English", toLanguage: targetLanguage, fromModality: "meaning", toModality: "written", retrievalType: "reconstruction",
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
    if (productionLanguage === targetLanguage && bridgeEnabled && sessionMode !== "review") {
      setSpanishConfirmed(true); setPrimaryAcceptedText(view.primary.answer); setPrimaryAcceptedSupported(true);
      setProductionLanguage(secondaryLanguage);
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
    const placementSessionId = newSessionId();
    const ids = unitLessons.map((item) => item.id);
    const nextCompleted = [...new Set([...completedIds, ...ids])];
    setCompletedIds(nextCompleted);
    setSkippedIds((current) => current.filter((id) => !ids.includes(id)));
    window.localStorage.setItem(completedKey, JSON.stringify(nextCompleted));
    let nextModel = learnerModel;
    for (const item of unitLessons) {
      nextModel = recordEvidence(nextModel, item.objectiveId || item.id, targetLanguage, true, false, new Date(), {
        fromLanguage: "English", toLanguage: targetLanguage, fromModality: "meaning", toModality: "written", retrievalType: "production",
      }, undefined, undefined, placementSessionId);
      if (targetLanguage === "Spanish") fetch("/api/progress", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ type: "complete", lessonId: item.id, skill: item.skill, accelerated: true }), keepalive: true }).catch(() => undefined);
    }
    setLearnerModel(nextModel);
    window.localStorage.setItem(learnerModelKey, JSON.stringify(nextModel));
  }

  if (curriculumRecovery) return <main className="app-shell"><header className="topline"><BrandLogo /></header><section className="lesson-stage"><div className="focus-content"><p className="eyebrow">Course recovery</p><h1>Your lesson is still saved.</h1><p role="status">The full course could not be loaded. Your saved position and progress have not been changed.</p><button className="primary-action" onClick={() => window.location.reload()}>Retry course</button></div></section></main>;
  if (!sessionHydrated) return <main className="app-shell" aria-busy="true"><header className="topline"><BrandLogo /></header><section className="lesson-stage"><p role="status">Restoring your lesson…</p></section></main>;

  return (
    <main className={`app-shell stage-${stage} destination-${visibleDestination}`}>
      <header className="topline">
        <button className="wordmark" onClick={() => openDestination("lesson")} aria-label={studyCommunication ? "Open current lesson" : "Open learning path"}><BrandLogo /></button>
        <div className="lesson-context">
          <span className="language-mark">{studyCommunication ? view.code.toUpperCase() : visibleScriptLanguage?.toUpperCase() || "NF"}</span>
          {studyCommunication ? <span>{lesson.level} · {lesson.unitTitle} · {String(lesson.lesson).padStart(2, "0")} · {sessionMode === "new" ? "New" : sessionMode === "review" ? "Review" : sessionMode === "complete" ? "Complete" : "Strengthen"}</span> : <span>Independent writing path</span>}
        </div>
        <nav className="header-actions" aria-label="Learning destinations">
          {(studyCommunication || literacyLanguages.length > 0) && <button className="quiet-action today-action" aria-current={visibleDestination === (studyCommunication ? "lesson" : "writing") ? "page" : undefined} onClick={() => openDestination(studyCommunication ? "lesson" : "writing")}>{studyCommunication ? "Daily Learning Path" : "Writing System"}</button>}
          {studyCommunication && <button className="quiet-action" aria-current={visibleDestination === "review" ? "page" : undefined} onClick={() => openDestination("review")}>Review</button>}
          <button className="quiet-action" aria-current={visibleDestination === "path" ? "page" : undefined} onClick={() => openDestination("path")}>Language Path</button>
        </nav>
        <details ref={menuRef} className="app-menu"><summary>☰ &nbsp; Menu</summary><div className="app-menu-panel">
            {literacyLanguages[0] && <button onClick={() => openDestination("writing")}>Writing System</button>}
            {studyCommunication && <button onClick={() => openDestination("xray")}>Expression X-Ray</button>}
            <fieldset><legend>Appearance</legend>{(["system", "light", "dark"] as const).map(choice => <label key={choice}><input type="radio" name="appearance" aria-label={choice[0].toUpperCase() + choice.slice(1)} checked={appearance === choice} onChange={() => chooseAppearance(choice)} /> {choice[0].toUpperCase() + choice.slice(1)}</label>)}</fieldset>
            <button onClick={onEditLanguages}>Language settings</button>
            <a href="/privacy">Privacy</a><a href="/support">Support</a>
            <p className="menu-storage-status">{profileStatus || (profile.syncPending ? "Language settings saved on this device." : "Your lesson position is saved on this device.")}</p>
        </div></details>
      </header>

      {visibleDestination === "lesson" && !dailyPractice && stage !== "complete" && (
        <div className="progress-track" role="progressbar" aria-label="Lesson progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
          <span style={{ width: `${Math.max(4, progress)}%` }} />
        </div>
      )}

      <section ref={lessonStageRef} className={`lesson-stage${curriculumStatus?.source !== "published" ? " curriculum-recovery-stage" : ""}`} aria-label="Learning activity">
        {curriculumStatus && curriculumStatus.source !== "published" && <aside className="curriculum-availability" aria-label="Course availability"><p role="status">{curriculumStatus.complete ? "Using your saved full course. The latest update is unavailable." : `Course update unavailable. Showing ${course.length} available lessons while the remaining lessons reconnect.`}</p><button className="text-action" onClick={() => window.location.reload()}>Retry course</button></aside>}
        {visibleDestination === "review" ? <ReviewSection key={selectedLearningLanguages.join(":")} course={course} model={learnerModel} languages={communicationLanguages}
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
          onContinue={() => { if (stage === "complete") continueLearning(); openDestination("lesson"); }} /> : visibleDestination === "writing" && visibleScriptLanguage ? <div className="focus-content"><ScriptCourseView key={visibleScriptLanguage} language={visibleScriptLanguage} languages={literacyLanguages} currentLesson={studyCommunication ? lesson : undefined} onLanguage={setScriptLanguage} onClose={() => openDestination(studyCommunication ? "lesson" : "path")} onEvidence={recordScriptEvidence} /></div> : visibleDestination === "path" || !studyCommunication ? (
          placementUnit && studyCommunication ? (() => {
            const unit = courseUnits.find((item) => item.level === placementUnit.level && item.unit === placementUnit.unit)!;
            return <UnitPlacement unit={unit} targetLanguage={targetLanguage} assisted={assistance} onClose={() => setPlacementUnit(null)} onFinish={(passed) => completeUnitPlacement(unit.lessons, passed)} onStudy={() => { const index = course.findIndex((item) => item.id === unit.lessons[0].id); resetLesson(index); openDestination("lesson"); }} />;
          })() : <LanguagePath course={course} primaryLanguage={targetLanguage} secondaryCompletedIds={secondaryCompletedIds} profile={profile} model={learnerModel} completedIds={completedIds} skippedIds={skippedIds} currentId={lesson.id} writingLanguages={literacyLanguages}
            onEdit={() => { closeDailyPractice(); onEditLanguages(); }} onWriting={language => { if (!literacyLanguages.some(item => item.id === language)) return; setScriptLanguage(language); setDestination("writing"); }}
            onLesson={item => { if (!studyCommunication) return; resetLesson(course.findIndex(candidate => candidate.id === item.id)); openDestination("lesson"); }}
            onPlacement={(level, unit) => { if (studyCommunication) setPlacementUnit({ level, unit }); }} />
        ) : dailyPractice && dailyRoundCards.length > 0 ? <FlashcardRound key={dailyPractice.session} cards={dailyRoundCards} daily={dailyPractice} onDailyChange={saveDailyPractice} onRating={recordCardRating} onFinish={closeDailyPractice} /> : <LivePractice key={lesson.id} onPreview={() => { if (["listening","recall","transform","mastery","reverse"].includes(stage)) noteAssessmentHelp(); }} languages={communicationLanguages} focus={`${lesson.title} · ${lesson.skill}`} prepareContext={() => practiceHandoff(practiceCapsule(lesson, profile, learnerModel, course, stage))}>
        {stage === "listening" && <AudioFirstListening key={`${lesson.id}:${learningSessionIdRef.current}`} lesson={lesson} session={learningSessionIdRef.current} assisted={assistance} targetLanguage={targetLanguage} course={course} onAttempt={(correct, supported, eventId) => recordAttempt("sound-to-meaning", correct, targetLanguage, lesson, {
          fromLanguage: targetLanguage, toLanguage: "English", fromModality: "audio", toModality: "meaning", retrievalType: "recognition",
        }, correct ? undefined : "listening", supported, learningSessionIdRef.current, undefined, eventId)} onContinue={() => sessionMode === "review" ? finishLesson() : setStage("transcript")} onTextContinue={() => { noteAssessmentHelp(); setStage("transcript"); }} />}

        {stage === "transcript" && <div className="focus-content audio-first-content">
          <p className="eyebrow">Written form</p>
          <h1 lang={view.code}>{view.sentence}</h1>
          <ListenButton text={view.sentence} language={view.code} />
          <div className="language-stack compact-stack">
            <StackLine role="Meaning anchor" language="English" value={lesson.sentence.anchor} />
            {bridgeEnabled && <StackLine role="Supporting comparison" language={secondaryLanguage} value={view.secondarySentence} />}
          </div>
          {alignmentNote && <p className="instruction" role="note">{alignmentNote}</p>}
          <p className="instruction">Now connect the sounds to their written form. Next, examine the words and structure.</p>
          <button className="primary-action" onClick={() => setStage("vocabulary")}>Explore the words <span aria-hidden="true">→</span></button>
        </div>}

        {stage === "vocabulary" && lesson.id==="es-u1-l2-names" && wordIndex<2 && <div className="focus-content vocab-content" key={wordIndex}><p className="eyebrow">Names and introductions · {wordIndex+1} of {lesson.vocabulary.length}</p><h1 lang={view.code}>{targetLanguage==="Spanish"?(wordIndex===0?"Me llamo":"llamo"):(wordIndex===0?"Mình tên là":"tên là")}</h1><p className="instruction">{targetLanguage==="Spanish"?wordIndex===0?"Keep me and llamo together when introducing your name.": "Llamo identifies the first-person speaker; llamarse is the complete pronominal name construction.":wordIndex===0?"Mình tên là introduces the speaker’s name.": "Tên là combines the word for name with the naming link là; the speaker selects a suitable address term."}</p><ListenButton text={view.sentence} language={view.code} labelText={targetLanguage+" complete introduction"} reviewedOnly/><div className="language-stack compact-stack"><div className="stack-line"><span>English meaning</span><p lang="en">My name is</p><ListenButton text={lesson.sentence.anchor} language="en" labelText="English complete introduction" reviewedOnly compact hideSpeed /></div>{bridgeEnabled && <div className="stack-line"><span>{secondaryLanguage}</span><p lang={view.secondaryCode}>{secondaryLanguage==="Spanish"?"Me llamo":"Mình tên là"}</p><ListenButton text={view.secondarySentence} language={view.secondaryCode} labelText={secondaryLanguage+" complete introduction"} reviewedOnly compact hideSpeed /></div>}</div><button className="primary-action" onClick={advanceVocabulary}>Continue →</button></div>}
        {stage === "vocabulary" && !(lesson.id==="es-u1-l2-names" && wordIndex<2) && (
          <div className="focus-content vocab-content" key={currentWord.word}>
            <p className="eyebrow">{lesson.title} · {wordIndex + 1} of {lesson.vocabulary.length}</p>
            <h1 lang={view.code}>{currentWord.word}</h1>
            <ListenButton text={currentWord.word} language={view.code} contextText={view.sentence} vocabulary />
            <div className="language-stack compact-stack">
              <StackLine role="Meaning anchor" language="English" value={currentWord.english} contextText={lesson.sentence.anchor} vocabulary />
              {bridgeEnabled && <StackLine role="Supporting comparison" language={secondaryLanguage} value={currentWord.vietnamese} contextText={view.secondarySentence} vocabulary alternatives={targetLanguage === "Spanish" && lesson.id === "es-u1-l1-identity-origin" && currentWord.word === "soy" ? ["mình là", "tôi là"] : undefined} />}
            </div>
            <button className="selected-stack-ribbon" onClick={onEditLanguages}><span>Your selected stack</span>{communicationLanguages.join(" · ")}</button>
            <p className="stack-session-note">{stackSession.explanation}</p>
            {(targetLanguage === "Spanish" && (bridgeEnabled || !/Vietnamese|three languages|both languages/i.test(currentWord.note))) && <p className="contemplative-note">{currentWord.note}</p>}
            <button className="primary-action" onClick={advanceVocabulary}>
              {wordIndex === lesson.vocabulary.length - 1 ? "Practice the foundation" : "Continue"}
              <span aria-hidden="true">→</span>
            </button>
            {wordIndex === 0 && <button className="text-action calibration-action" onClick={checkLevel}>Already familiar? Check my level</button>}
          </div>
        )}

        {stage === "recall" && alignmentNote && targetLanguage === "Vietnamese" && <div className="focus-content exercise-content"><p className="eyebrow">Guided meaning comparison</p><h1 className="exercise-title" lang="vi">{view.sentence}</h1><p className="instruction">{alignmentNote}</p><button className="primary-action" onClick={()=>resetAnswer("sentence")}>See the stack →</button></div>}
        {stage === "recall" && !(alignmentNote && targetLanguage === "Vietnamese") && (
          <div className="focus-content exercise-content">
            <p className="eyebrow">Active recall</p>
            <h1 className="exercise-title">{view.recall.prompt}</h1>
            <p className="instruction">{view.recall.instruction}</p><p className="assessment-kind">Meaning · equivalent wording accepted when reviewed</p>
            {failedAttempts < 3 ? (
              <>
                <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkRecall} placeholder="Type your answer" label="Your answer" lang="en" />
                {recallPartialHint && <div className="feedback gentle recall-partial" role="status">{recallPartialHint}</div>}
                {(feedback === "idle" || recallPartialHint) && <button className="primary-action" disabled={!answer.trim()} onClick={checkRecall}>{recallPartial && failedAttempts > 0 ? "Check again" : "Check"}</button>}
              </>
            ) : (
              <RecoveryBuilder
                answer={view.recall.rescue.answer}
                language="English"
                onComplete={completeSupportedRecall}
                onSkip={() => skipLesson("English")}
              />
            )}
            {feedback === "unverified" && failedAttempts < 3 && <UnverifiedAnswer note={assessmentNote} onRetry={()=>resetAnswer()} onModel={()=>{noteAssessmentHelp();setFailedAttempts(3);setFeedback("idle");}} />}
            {feedback === "correct" && <Feedback kind="correct" title={answer} detail="The answer is now connected to the structure beneath it." action={sessionMode === "review" ? "Finish review" : "See the stack"} onClick={() => sessionMode === "review" ? finishLesson() : resetAnswer("sentence")} />}
            {feedback === "gentle" && !recallPartialHint && failedAttempts < 3 && <Feedback kind="gentle" title="Make the meaning explicit." detail={`${assessmentNote || view.recall.hint} · ${failedAttempts} of 3 attempts`} action="Try again" onClick={() => resetAnswer()} />}
          </div>
        )}

        {stage === "sentence" && (
          <InteractiveSentence model={sentenceAnatomyForLesson(lesson)} lesson={lesson} allowedLanguages={[targetLanguage,"English",...communicationLanguages.filter(item=>item!==targetLanguage)]} primaryLanguage={targetLanguage} showBridge={bridgeEnabled} onContinue={() => resetAnswer("grammar")} />
        )}

        {stage === "grammar" && (
          <div className="focus-content grammar-content">
            <p className="eyebrow">{deepGrammar ? "Grammar studio" : "The stack beneath the sentence"}</p>
            <h1 className="grammar-line"><span>{targetLanguage === "Spanish" ? lesson.grammar.focus : view.grammar.pattern}</span></h1>
            {!deepGrammar ? (
              <>
                <div className={`grammar-grid language-grammar-grid ${bridgeEnabled ? "" : "two-layers"}`}>
                  <article><span className="grammar-language">{targetLanguage} · target</span><strong lang={view.code}>{view.sentence}</strong><p>{view.grammar.explanation}</p></article>
                  <article><span className="grammar-language">English · meaning anchor</span><strong lang="en">{editorial ? lesson.sentence.anchor : lesson.grammar.anchor.pattern}</strong>{!editorial && <p>{lesson.grammar.anchor.explanation}</p>}</article>
                  {bridgeEnabled && <article><span className="grammar-language">{secondaryLanguage} · comparison</span><strong lang={view.secondaryCode}>{view.comparison.pattern}</strong><p>{view.comparison.explanation}</p></article>}
                </div>
                {!editorial && (bridgeEnabled || (targetLanguage === "Spanish" && !/Vietnamese|three languages/i.test(lesson.grammar.insight))) && !/^The same meaning|^Each language/i.test(lesson.grammar.insight) && <p className="insight">{lesson.grammar.insight}</p>}
                {(editorial || targetLanguage === "Spanish") && <button className="text-action grammar-depth-action" onClick={() => setDeepGrammar(true)}>{editorial ? "Apply the pattern in a new situation" : "Go deeper into the grammar"}</button>}
                <button className="primary-action" onClick={() => setStage("transform")}>Build the {targetLanguage} <span aria-hidden="true">→</span></button>
              </>
            ) : (
              <>
                {(!editorial || (lesson.unit<=2 && targetLanguage==="Spanish")) && <><div className="deep-grammar-grid">
                  {lesson.grammar.deep.filter(item => bridgeEnabled || !/Vietnamese|three languages/i.test([item.title,item.principle,item.explanation].join(" "))).map((item, index) => <article key={item.title}><span>{String(index + 1).padStart(2, "0")} · {item.title}</span><strong>{item.principle}</strong><p>{item.explanation}</p></article>)}
                </div>
                {(bridgeEnabled || !/Vietnamese|three languages/i.test(lesson.grammar.summary)) && <p className="deep-grammar-summary">{lesson.grammar.summary}</p>}</>}
                {editorial && <EditorialTransfer key={lesson.id+targetLanguage} language={targetLanguage} exercise={editorial[targetLanguage].transfer} />}
                <button className="text-action grammar-depth-action" onClick={() => setDeepGrammar(false)}>Return to the lesson view</button>
                <button className="primary-action" onClick={() => { setDeepGrammar(false); setStage("transform"); }}>Build the {targetLanguage} <span aria-hidden="true">→</span></button>
              </>
            )}
          </div>
        )}

        {stage === "transform" && <TransformExercise lesson={{...lesson, transform:view.transform}} formPattern={view.grammar.pattern} showBridge={bridgeEnabled} onAttempt={(correct, supported, language) => recordAttempt(supported ? "transform-model" : "transform", correct, language, lesson, {
          fromLanguage: "English", toLanguage: language, fromModality: "meaning", toModality: "written", retrievalType: "reconstruction",
        }, correct ? undefined : "structural", supported)} onComplete={() => sessionMode === "review" ? finishLesson() : resetAnswer("mastery")} onSkip={() => skipLesson(lesson.transform.language)} />}

        {stage === "mastery" && (
          <div className="focus-content exercise-content">
            <p className="eyebrow">{accelerated ? "Fluency check" : "Foundation check"} · {productionLanguage}</p>
            <h1 className="exercise-title">{productionFor(lesson,productionLanguage).prompt}</h1>
            <p className="instruction">{productionFor(lesson,productionLanguage).instruction}</p><p className="assessment-kind">{alignmentCaution(lesson.id,productionLanguage) ? "Guided comparison · original recordings differ in meaning" : "Meaning · reviewed equivalent expressions accepted"}</p>{alignmentCaution(lesson.id,productionLanguage) && <p className="instruction">{alignmentCaution(lesson.id,productionLanguage)}</p>}
            {bridgeEnabled && <p className="production-path"><span className={productionLanguage === targetLanguage ? "active" : "complete"}>English meaning</span><i>→</i><span className={productionLanguage === targetLanguage ? "active" : "complete"}>{targetLanguage}</span><i>→</i><span className={productionLanguage === secondaryLanguage ? "active" : ""}>{secondaryLanguage}</span></p>}
            {spanishConfirmed && productionLanguage === secondaryLanguage && <p className="production-confirmation">{targetLanguage} {primaryAcceptedSupported ? "practised with support" : "response accepted"} · {primaryAcceptedText || view.primary.answer}</p>}
            {failedAttempts < 3 ? (
              <>
                <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkMastery} placeholder={productionLanguage === "Spanish" ? "Escribe en español" : "Viết bằng tiếng Việt"} label={`${productionLanguage} answer`} lang={productionLanguage === "Spanish" ? "es" : "vi"} />
                {feedback === "idle" && <button className="primary-action" disabled={!answer.trim()} onClick={checkMastery}>Check understanding</button>}
              </>
            ) : (
              <RecoveryBuilder
                answer={productionFor(lesson,productionLanguage).answer}
                language={productionLanguage}
                onComplete={completeSupportedMastery}
                onSkip={() => skipLesson(productionLanguage)}
              />
            )}
            {feedback === "gentle" && failedAttempts < 3 && accelerated && productionLanguage === targetLanguage && <Feedback kind="gentle" title="This foundation is worth making explicit." detail={lesson.mastery.hint} action="Learn the foundation" onClick={learnFoundation} />}
            {feedback === "gentle" && failedAttempts < 3 && !(accelerated && productionLanguage === targetLanguage) && <Feedback kind="gentle" title={assessmentNote || productionFor(lesson,productionLanguage).hint} detail={`${failedAttempts} of 3 attempts · Try once more from memory.`} action="Try again" onClick={() => resetAnswer()} />}
            {feedback === "unverified" && failedAttempts < 3 && <UnverifiedAnswer note={assessmentNote} onRetry={()=>resetAnswer()} onModel={()=>{noteAssessmentHelp();setFailedAttempts(3);setFeedback("idle");}} />}
            {feedback === "correct" && (productionLanguage === secondaryLanguage || !bridgeEnabled || sessionMode === "review") && <Feedback kind="correct" title={answer} detail={`Accepted. Model: ${productionFor(lesson,productionLanguage).answer}`} action={sessionMode === "review" ? "Finish review" : "Reverse the direction"} onClick={() => sessionMode === "review" ? finishLesson() : resetAnswer("reverse")} />}
          </div>
        )}

        {stage === "reverse" && <ReverseRecall
          key={reverseExercises[reverseIndex]?.id}
          lessonId={lesson.id}
          exercise={reverseExercises[reverseIndex]}
          position={reverseIndex + 1}
          total={reverseExercises.length}
          onAttempt={(correct, language, supported) => recordAttempt("reverse-recall", correct, language, lesson, {
            fromLanguage: reverseExercises[reverseIndex].from,
            toLanguage: reverseExercises[reverseIndex].to,
            fromModality: "written", toModality: "meaning", retrievalType: "reverse",
          }, correct ? undefined : "structural", supported)}
          onComplete={() => sessionMode === "review" ? finishLesson() : reverseIndex < reverseExercises.length - 1 ? setReverseIndex((value) => value + 1) : setStage("spoken")}
          onSkip={() => {
            // A skipped reverse prompt supplies no competence or failure evidence.
            markLessonDeferred();
            if (reverseIndex < reverseExercises.length - 1) setReverseIndex((value) => value + 1);
            else setStage("spoken");
          }}
        />}

        {stage === "spoken" && <SpokenSelfComparison lesson={lesson} targetLanguage={targetLanguage} onAttempt={() => recordAttempt("spoken-self-comparison", true, targetLanguage, lesson, {
          fromLanguage: "English", toLanguage: targetLanguage, fromModality: "meaning", toModality: "sound", retrievalType: "production",
        }, undefined, true)} onContinue={() => lessonSkipped ? setStage("complete") : finishLesson()} />}

        {stage === "complete" && (
          <div className="focus-content completion-content">
            <div className="completion-mark" aria-hidden="true">{lessonSkipped ? "·" : "✓"}</div>
            <p className="eyebrow">Lesson {lesson.lesson} {lessonSkipped ? "paused" : "mapped"}</p>
            <h1>{lessonSkipped ? "Return to this lesson later." : accelerated ? "This is already familiar." : lesson.title}</h1>
            <p className="completion-copy">{lessonSkipped ? "The skipped work remains open. No completion or mastery was recorded." : accelerated ? "Nuevo Flow recorded this foundation as familiar and will keep raising the level." : bridgeEnabled && targetLanguage === "Spanish" ? lesson.completion : `You practised this expression in ${targetLanguage}, connecting sound, meaning and written form.`}</p>
            {!lessonSkipped && <div className="learning-signal">
              <span>{accelerated ? "Advance quickly" : "Review later to stabilize"}</span>
              <strong>{targetLanguage} · {targetLanguage === "Spanish" ? lesson.skill : view.grammar.pattern}</strong>
              <p>{view.vocabulary.map((item) => item.word).join(" · ")}</p>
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

      {studyCommunication && xrayOpen && <UniversalXRay key={lesson.id} lesson={lesson} showBridge={bridgeEnabled} allowedLanguages={[targetLanguage,"English",...communicationLanguages.filter(item=>item!==targetLanguage)]} model={sentenceAnatomyForLesson(lesson)} initialLanguage={productionLanguage} onClose={closeXRay} />}

      <footer className="lesson-footer">
        <span>{!studyCommunication ? "Independent writing · progress saved separately" : stage === "complete" ? `${course.filter(item => completedIds.includes(item.id)).length} of ${course.length} available lessons practised` : `${targetLanguage} course · English meaning anchor · ${communicationLanguages.length} selected language${communicationLanguages.length === 1 ? "" : "s"}`}</span>
        <span>{mastery ? "Written attempt recorded" : "Sound, meaning and writing · No streaks"}</span>
      </footer>
    </main>
  );
}

function UnitPlacement({ unit, targetLanguage, assisted, onClose, onFinish, onStudy }: {
  targetLanguage: CommunicationLanguage; assisted: boolean;
  unit: { level: string; unit: number; title: string; lessons: LessonDefinition[] };
  onClose: () => void;
  onFinish: (passed: boolean) => void;
  onStudy: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [score, setScore] = useState(0);
  const [result, setResult] = useState<"idle" | "correct" | "gentle" | "unverified" | "passed" | "review">("idle");
  const current = unit.lessons[index];
  const required = unit.lessons.length;
  const alignmentPending=unit.lessons.some(item=>Boolean(alignmentCaution(item.id,targetLanguage)));

  function check() {
    const model = productionFor(current,targetLanguage);
    const grade = assessResponse({answer,language:targetLanguage,mode:"meaning",model:model.answer,accepted:model.accepted,lessonId:current.id});
    setResult(grade.status === "correct" ? "correct" : grade.status==="unverified"?"unverified":"gentle");
  }

  function advance() {
    const earned = result === "correct" && !alignmentCaution(current.id,targetLanguage) && !assisted ? 1 : 0;
    const nextScore = score + earned;
    if (index === unit.lessons.length - 1) {
      const passed = nextScore >= required && !assisted && !alignmentPending;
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
    <p className="instruction">{alignmentPending ? "This unit contains a recorded expression whose translation needs a final alignment review. You can study the unit without certifying it." : assisted ? "This check included a model preview." : `You recalled ${score} of ${unit.lessons.length} independently.`} {result === "passed" ? "The unit is marked complete and your next available material has moved forward." : `Passing requires ${required}. No lesson was marked complete.`}</p>
    {result === "passed" ? <button className="primary-action" onClick={onClose}>Return to the path <span aria-hidden="true">→</span></button> : <button className="primary-action" onClick={onStudy}>Begin this unit <span aria-hidden="true">→</span></button>}
    <button className="text-action" onClick={onClose}>Return to the course map</button>
  </div>;

  return <div className="focus-content placement-content">
    <button className="back-action" onClick={onClose} aria-label="Leave unit check">←</button>
    <p className="eyebrow">Test out · {unit.level} Unit {unit.unit} · {index + 1} of {unit.lessons.length}</p>
    <h1>{unit.title}</h1>
    <p className="instruction">{productionFor(current,targetLanguage).prompt}</p><p>{productionFor(current,targetLanguage).instruction}</p>
    <AnswerField value={answer} onChange={(value) => { setAnswer(value); setResult("idle"); }} onEnter={check} placeholder={`Write in ${targetLanguage}`} label="Unit check answer" lang={targetLanguage === "Spanish" ? "es" : "vi"} />
    {result === "idle" && <button className="primary-action" disabled={!answer.trim()} onClick={check}>Check answer</button>}
    {result === "correct" && <Feedback kind="correct" title={alignmentCaution(current.id,targetLanguage)||assisted ? "Model matched · supported check." : "Independent recall confirmed."} detail={productionFor(current,targetLanguage).answer} action={index === unit.lessons.length - 1 ? "Finish check" : "Next question"} onClick={advance} />}
    {result === "unverified" && <Feedback kind="gentle" title="Alternative not yet verified." detail="No independent success or linguistic error is recorded. Compare the model in the lesson." action={index === unit.lessons.length - 1 ? "Finish check" : "Continue check"} onClick={advance} />}
    {result === "gentle" && <Feedback kind="gentle" title="This pathway needs review." detail={`Model: ${productionFor(current,targetLanguage).answer}`} action={index === unit.lessons.length - 1 ? "Finish check" : "Continue check"} onClick={advance} />}
    <p className="placement-standard">{assisted ? "A preview was used. This round cannot skip the unit. " : ""}{alignmentPending ? "This unit includes a translation requiring alignment review. Study is available; test-out is not certified. " : ""}Pass with {required} of {unit.lessons.length} independent responses. The check never reveals a model before you answer.</p>
  </div>;
}

function LanguageSetup({ initialProfile, onComplete, onCancel }: { initialProfile?: LanguageProfile; onComplete: (profile: LanguageProfile) => void; onCancel?: () => void }) {
  const launchProfile = initialProfile ? launchProfileView(initialProfile) : undefined;
  const [step, setStep] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [native, setNative] = useState<LanguageName>(launchProfile?.native ?? "English");
  const [second, setSecond] = useState<LanguageName | null>(launchProfile ? launchProfile.second : null);
  const [secondConfidence, setSecondConfidence] = useState<Confidence>(launchProfile?.secondConfidence ?? "developing");
  const [additional, setAdditional] = useState<LanguageName[]>(launchProfile?.additional ?? []);
  const [startingChoices, setStartingChoices] = useState<Record<string, { communicationStart: "foundations" | "check"; writingStart: "foundations" | "check" }>>(() => Object.fromEntries(
    (launchProfile?.selections || []).map((item) => [item.language, { communicationStart: item.communicationStart, writingStart: item.writingStart }]),
  ));

  const [englishOptIn, setEnglishOptIn] = useState(launchProfile?.englishCourseOptIn === true);
  const selectedLearningLanguages = Array.from(new Set([...(second ? [second] : []), ...additional])).filter(language => language !== native && language !== "English");
  const previewProfile = normalizeLanguageProfile({native, second: selectedLearningLanguages[0] || null, additional: selectedLearningLanguages.slice(1), englishCourseOptIn: englishOptIn, communicationPrimary: selectedLearningLanguages[0],
    selections: selectedLearningLanguages.map((language,priority) => ({language,priority,status:"active",communicationStart:startingChoices[language]?.communicationStart || "foundations",writingStart:startingChoices[language]?.writingStart || "foundations"}))})!;
  const previewEntry = courseEntry(previewProfile);
  const entryLabel = initialProfile && previewEntry.kind === "communication" && previewEntry.start === "foundations" ? `Resume ${previewEntry.language} learning` : courseEntryLabel(previewEntry);
  const availableTargets = activeCommunicationLanguages(previewProfile);
  const totalSteps = 4;

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      headingRef.current?.closest(".setup-stage")?.scrollTo({ top: 0, left: 0, behavior: "instant" });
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
      additional: active.slice(1).map((item) => item.language), selections: [...active, ...paused, ...archived], englishCourseOptIn: englishOptIn, communicationPrimary: selected[0],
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
      <div className="progress-track" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={totalSteps} aria-valuenow={step+1}><span style={{ width: `${((step + 1) / totalSteps) * 100}%` }} /></div>

      <section className="lesson-stage setup-stage">
        {step === 0 && (
          <SetupFrame headingRef={headingRef} eyebrow="Your native language" title="What language shaped your first thoughts?" description="Choose your native language. English is the meaning anchor for both communication courses. Learn Spanish or Vietnamese on its own, or stack both. Writing System remains separate.">
            <LanguagePicker selected={[native]} excluded={[]} onSelect={(language) => { setNative(language); if (second === language) setSecond(null); setAdditional(current => current.filter(item => item !== language)); setEnglishOptIn(false); }} />
            <button className="primary-action" onClick={() => { if (second === native) setSecond(null); goToStep(1); }}>Continue <span aria-hidden="true">→</span></button>
          </SetupFrame>
        )}

        {step === 1 && (
          <SetupFrame headingRef={headingRef} onBack={() => goToStep(0)} eyebrow="Your first learning priority" title="Which language would you like to learn?" description="Choose where you want to begin. Study Spanish or Vietnamese through English, or stack the two without losing progress.">
            <LanguagePicker selected={second ? [second] : []} excluded={[native,"English"]} onSelect={(language) => setSecond(language)} />
            {second && <ConfidencePicker value={secondConfidence} onChange={setSecondConfidence} />}
            <button className="primary-action" disabled={!second} onClick={() => goToStep(2)}>Continue <span aria-hidden="true">→</span></button>
            <button className="text-action" onClick={() => { setSecond(null); goToStep(2); }}>Choose several languages together</button>
          </SetupFrame>
        )}

        {step === 2 && (
          <SetupFrame headingRef={headingRef} onBack={() => goToStep(1)} eyebrow="Your complete learning stack" title="Which other languages would you like to learn?" description="Add languages to your stack. Choose whether to study one language alone or compare both. Your first choice leads the learning path.">
            <LanguagePicker
              selected={additional}
              excluded={[native,"English", ...(second ? [second] : [])]}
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
            {native !== "English" && selectedLearningLanguages.length > 0 && <label className="course-opt-in"><input type="checkbox" checked={englishOptIn} onChange={event => setEnglishOptIn(event.target.checked)} /> Study using English explanations</label>}
            <div className="profile-stack">
              <ProfileLanguage index="01" role="Native language" language={native} />
              {selectedLearningLanguages.map((language, index) => <div className="profile-language-editor" key={language}>
                <ProfileLanguage index={String(index + 2).padStart(2, "0")} role={index === 0 ? "First learning priority" : "Selected learning language"} language={language} detail={index === 0 ? confidenceLabels[secondConfidence] : undefined} />
                <div className="profile-language-actions" aria-label={`${language} settings`}>
                  <button disabled={index === 0} onClick={() => moveLanguage(index, -1)} aria-label={`Move ${language} earlier`}>↑</button>
                  <button disabled={index === selectedLearningLanguages.length - 1} onClick={() => moveLanguage(index, 1)} aria-label={`Move ${language} later`}>↓</button>
                  <button onClick={() => setLearningOrder(selectedLearningLanguages.filter((item) => item !== language) as LanguageName[])}>Pause</button>
                </div>
                {availableTargets.includes(language as CommunicationLanguage) && <div className="language-starting-points" role="group" aria-label={`${language} communication starting point`}>
                  <span>{language} · communication in English</span>
                  <button aria-pressed={(startingChoices[language]?.communicationStart || "foundations") === "foundations"} className={(startingChoices[language]?.communicationStart || "foundations") === "foundations" ? "selected" : ""} onClick={() => setStartingChoices((current) => ({ ...current, [language]: { communicationStart: "foundations", writingStart: current[language]?.writingStart || "foundations" } }))}>Begin foundations</button>
                  <button aria-pressed={startingChoices[language]?.communicationStart === "check"} className={startingChoices[language]?.communicationStart === "check" ? "selected" : ""} onClick={() => setStartingChoices((current) => ({ ...current, [language]: { communicationStart: "check", writingStart: current[language]?.writingStart || "foundations" } }))}>Check my knowledge</button>
                </div>}
                <p className="writing-entry-note">Independent writing path · Demonstrate what you know within each unit.</p>
              </div>)}
            </div>
            <p className="setup-description ready-description">{availableTargets.length ? `${availableTargets.join(" and ")} communication uses English explanations${availableTargets.length === 2 ? ", with both languages connected in the stack" : ""}. ` : "Confirm English explanations for a communication course, or open an independent writing path. "}Your previous progress stays saved.</p>
            <div className="course-entry-summary"><span className="eyebrow">Next</span><strong>{entryLabel}</strong></div>
            <button className="primary-action" onClick={completeSetup}>{initialProfile ? `Save & ${entryLabel.toLowerCase()}` : entryLabel} <span aria-hidden="true">→</span></button>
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
      <span>How comfortable are you using this language?</span>
      <div className="confidence-options" role="radiogroup" aria-label="Language confidence">
        {(Object.keys(confidenceLabels) as Confidence[]).map((confidence) => <button key={confidence} className={value === confidence ? "selected" : ""} role="radio" aria-checked={value === confidence} onClick={() => onChange(confidence)}>{confidenceLabels[confidence]}</button>)}
      </div>
    </div>
  );
}

function LanguagePicker({ selected, excluded, multiple = false, onSelect }: { selected: LanguageName[]; excluded: LanguageName[]; multiple?: boolean; onSelect: (language: LanguageName) => void }) {
  const choices = commonLanguages.filter((language) => !excluded.includes(language));

  return (
    <div className="language-picker">
      <div className="language-options" role={multiple ? "group" : "radiogroup"} aria-label="Languages">
        {choices.map((language) => <button key={language} className={selected.includes(language) ? "selected" : ""} onClick={() => onSelect(language)} role={multiple ? undefined : "radio"} aria-pressed={multiple ? selected.includes(language) : undefined} aria-checked={multiple ? undefined : selected.includes(language)}><span>{language}</span>{selected.includes(language) && <em>{multiple ? "Added" : "Selected"}</em>}</button>)}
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
        <ListenButton key={selectedForm} text={selectedForm} language={audioLanguage} vocabulary approvedOnly compact hideSpeed labelText={selectedForm} />
      </div>
    </div>
  );
  return <div className="stack-line"><span>{role}<small>{language}</small></span><div><strong lang={audioLanguage || undefined}>{value}</strong>{audioLanguage && <ListenButton text={value} language={audioLanguage} contextText={contextText} vocabulary={vocabulary} compact hideSpeed />}</div></div>;
}

function Feedback({ kind, title, detail, action, onClick }: { kind: "correct" | "gentle"; title: string; detail?: string; action: string; onClick: () => void }) {
  return <div className={`feedback ${kind}`} role="status"><div><strong>{title}</strong>{detail && <p>{detail}</p>}</div><button onClick={onClick}>{action} <span aria-hidden="true">→</span></button></div>;
}

function RecoveryBuilder({ answer, language, onComplete, onSkip }: { answer: string; language: string; onComplete: () => void; onSkip: () => void }) {
  const [typedAnswer, setTypedAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const isCorrect = normalizeAnswer(typedAnswer) === normalizeAnswer(answer);

  return (
    <div className="recovery-builder">
      <p className="recovery-intro"><strong>Here is the model.</strong><span>Type it to reinforce the pattern, or skip this lesson for now.</span></p>
      <div className="target-model"><span>Target model</span><strong>{answer}</strong>{speechLanguage(language) && <ListenButton text={answer} language={speechLanguage(language)!} />}</div>
      <AnswerField value={typedAnswer} onChange={(value) => { setTypedAnswer(value); setChecked(false); }} onEnter={() => setChecked(true)} placeholder="Type the model" label="Supported answer" lang={speechLanguage(language) || undefined} />
      {!checked && <button className="primary-action" onClick={() => setChecked(true)}>Check model</button>}
      {checked && isCorrect && <Feedback kind="correct" title="You rebuilt the meaning." detail="This will return in review so it can become available without support." action="Continue" onClick={onComplete} />}
      {checked && !isCorrect && <Feedback kind="gentle" title="Keep the model in view." detail="Type the model exactly, then continue." action="Try again" onClick={() => { setTypedAnswer(""); setChecked(false); }} />}
      <button className="text-action" onClick={onSkip}>Skip this lesson for now</button>
    </div>
  );
}

function TransformExercise({ lesson, formPattern, showBridge, onAttempt, onComplete, onSkip }: { lesson: LessonDefinition; formPattern: string; showBridge: boolean; onAttempt: (correct: boolean, supported: boolean, language: string) => void; onComplete: () => void; onSkip: () => void }) {
  const [answer, setAnswer] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [feedback, setFeedback] = useState<"idle" | "correct" | "gentle">("idle");
  const [note,setNote] = useState("");
  const modelVisible = failedAttempts >= 3;
  const targetLanguage = lesson.transform.language;
  const placeholder = targetLanguage === "Spanish" ? "Escribe en español" : targetLanguage === "Vietnamese" ? "Viết bằng tiếng Việt" : `Write in ${targetLanguage}`;

  function checkAnswer() {
    if (!answer.trim() || feedback === "correct") return;
    const grade = assessResponse({answer,language:targetLanguage,mode:"form",model:lesson.transform.answer,accepted:lesson.transform.accepted,lessonId:lesson.id});
    setNote(grade.message || "");const passed = grade.status === "correct";
    onAttempt(passed, failedAttempts > 0 || modelVisible, targetLanguage);
    if (!passed) setFailedAttempts((value) => value + 1);
    setFeedback(passed ? "correct" : "gentle");
  }

  return (
    <div className="focus-content transform-content">
      <p className="eyebrow">Form practice</p>
      <h1 className="exercise-title">{lesson.transform.prompt}</h1>
      <p className="instruction">{formInstruction(lesson.id,targetLanguage,formPattern)}</p>
      {showBridge && <p className="bridge-reminder">{lesson.transform.bridgeReminder}</p>}
      <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkAnswer} placeholder={placeholder} label={`${targetLanguage} target answer`} lang={targetLanguage === "Spanish" ? "es" : "vi"} />
      {feedback === "idle" && <button className="primary-action" disabled={!answer.trim()} onClick={checkAnswer}>Check structure</button>}
      {modelVisible && <div className="target-model" role="status"><span>Target model</span><strong>{lesson.transform.answer}</strong>{speechLanguage(targetLanguage) && <ListenButton text={lesson.transform.answer} language={speechLanguage(targetLanguage)!} />}<p>Type this sentence to secure the pattern, or skip this lesson for now.</p></div>}
      {feedback === "gentle" && !modelVisible && <Feedback kind="gentle" title={note || lesson.transform.hint} detail={`${failedAttempts} of 3 attempts. Try again from the structure.`} action="Try again" onClick={() => { setAnswer(""); setFeedback("idle"); }} />}
      {feedback === "gentle" && modelVisible && <Feedback kind="gentle" title="Here is the model." detail="Read it, type it, and let the sentence settle into the stack." action="Try again" onClick={() => { setAnswer(""); setFeedback("idle"); }} />}
      {feedback === "correct" && <Feedback kind="correct" title={answer} detail="The taught construction is correct." action="Final check" onClick={onComplete} />}
      {modelVisible && <button className="text-action" onClick={onSkip}>Skip this lesson for now</button>}
    </div>
  );
}

function AudioFirstListening({ lesson, session, assisted, targetLanguage, course, onAttempt, onContinue, onTextContinue }: { lesson: LessonDefinition; session: string; assisted: boolean; targetLanguage: CommunicationLanguage; course: LessonDefinition[]; onAttempt: (correct: boolean, supported: boolean, eventId: string) => void; onContinue: () => void; onTextContinue: () => void }) {
  const key = `nuevo-flow.audio-assessment.v1:${session}:${targetLanguage}:${lesson.id}`;
  const [state,setState] = useState({playbacks:0, played:false, reviewedAudio:false, choice:null as string|null});
  const [ready,setReady] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const checkedRef = useRef(false);
  const alignment = alignmentCaution(lesson.id,targetLanguage);
  const orderedChoices = listeningMeaningChoices(lesson,course,`${session}:${targetLanguage}:${lesson.id}`);
  useEffect(()=>{try{
    const saved=JSON.parse(localStorage.getItem(key)||"null");
    if(saved && Number.isInteger(saved.playbacks) && saved.playbacks>=0 && (saved.choice===null || orderedChoices.includes(saved.choice))){
      setState({playbacks:saved.playbacks,played:saved.played===true,reviewedAudio:saved.reviewedAudio===true,choice:saved.choice});checkedRef.current=saved.choice!==null;
    }
  }catch{/* New session. */}setReady(true);},[key]); // stable order for the same session
  function save(next:typeof state){setState(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{/* In-memory attempt remains usable. */}}
  function choose(meaning:string){
    if(!ready||checkedRef.current||!state.played)return;checkedRef.current=true;
    save({...state,choice:meaning});onAttempt(meaning===lesson.sentence.anchor,assisted||!state.reviewedAudio||state.playbacks>1,`${session}:listening:${lesson.id}:${targetLanguage}`);
  }
  return <div className="focus-content audio-first-content">
    <p className="eyebrow">Listen · understand</p>
    <h1 className={state.played?"listening-task-title":undefined}>What does the speaker mean?</h1>
    <p className="instruction">Play the {targetLanguage} first. Its written form appears after your meaning choice.</p>
    <ListenButton text={communicationView(lesson,targetLanguage).sentence} language={speechLanguage(targetLanguage)!} reviewedOnly onComplete={reviewed=>{save({...state,reviewedAudio:Boolean(reviewed),played:true,playbacks:state.playbacks+1});setAudioError(false);}} onError={()=>setAudioError(true)} />
    {assisted && <p className="audio-quality-note">Model previewed · this check is supported.</p>}
    {alignment && <p className="audio-quality-note">Guided comparison · this recording has a translation nuance to explore.</p>}
    {state.played && <p className="audio-quality-note">{state.reviewedAudio ? "Reviewed lesson audio" : "Instructional audio · pronunciation not reviewed"}</p>}
    {audioError && <div role="alert"><p>Audio could not play. Retry Listen, or continue through text.</p><p className="instruction">Continuing through text does not count as a listening attempt.</p></div>}
    {ready && state.played && state.choice===null && !alignment && <fieldset className="listening-choices"><legend>Choose the meaning you heard</legend>{orderedChoices.map(meaning=><button type="button" key={meaning} className="quiet-action" onClick={()=>choose(meaning)}>{meaning}</button>)}</fieldset>}
    {ready && state.choice===null && <button className={alignment && state.played?"primary-action":"text-action"} onClick={onTextContinue}>{alignment ? "Compare the recorded expressions" : audioError ? "Continue with text" : "Read with help"}</button>}
    {state.choice!==null && <div role="status"><p>{state.choice===lesson.sentence.anchor ? "Meaning connected." : `The meaning is: ${lesson.sentence.anchor}`}</p><p className="instruction">{assisted ? "Supported recognition. " : ""}This attempt stays separate from reading and writing.</p><button className="primary-action" onClick={onContinue}>Reveal the written form <span aria-hidden="true">→</span></button></div>}
  </div>;
}

function SpokenSelfComparison({ lesson, targetLanguage, onAttempt, onContinue }: { lesson: LessonDefinition; targetLanguage: CommunicationLanguage; onAttempt: () => void; onContinue: () => void }) {
  const [said, setSaid] = useState(false);
  return <div className="focus-content audio-first-content">
    <p className="eyebrow">Produce · spoken self-check</p>
    <h1>Say the phrase aloud.</h1>
    <p className="instruction">Imagine saying this to someone in the situation you just studied. Speak naturally, then replay the model and compare what you heard.</p>
    <p className="spoken-model" lang={speechLanguage(targetLanguage)!}>{communicationView(lesson,targetLanguage).sentence}</p>
    <ListenButton text={communicationView(lesson,targetLanguage).sentence} language={speechLanguage(targetLanguage)!} />
    {!said ? <button className="primary-action" onClick={() => { setSaid(true); onAttempt(); }}>I said it aloud</button> : <div role="status"><p>Compare your rhythm, sounds and word order with the model. Repeat once if useful.</p><p className="instruction">This is a self-reported spoken attempt. Nuevo Flow has not graded your pronunciation.</p><button className="primary-action" onClick={onContinue}>Finish lesson <span aria-hidden="true">→</span></button></div>}
    {!said && <button className="text-action" onClick={onContinue}>Continue without speaking</button>}
  </div>;
}

function ReverseRecall({ lessonId, exercise, position, total, onAttempt, onComplete, onSkip }: { lessonId: string; exercise: LessonTranslationExercise; position: number; total: number; onAttempt: (correct: boolean, language: string, supported: boolean) => void; onComplete: () => void; onSkip: () => void }) {
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<FeedbackState>("idle");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [note,setNote] = useState("");
  const caution = alignmentCaution(lessonId,exercise.from);

  function checkAnswer() {
    if (!answer.trim() || feedback === "correct") return;
    const grade=assessResponse({answer,language:exercise.to,mode:"meaning",model:exercise.answer,accepted:exercise.accepted,lessonId});setNote(grade.message||"");
    if(grade.status==="unverified"){setFailedAttempts(value=>value+1);setFeedback("unverified");return;}
    const passed=grade.status==="correct";
    onAttempt(passed, exercise.evidenceLanguage, failedAttempts>0);
    if (!passed) setFailedAttempts((value) => value + 1);
    setFeedback(passed ? "correct" : "gentle");
  }

  return <div className="focus-content exercise-content reverse-recall">
    <p className="eyebrow">Reverse recall · {position} of {total}</p>
    <p className="translation-direction">{exercise.from} <span aria-hidden="true">→</span> {exercise.to}</p>
    <h1 className="exercise-title" lang={exercise.from === "Spanish" ? "es" : "vi"}>{exercise.prompt}</h1>
    <p className="instruction">{exercise.instruction}</p>
    {speechLanguage(exercise.from) && <div className="reverse-audio"><ListenButton text={exercise.prompt} language={speechLanguage(exercise.from)!} /></div>}
    {caution ? <><p className="instruction">{caution}</p><p className="assessment-kind">Guided comparison · no translation score</p><button className="primary-action" onClick={onComplete}>{position < total ? "Continue reverse recall" : "Next · Speak"}</button></> : failedAttempts < 3 ? <>
      <AnswerField value={answer} onChange={(value) => { setAnswer(value); setFeedback("idle"); }} onEnter={checkAnswer} placeholder="Write the English meaning" label="English answer" lang="en" />
      {feedback === "idle" && <button className="primary-action" disabled={!answer.trim()} onClick={checkAnswer}>Check meaning</button>}
    </> : <RecoveryBuilder answer={exercise.answer} language={exercise.to} onComplete={()=>{onAttempt(true,exercise.evidenceLanguage,true);onComplete();}} onSkip={onSkip} />}
    {feedback === "unverified" && failedAttempts < 3 && <UnverifiedAnswer note={note} onRetry={()=>{setAnswer("");setFeedback("idle");}} onModel={()=>{setFailedAttempts(3);setFeedback("idle");}} />}
    {feedback === "gentle" && failedAttempts < 3 && <Feedback kind="gentle" title={note || "Return to the complete meaning."} detail={`${failedAttempts} of 3 attempts · Read the ${exercise.from} as a whole.`} action="Try again" onClick={() => { setAnswer(""); setFeedback("idle"); }} />}
    {feedback === "correct" && <Feedback kind="correct" title={answer} detail={`You recovered the meaning directly from ${exercise.from}.`} action={position < total ? "Continue reverse recall" : "Next · Speak"} onClick={onComplete} />}
  </div>;
}

function EditorialTransfer({language,exercise}:{language:CommunicationLanguage;exercise:{prompt:string;answer:string}}){
  const [answer,setAnswer]=useState("");
  const [result,setResult]=useState<"idle"|"correct"|"unverified"|"model">("idle");
  const check=()=>{if(!answer.trim())return;const result=assessResponse({answer,language,mode:"meaning",model:exercise.answer,accepted:[exercise.answer]});setResult(result.status==="correct"?"correct":"unverified");};
  return <div className="editorial-transfer"><p className="eyebrow">Apply · {language}</p><h2>{exercise.prompt}</h2>
    <p className="instruction">Try a new situation in writing. This practice does not change your mastery score.</p>
    <AnswerField value={answer} onChange={value=>{setAnswer(value);setResult("idle");}} onEnter={check} placeholder={language==="Spanish"?"Escribe en español":"Viết bằng tiếng Việt"} label="Transfer response" lang={language === "Spanish" ? "es" : "vi"} />
    <button className="primary-action" disabled={!answer.trim()} onClick={check}>Check against the model</button>
    {result==="correct" && <p role="status">Matches the reviewed model.</p>}
    {result==="unverified" && <p role="status">Your wording may also be valid. Compare it with the reviewed model.</p>}
    {result==="model" ? <p className="editorial-transfer-model" lang={language==="Spanish"?"es":"vi"}>{exercise.answer}</p> : <button className="text-action" onClick={()=>setResult("model")}>Compare model</button>}
  </div>;
}

function UnverifiedAnswer({note,onRetry,onModel}:{note:string;onRetry:()=>void;onModel:()=>void}) {
 return <div role="status" className="feedback gentle unverified-answer"><div><strong>Alternative not yet verified</strong><p>{note || "Your wording may be valid. No mistake or independent success has been recorded."}</p></div><button type="button" onClick={onRetry}>Try reviewed wording</button><button type="button" onClick={onModel}>Compare model</button></div>;
}
