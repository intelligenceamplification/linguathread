"use client";
import { newSessionId } from "./session-id";

import { useEffect, useRef, useState } from "react";
import { sentenceAnatomyForLesson, type LessonDefinition } from "./curriculum";
import { UniversalXRay } from "./universal-xray";
import { languageSentence } from "./lesson-tools";
import { alignmentCaution } from "./lesson-editorial.ts";
import { listeningMeaningChoices } from "./assessment-integrity";
import { normalizeReviewAnswer, reviewWordBank, reviewDirection } from "./review-language";
import { checkedReviewTask, edgeEvidenceKey, reviewEnglishMeaning, reviewQueue, reviewTasks, type LearnerModel, type ReviewItem, type ReviewTask } from "./learning-engine";
import ListenButton from "./listen-button";
import ReviewPhraseBuilder from "./review-phrase-builder";
import { speechLanguage } from "./speech";
import { instructionalAudioText } from "./instructional-audio-models";
import FlashcardRound, { type CardRating, type DailyCards } from "./flashcard-round";
import { flashcardCatalog, flashcardQueue, listeningReviewQueue, planMixedFlashcards, type Flashcard } from "./reinforcement";
import { approvedAudioFor, requiresNativeApprovedAudio } from "./audio-pack";
import { emptyReviewRotation, noteReviewExposure, orderByReviewExposure, planPlayableReview, planReviewItems, readReviewRotation, reviewScheduleKey, type ReviewRotation } from "./review-rotation";

const rotationKey = "nuevo-flow.review.rotation.v1";
function loadReviewRotation() {
  try { return readReviewRotation(JSON.parse(localStorage.getItem(rotationKey) || "null")); }
  catch { return emptyReviewRotation(); }
}

const itemKey = (item: ReviewItem) => item.evidence.edge ? edgeEvidenceKey(item.lesson.id, item.evidence.edge) : item.lesson.id;

type ReviewResult = { task: ReviewTask; outcome: "independent" | "reconstructed" | "supported" | "revealed" };

function taskTitle(task: ReviewTask) {
  if (task.id.startsWith("stack-")) return `Connect the meaning in ${task.edge.toLanguage}`;
  if (task.edge.fromModality === "audio") return task.edge.toModality === "meaning" && task.edge.retrievalType === "recognition" ? "Listen and choose meaning" : "Listen and build";
  if (task.edge.retrievalType === "reconstruction") return "Rebuild the structure";
  return task.edge.toModality === "meaning" ? "Build the meaning" : `Build a sentence in ${task.edge.toLanguage}`;
}

function ReviewPlan({ tasks }: { tasks: ReviewTask[] }) {
  return <ol className="review-plan">{tasks.map(task => <li key={task.id}>{taskTitle(task)}</li>)}</ol>;
}

type Attempt = (item: ReviewItem, task: ReviewTask, correct: boolean, supported: boolean, session: string, latency: number, eventId: string) => void;

export default function ReviewSection({ course, model, languages, completedIds, onAttempt, onRevealed, onCardRating, onContinue }: {
  course: LessonDefinition[]; model: LearnerModel; languages: string[]; completedIds: string[];
  onAttempt: Attempt; onRevealed: (item: ReviewItem, task: ReviewTask, eventId: string) => void; onCardRating: CardRating; onContinue: () => void;
}) {
  const [mode, setMode] = useState<"Strengthen" | "Flashcards" | "Listening">("Strengthen");
  const [current, setCurrent] = useState<ReviewItem | null>(null);
  const [cards, setCards] = useState<Flashcard[] | null>(null);
  const [savedCards, setSavedCards] = useState<DailyCards | undefined>();
  const [session, setSession] = useState("");
  const [rotation, setRotation] = useState(emptyReviewRotation);
  const [savedReview, setSavedReview] = useState(false);
  useEffect(() => {
    const restore = () => setRotation(loadReviewRotation());
    queueMicrotask(restore);
    const sync = (event: StorageEvent) => { if (event.key === rotationKey) restore(); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function markReviewed(lesson: LessonDefinition, item?: ReviewItem) {
    const next = noteReviewExposure(loadReviewRotation(), lesson, item);
    try { localStorage.setItem(rotationKey, JSON.stringify(next)); } catch { /* The round still works. */ }
    setRotation(next);
  }
  const [paused, setPaused] = useState<{ item: ReviewItem; session: string } | null>(null);
  const languageKey = languages.join(":");
  const activeDraftKey = `nuevo-flow.review.active.v1:${languageKey}`;
  const cardsDraftKey = `nuevo-flow.review.cards.v1:${languageKey}`;
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const cardDraft = JSON.parse(localStorage.getItem(cardsDraftKey) || localStorage.getItem("nuevo-flow.review.cards.v1") || "null") as DailyCards | null;
        if (cardDraft && Array.isArray(cardDraft.ids) && typeof cardDraft.session === "string") {
          const catalog = flashcardCatalog(course, model, completedIds, languageKey.split(":"));
          const restoredCards = cardDraft.ids.map(id => catalog.find(card => card.id === id)).filter((card): card is Flashcard => Boolean(card));
          if (restoredCards.length === cardDraft.ids.length) { localStorage.setItem(cardsDraftKey,JSON.stringify(cardDraft)); localStorage.removeItem("nuevo-flow.review.cards.v1"); setSavedCards(cardDraft); setCards(restoredCards); return; }
        }
        const saved = JSON.parse(localStorage.getItem(activeDraftKey) || localStorage.getItem("nuevo-flow.review.active.v1") || "null");
        const lesson = course.find(entry => entry.id === saved?.lessonId);
        if (lesson && saved?.evidence?.edge && languageKey.split(":").includes(saved.evidence.language) && ["English",...languageKey.split(":")].includes(saved.evidence.edge.fromLanguage) && ["English",...languageKey.split(":")].includes(saved.evidence.edge.toLanguage) && typeof saved.session === "string") {
          localStorage.setItem(activeDraftKey,JSON.stringify(saved)); localStorage.removeItem("nuevo-flow.review.active.v1");
          const draft = { item: { lesson, evidence: saved.evidence, reason: saved.reason } as ReviewItem, session: saved.session };
          if (saved.paused) setPaused(draft); else { setSession(draft.session); setCurrent(draft.item); }
        }
      } catch { /* Ignore an unreadable draft. */ }
    });
    return () => { cancelled = true; };
  }, [course, languageKey, activeDraftKey, cardsDraftKey, model, completedIds]);
  const queue = planReviewItems(reviewQueue(course, model, languages, new Date(), true), rotation, 12, true);
  const dueCards = flashcardQueue(course, model, completedIds, languages);
  if (cards) return <FlashcardRound cards={cards} savedRound={savedCards} onRoundChange={value => { localStorage.setItem(cardsDraftKey, JSON.stringify(value)); }} onRating={(...args) => { onCardRating(...args); markReviewed(args[0].lesson); }} onFinish={() => { localStorage.removeItem(cardsDraftKey); setSavedCards(undefined); setCards(null); }} />;
  if (current) return <ReviewRound key={session} course={course} item={current} languages={languages} session={session} onAttempt={onAttempt} onRevealed={onRevealed}
    onClose={() => { localStorage.setItem(activeDraftKey, JSON.stringify({ lessonId: current.lesson.id, evidence: current.evidence, reason: current.reason, session, paused: true })); setPaused({ item: current, session }); setCurrent(null); }} onFinish={() => { localStorage.removeItem(activeDraftKey); localStorage.removeItem(`nuevo-flow.review.round.v1:${session}`); setPaused(null); for (const task of reviewTasks(current, languages)) localStorage.removeItem(`nuevo-flow.review.assistance.v1:${encodeURIComponent(itemKey(current))}:${task.id}`); markReviewed(current.lesson, current); setSavedReview(true); setCurrent(null); }} />;
  const start = (item: ReviewItem, existingSession?: string) => { const id = existingSession || newSessionId(); localStorage.setItem(activeDraftKey, JSON.stringify({ lessonId: item.lesson.id, evidence: item.evidence, reason: item.reason, session: id, paused: false })); setPaused(null); setSession(id); setCurrent(item); };
  return <div className="focus-content review-content review-landing">
    <p className="eyebrow">Review</p><h1>Make it stay.</h1>
    <p className="review-introduction">Return to what needs another listen or try.</p>
    <nav className="review-modes" aria-label="Review experiences">{(["Strengthen", "Flashcards", "Listening"] as const).map(label => <button key={label} className="text-action" aria-current={mode === label ? "page" : undefined} onClick={() => setMode(label)}>{label}</button>)}</nav>
    {paused && <section className="review-recommendation"><p className="eyebrow">Review in progress</p><h2>{paused.item.lesson.title}</h2><button className="primary-action" onClick={() => start(paused.item, paused.session)}>Resume review →</button></section>}
    {savedReview && <p role="status" className="review-note">Review saved. Your place in the daily path is unchanged.</p>}
    {mode === "Strengthen" && (queue.length ? <section className="review-recommendation" aria-label="Recommended review">
      <p className="eyebrow">Ready to revisit</p><p className="review-note">{queue[0].evidence.language} · {queue[0].lesson.level} · Unit {queue[0].lesson.unit}</p>
      <h2>{queue[0].lesson.title}</h2><p className="review-note">{queue[0].reason === "Needs strengthening" ? "A skill that needs another independent check." : "A skill ready for recall."}</p>
      <p>{taskTitle(reviewTasks(queue[0], languages)[0])}</p><button className="primary-action" onClick={() => start(queue[0])}>Start review →</button>
      {queue.length > 1 && <details><summary>More to strengthen</summary>{queue.slice(1).map(item => <ReviewTopic key={itemKey(item)} item={item} languages={languages} onStart={() => start(item)} />)}</details>}
    </section> : <div className="review-empty"><h2>Nothing to strengthen right now.</h2><p>When a response needs another try, it will appear here after a short pause.</p></div>)}
    {mode === "Flashcards" && <section className="review-recommendation" aria-label="Flashcards"><p className="eyebrow">Ready to revisit</p><h2>Recall, reveal, reconnect.</h2><p className="review-note">Bring familiar words and expressions to mind.</p>{dueCards.length ? <><p>{dueCards.length} cards ready · up to 6 per set</p><button className="primary-action" onClick={() => { const planned = planMixedFlashcards(orderByReviewExposure(dueCards, rotation), 6); const saved = { ids: planned.map(card => card.id), session: newSessionId(), position: 0, revealed: false }; localStorage.setItem(cardsDraftKey, JSON.stringify(saved)); setSavedCards(saved); setCards(planned); }}>Start review →</button></> : <div className="review-empty"><h2>No cards due.</h2><p>Encountered material becomes available after a short pause.</p></div>}</section>}
    {mode === "Listening" && <ListeningTopics course={course} model={model} languages={languages} completedIds={completedIds} rotation={rotation} onStart={start} />}
    <section className="review-alternatives"><h2>Other ways to review</h2>{(["Strengthen", "Flashcards", "Listening"] as const).filter(label => label !== mode).map(label => <button key={label} onClick={() => setMode(label)}><span><strong>{label}</strong><small>{label === "Flashcards" ? "Bring familiar words to mind" : label === "Listening" ? "Hear a phrase. Build what you hear." : "Give a difficult skill another try"}</small></span><span aria-hidden="true">›</span></button>)}</section>
    <button className="text-action review-return" onClick={onContinue}>Continue Daily Learning Path →</button>
  </div>;
}

function ReviewTopic({ item, languages, onStart }: { item: ReviewItem; languages: string[]; onStart: () => void }) {
  const tasks = reviewTasks(item, languages);
  return <article className="review-item"><span className="eyebrow">{item.lesson.level} · Unit {item.lesson.unit} · {item.evidence.language}</span><strong>{item.lesson.title}</strong><span>Focus: {item.lesson.skill}</span><ReviewPlan tasks={tasks} /><button className="text-action review-start" onClick={onStart}>Start {tasks.length}-step review →</button></article>;
}

function ListeningTopics({ course, model, languages, completedIds, rotation, onStart }: {
  course: LessonDefinition[]; model: LearnerModel; languages: string[]; completedIds: string[]; rotation: ReviewRotation; onStart: (item: ReviewItem) => void;
}) {
  const [available, setAvailable] = useState<ReviewItem[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const candidates = listeningReviewQueue(course, model, completedIds, languages);
    queueMicrotask(() => { if (!cancelled) setAvailable(null); });
    planPlayableReview(candidates, rotation, async item => {
      const task = reviewTasks(item, languages)[0];
      const language = speechLanguage(task.edge.fromLanguage);
      if (cancelled || !language) return false;
      const phrase = requiresNativeApprovedAudio(language) ? instructionalAudioText(task.prompt, language) : task.prompt;
      const clip = await approvedAudioFor(phrase, language, undefined, false, true);
      return Boolean(clip?.reviewedAt);
    }).then(items => { if (!cancelled) setAvailable(items); }, () => { if (!cancelled) setAvailable([]); });
    return () => { cancelled = true; };
  }, [course, model, completedIds, languages, rotation]);
  return <section aria-label="Listening"><h2 className="review-heading">Listen, then build.</h2><p className="review-note">Hear the phrase before seeing its words, then build what you heard. Each language has its own listening record.</p>
    {available === null ? <p role="status">Checking reviewed listening models…</p> : available.length ? <div className="review-groups">{available.map(item => <ReviewTopic key={reviewScheduleKey(item)} item={item} languages={languages} onStart={() => onStart(item)} />)}</div> : <div className="review-empty"><h2>No listening review ready.</h2><p>Only due material with an available, reviewed recording appears here. Newly practised listening gets time to settle before returning.</p></div>}
  </section>;
}

function ReviewRound({ course, item, languages, session, onAttempt, onRevealed, onClose, onFinish }: {
  course: LessonDefinition[]; item: ReviewItem; languages: string[]; session: string; onAttempt: Attempt; onRevealed: (item: ReviewItem, task: ReviewTask, eventId: string) => void; onClose: () => void; onFinish: () => void;
}) {
  const tasks = reviewTasks(item, languages);
  const [position, setPosition] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<ReviewResult[]>([]);
  const [complete, setComplete] = useState(false);
  const [roundReady, setRoundReady] = useState(false);
  const roundKey = `nuevo-flow.review.round.v1:${session}`;
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const saved = JSON.parse(localStorage.getItem(roundKey) || "null");
        if (saved) { if (Number.isInteger(saved.position) && saved.position >= 0 && saved.position < tasks.length) setPosition(saved.position); setRevealed(Boolean(saved.revealed)); if (Array.isArray(saved.results)) setResults(saved.results); setComplete(Boolean(saved.complete)); }
      } catch { /* Ignore an unreadable draft. */ }
      setRoundReady(true);
    });
    return () => { cancelled = true; };
  }, [roundKey, tasks.length]);
  useEffect(() => { if (roundReady) try { localStorage.setItem(roundKey, JSON.stringify({ position, revealed, results, complete })); } catch { /* Current practice remains usable. */ } }, [roundKey, roundReady, position, revealed, results, complete]);
  if (!roundReady) return <p role="status">Restoring review…</p>;
  if (complete) return <div className="focus-content review-content">
    <p className="eyebrow">Review complete · {item.lesson.level} · Unit {item.lesson.unit}</p>
    <h1>{item.lesson.title}</h1>
    <p className="review-introduction">You practised {item.lesson.skill} across {Array.from(new Set(tasks.map(task => task.edge.toLanguage))).join(" and ")}.</p>
    <ul className="review-results">{results.map(result => <li key={result.task.id}>
      <strong>{taskTitle(result.task)}</strong><span>{result.outcome === "independent" ? "Recalled independently" : result.outcome === "reconstructed" ? "Reconstructed independently" : result.outcome === "supported" ? "Completed with support" : "Model studied · try from memory later"}</span>
    </li>)}</ul>
    <p className="review-note">Guided practice helps you learn. A later independent check confirms what you remember.</p>
    <button className="primary-action" onClick={onFinish}>Back to review →</button>
  </div>;
  return <ReviewResponse key={position} session={session} course={course} item={item} task={tasks[position]} languages={languages} position={position + 1} tasks={tasks} supportedByEarlierReveal={revealed || position > 0}
    onAttempt={(task, correct, supported, latency, eventId) => {
      onAttempt(item, task, correct, supported, session, latency, eventId);
      if (correct) setResults(previous => [...previous, { task, outcome: supported ? "supported" : task.edge.retrievalType === "reconstruction" ? "reconstructed" : "independent" }]);
    }}
    onReveal={() => { onRevealed(item, tasks[position], `${session}:task:${position + 1}:revealed`); setRevealed(true); setResults(previous => [...previous, { task: tasks[position], outcome: "revealed" }]); }} onClose={onClose}
    onNext={() => position + 1 < tasks.length ? setPosition(value => value + 1) : setComplete(true)} />;
}

function ReviewResponse({ session, course, item, task, languages, position, tasks, supportedByEarlierReveal, onAttempt, onReveal, onClose, onNext }: {
  session: string; course: LessonDefinition[]; item: ReviewItem; task: ReviewTask; languages: string[]; position: number; tasks: ReviewTask[]; supportedByEarlierReveal: boolean;
  onAttempt: (task: ReviewTask, correct: boolean, supported: boolean, latency: number, eventId: string) => void;
  onReveal: () => void; onClose: () => void; onNext: () => void;
}) {
  const [status, setStatus] = useState<"idle" | "retry" | "correct" | "revealed">("idle");
  const [xrayOpen, setXrayOpen] = useState(false);
  const [heard, setHeard] = useState(false);
  const [reviewedAudio, setReviewedAudio] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [textFallback, setTextFallback] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [failures, setFailures] = useState(0);
  const [hinted, setHinted] = useState(false);
  const [targetHeard, setTargetHeard] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [meaningChoice,setMeaningChoice] = useState("");
  const [history, setHistory] = useState<number[][]>([]);
  const [restored, setRestored] = useState(false);
  const [independent, setIndependent] = useState(false);
  const storageKey = `nuevo-flow.review.assistance.v1:${encodeURIComponent(itemKey(item))}:${task.id}`;
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
    if (cancelled) return;
    try { const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved) { setAttempted(Boolean(saved.attempted)); setFailures(Number(saved.failures) || 0); setHinted(Boolean(saved.hinted)); setTargetHeard(Boolean(saved.targetHeard)); setSelected(saved.build && (task.edge.fromModality !== "audio" || saved.listeningBuild || saved.textFallback) && Array.isArray(saved.selected) ? saved.selected : []); setStatus(saved.assessmentVersion === 2 && (saved.status === "correct" || saved.status === "revealed" || saved.status === "retry") ? saved.status : "idle"); setHeard(Boolean(saved.heard)); setReviewedAudio(Boolean(saved.reviewedAudio)); setTextFallback(Boolean(saved.textFallback)); setIndependent(saved.assessmentVersion===2 && Boolean(saved.independent)); setMeaningChoice(typeof saved.meaningChoice==="string"?saved.meaningChoice:""); }
    } catch { /* Ignore an unreadable draft. */ }
    setRestored(true);
    });
    return () => { cancelled = true; };
  }, [storageKey, task.edge.fromModality]);
  useEffect(() => { if (restored) try { localStorage.setItem(storageKey, JSON.stringify({ assessmentVersion:2, attempted, failures, hinted, targetHeard, selected, meaningChoice, status, heard, reviewedAudio, textFallback, independent, build: true, listeningBuild: task.edge.fromModality === "audio" && !textFallback })); } catch { /* Keep the current practice usable. */ } }, [storageKey, restored, attempted, failures, hinted, targetHeard, selected, meaningChoice, status, heard, reviewedAudio, textFallback, independent, task.edge.fromModality]);
  function saveNow(patch: Record<string, unknown>) {
    try { const saved = JSON.parse(localStorage.getItem(storageKey) || "{}"); localStorage.setItem(storageKey, JSON.stringify({ ...saved, assessmentVersion:2, ...patch })); } catch { /* Current practice remains usable. */ }
  }
  const listeningRecognition = task.edge.fromModality === "audio" && task.edge.toModality === "meaning" && task.edge.retrievalType === "recognition" && !textFallback && normalizeReviewAnswer(task.answer, "English") === normalizeReviewAnswer(item.lesson.sentence.anchor, "English") && normalizeReviewAnswer(task.prompt,task.edge.fromLanguage) === normalizeReviewAnswer(languageSentence(item.lesson,task.edge.fromLanguage),task.edge.fromLanguage);
  const listeningBuild = task.edge.fromModality === "audio" && !textFallback && !listeningRecognition;
  const tileText = listeningBuild ? task.prompt : task.answer;
  const effectiveTask = listeningRecognition ? task : checkedReviewTask(task, textFallback);
  const tileLanguage = effectiveTask.edge.toLanguage;
  const tiles = reviewWordBank(item.lesson, tileLanguage, tileText, listeningBuild ? [] : task.accepted);
  const response = listeningRecognition ? meaningChoice : selected.map(index => tiles[index]).join(" ");
  const recognitionChoices = listeningRecognition ? listeningMeaningChoices(item.lesson,course,`${session}:${position}:recognition`) : [];
  function changeTiles(next: number[]) { setHistory(previous => [...previous, selected]); setSelected(next); setStatus("idle"); }

  const started = useRef(0);
  useEffect(() => { started.current = Date.now(); }, []);
  const listening = task.edge.fromModality === "audio" && !textFallback;
  const locked = status === "correct" || status === "revealed";
  const englishMeaning = reviewEnglishMeaning(task, locked && !textFallback);
  const modelText = languageSentence(item.lesson, tileLanguage);
  const canInspect = locked && modelText && normalizeReviewAnswer(modelText, tileLanguage) === normalizeReviewAnswer(tileText, tileLanguage);
  function check() {
    if (!restored || !response.trim() || locked || (listening && !heard)) return;
    const correct = (listeningBuild ? [task.prompt] : task.accepted).some(value => normalizeReviewAnswer(value, tileLanguage) === normalizeReviewAnswer(response, tileLanguage));
    const supported = Boolean(alignmentCaution(item.lesson.id,task.language)) || supportedByEarlierReveal || attempted || hinted || targetHeard || (listening && !reviewedAudio) || textFallback;
    setIndependent(!supported);
    saveNow({ attempted: true, failures: correct ? failures : failures + 1, status: correct ? "correct" : "retry", independent: !supported, selected, meaningChoice, build: true, listeningBuild, hinted, targetHeard, heard, reviewedAudio, textFallback });
    // Capture latency in the Check button event.
    // eslint-disable-next-line react-hooks/purity
    onAttempt(effectiveTask, correct, supported, Math.max(0, Date.now() - started.current), `${session}:task:${position}:attempt:${failures + 1}`);
    setAttempted(true); if (!correct) setFailures(value => value + 1); setStatus(correct ? "correct" : "retry");
  }
  return <div className="focus-content exercise-content review-exercise">
    <button className="text-action" onClick={onClose}>← Review queue</button>
    <header className="review-context">
      <p className="review-step-label">{item.lesson.title} <span>{position} of {tasks.length}</span></p>
      <progress className="review-progress" value={position - 1} max={tasks.length} aria-label="Review steps completed" />
    </header>
    {alignmentCaution(item.lesson.id,task.language) && <p className="review-note">Guided comparison · original translations differ in nuance.</p>}
    <p className="translation-direction">{listeningRecognition ? "Listening recognition" : listening ? "Exact listening reconstruction" : "Guided reconstruction"}</p>
    <h1 className="exercise-title">{listeningRecognition ? "What does the speaker mean?" : listening ? "Build what you heard." : effectiveTask.edge.toModality === "meaning" ? "Build the meaning." : `Build the ${tileLanguage} phrase.`}</h1>
    {!listening && <p className="review-prompt">{task.prompt.replace(/^Translate:\s*/i, "")}</p>}
    {position > 1 && <p className="review-note">Same meaning, another language. This is guided stacking practice.</p>}
    {!listening && englishMeaning && <p className="review-meaning"><span>English meaning</span> <span lang="en">{englishMeaning}</span></p>}
    {listening && <>
      <ListenButton text={task.prompt} language={speechLanguage(task.edge.fromLanguage) || "en"} approvedOnly reviewedOnly
        onComplete={reviewed => { setHeard(true); setReviewedAudio(Boolean(reviewed)); }} onError={() => setAudioError(true)} />
      {audioError && <button className="text-action" onClick={() => setTextFallback(true)}>Audio unavailable · practise with text instead</button>}
    </>}
    {!listening && task.edge.toModality === "written" && speechLanguage(task.edge.toLanguage) && <ListenButton text={task.answer} language={speechLanguage(task.edge.toLanguage)!} contextText={languageSentence(item.lesson, task.edge.toLanguage)} vocabulary approvedOnly onPlayback={() => { saveNow({ targetHeard: true }); setTargetHeard(true); }} onError={() => setAudioError(true)} />}
    {!listening && audioError && <p className="review-note" role="status">Recording unavailable. Retry Listen or continue with text practice.</p>}
    {listeningRecognition ? <fieldset className="listening-choices"><legend>{heard ? "Choose the meaning you heard" : "Listen before choosing."}</legend>{heard && recognitionChoices.map(meaning=><button key={meaning} type="button" className="quiet-action" aria-pressed={meaningChoice===meaning} disabled={locked} onClick={()=>{setMeaningChoice(meaning);setStatus("idle");}}>{meaning}</button>)}</fieldset> : <ReviewPhraseBuilder seed={`${session}:${position}:${tileText}`} direction={reviewDirection(tileLanguage)} words={tiles} selected={selected} disabled={locked || (listening && !heard)} onChange={changeTiles} canUndo={history.length > 0} onUndo={() => { setSelected(history[history.length - 1]); setHistory(history.slice(0, -1)); setStatus("idle"); }} />}
    {!locked && <button className="primary-action" disabled={!restored || !response.trim() || (listening && !heard)} onClick={check}>{listeningRecognition ? "Check meaning" : "Check phrase"}</button>}
    {status === "retry" && <p role="status">{failures >= 2 ? "Consider showing the answer, or try again." : "Not quite. Try again or open a hint."}</p>}
    {!locked && <div className="review-assistance">{failures > 0 && <button className="text-action" onClick={() => { saveNow({ hinted: true }); setHinted(true); }}>Hint</button>}<button className="text-action" onClick={() => { saveNow({ status: "revealed", attempted: true }); setStatus("revealed"); onReveal(); }}>Show answer</button></div>}
    {hinted && !locked && <p className="review-note">{task.hint || (task.edge.toLanguage === "Vietnamese" ? item.lesson.bridgeMastery.hint : item.lesson.transform.hint)}</p>}
    {canInspect && <button type="button" className="text-action" onClick={() => setXrayOpen(true)}>Inspect this sentence in X-Ray</button>}
    {canInspect && xrayOpen && <UniversalXRay lesson={item.lesson}
      showBridge={languages.includes("Vietnamese")} allowedLanguages={["English",...languages]} model={sentenceAnatomyForLesson(item.lesson)}
      initialLanguage={tileLanguage} onClose={() => setXrayOpen(false)} />}
    {locked && <div className="feedback" role="status"><div>
      <p>{status === "correct" ? (independent ? (listeningRecognition ? "Correct · recognized independently." : "Correct · reconstructed independently.") : "Correct with support. Check it from memory again later.") : "Model revealed · no independent success recorded."}</p>
      {listening && status === "correct" && <p>{task.prompt}</p>}
      {alignmentCaution(item.lesson.id,task.language) && <p className="review-note">{alignmentCaution(item.lesson.id,task.language)}</p>}
      {listening && englishMeaning && <p className="review-meaning"><span>English meaning</span> <span lang="en">{englishMeaning}</span></p>}
      {/* Showing a checked answer can support later tasks in this short round. */}
      {status === "revealed" && <p>{listeningBuild ? task.prompt : task.answer}</p>}
    </div><button className="text-action" onClick={onNext}>{position < tasks.length ? `Next: ${taskTitle(tasks[position])} →` : "See review summary →"}</button></div>}
  </div>;
}
