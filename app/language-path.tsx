"use client";
import type { LessonDefinition } from "./curriculum";
import { courseMap } from "./course-map";
import { activeCommunicationLanguages, type LanguageProfile, type CommunicationLanguage } from "./language-profile";
import { languageMastery, type LearnerModel } from "./learning-engine";
import type { FoundationLanguage } from "./multilingual-foundation";

export default function LanguagePath({ course, primaryLanguage, secondaryCompletedIds, profile, model, completedIds, skippedIds, currentId, writingLanguages, onEdit, onWriting, onLesson, onPlacement }: {
  course: LessonDefinition[]; primaryLanguage: CommunicationLanguage; secondaryCompletedIds: string[]; profile: LanguageProfile; model: LearnerModel; completedIds: string[]; skippedIds: string[]; currentId: string;
  writingLanguages: { name: string; id: FoundationLanguage }[];
  onEdit: () => void; onWriting: (language: FoundationLanguage) => void; onLesson: (lesson: LessonDefinition) => void;
  onPlacement: (level: string, unit: number) => void;
}) {
  const activeTargets = activeCommunicationLanguages(profile);
  const studyCommunication = activeTargets.length > 0;
  const current = course.find(lesson => lesson.id === currentId);
  const selected = [...profile.selections].sort((a, b) => a.priority - b.priority);
  return <div className="focus-content review-content language-path-content">
    <p className="eyebrow">Language Path</p><h1>Your languages. One path.</h1>
    <p className="review-introduction">Spanish and Vietnamese share 288 authored communication lessons with English explanations. Choose either language alone or use both together. Each has its own progress and writing path.</p>
    <section className="path-stack-section" aria-label="Language-stack customization">
      <div className="section-heading"><h2>Your language stack</h2><button className="text-action" onClick={onEdit}>Customize stack →</button></div>
      <p className="review-note">Use the existing language settings to change your native anchor, priorities, or active and paused languages. Saved progress is retained.</p>
      <div className="stack-overview" aria-label="Your selected language stack"><div><span>Meaning anchor</span><strong>English</strong><small>Native language: {profile.native}</small></div>
        {selected.map(selection => {
          const writing = writingLanguages.find(item => item.name === selection.language);
          const role = activeTargets.some(item => item === selection.language)
            ? selection.language === primaryLanguage ? "Primary communication course · A1–C2 · English anchor" : "Optional communication comparison · A1–C2"
            : selection.language === "English" ? "English · meaning anchor and writing foundations" : "Independent writing · communication not active";
          return <div key={selection.language}><span>{role}</span><strong>{selection.language}</strong><small>{selection.status === "paused" ? "Paused · progress retained" : `Active · priority ${selection.priority + 1}`}</small>{activeTargets.some(item => item === selection.language) && <small>{course.filter(item => (selection.language === primaryLanguage ? completedIds : secondaryCompletedIds).includes(item.id)).length} of {course.length} lessons practised</small>}{writing && selection.status === "active" ? <button className="text-action" onClick={() => onWriting(writing.id)}>Open writing path →</button> : <small>{selection.status === "paused" ? "Reactivate in stack settings" : "No independent writing path selected"}</small>}</div>;
        })}
      </div>
      {!studyCommunication && <p className="review-note">Communication is paused, not selected, or English explanations have not been confirmed. Choose Spanish or Vietnamese in your stack to study the course.</p>}
      {selected.some(selection => !["Spanish", "Vietnamese"].includes(selection.language)) && <p className="review-note">Supporting languages do not imply a complete translated curriculum. Only authored connections and independently available writing material are offered.</p>}
    </section>
    <section aria-label="English learning and varieties" className="path-stack-section">
      <h2 className="review-heading">English · find your ear</h2>
      <p className="review-note">English can be your starting language or a language you are learning. Writing foundations are available; a dedicated communication course and new teaching voices are in preparation.</p>
      {writingLanguages.some(item => item.id === "en") ? <button className="text-action" onClick={() => onWriting("en")}>Explore English writing foundations →</button> : <p className="review-note">Add English to your stack to study its writing path.</p>}
      <details><summary>English voices and varieties · planned</summary>
        <p className="review-note">Listen for rhythm, pronunciation and everyday expressions in Californian, New York, Southern American, British and Australian English. These are starting points for exploration: each region contains many ways of speaking.</p>
        <p className="review-note">Voice examples will appear after listening review. Every speaker has an accent; no accent determines intelligence or education.</p>
      </details>
      <p className="review-note">The current release focuses on English, Spanish and Vietnamese. Saved learning progress is retained.</p>
    </section>
    <section aria-label="Primary communication course"><h2 className="review-heading">{studyCommunication ? primaryLanguage : "Communication"} · A1 to C2</h2><p className="review-note">Published describes content availability. Practised describes completed lessons; retention is checked separately.</p>
      <div className="unit-path" aria-label="Course units">{courseMap.map(level => {
        const published = course.filter(lesson => lesson.level === level.level);
        const practised = published.filter(lesson => completedIds.includes(lesson.id)).length;
        const planned = level.units.reduce((sum, unit) => sum + unit.plannedLessons, 0);
        return <details key={level.level} open={current?.level === level.level} className="level-group"><summary><strong>{level.level}</strong><span>{practised} practised · {published.length} published · {Math.max(0, planned - published.length)} in development</span></summary><p className="review-note">{level.outcome}</p>
          {level.units.map(unit => {
            const lessons = published.filter(lesson => lesson.unit === unit.sequence);
            const completed = lessons.filter(lesson => completedIds.includes(lesson.id)).length;
            const developing = Math.max(0, unit.plannedLessons - lessons.length);
            return <details key={unit.id} open={lessons.some(lesson => lesson.id === currentId)} className="unit-card"><summary><span>Unit {unit.sequence}</span><strong>{lessons[0]?.unitTitle || unit.title}</strong><em>{completed}/{lessons.length} practised</em></summary>
              <p className="review-note">{lessons.length} published{developing ? ` · ${developing} in development` : ""}</p>
              {studyCommunication && lessons.length > 0 && <div className="unit-card-actions"><button className="quiet-action" onClick={() => onPlacement(level.level, unit.sequence)}>{completed === lessons.length ? "Recheck this unit" : "Check this unit’s foundations"}</button></div>}
              {lessons.map(lesson => {
                const mastery = languageMastery(model, lesson.objectiveId || lesson.id, primaryLanguage);
                const status = completedIds.includes(lesson.id) ? "Practised" : skippedIds.includes(lesson.id) ? "Deferred" : lesson.id === currentId ? "Current" : "Not started";
                return <button key={lesson.id} className="unit-lesson-row" disabled={!studyCommunication} onClick={() => onLesson(lesson)}><span>{String(lesson.lesson).padStart(2, "0")}</span><strong>{lesson.title}<small>Published{mastery !== "waiting" ? ` · retention ${mastery}` : ""}</small></strong><em>{status}</em></button>;
              })}
              {developing > 0 && <p className="path-development">{developing} planned {developing === 1 ? "lesson" : "lessons"} · in development</p>}
            </details>;
          })}
        </details>;
      })}</div>
    </section>
  </div>;
}
