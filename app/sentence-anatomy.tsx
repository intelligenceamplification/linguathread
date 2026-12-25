"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CrossLanguageMapping, InteractiveSentenceModel, SentenceLanguage, SentenceRelationship, SentenceUnit } from "./interactive-sentence";
import type { LessonForTools } from "./lesson-tools";
import AlignedPhraseComparison from "./aligned-phrase-comparison";
import { XRayWorkspace } from "./universal-xray";
import ListenButton, { LessonAudioSpeed } from "./listen-button";
import { speechLanguage } from "./speech";

type Mode = "reading" | "changes" | "xray";
type Selection = { kind: "unit"; unit: SentenceUnit } | { kind: "relationship"; relationship: SentenceRelationship } | { kind: "mapping"; mapping: CrossLanguageMapping } | null;

export function InteractiveSentence({ model, lesson, onContinue, showBridge, allowedLanguages, primaryLanguage = "Spanish" }: { model: InteractiveSentenceModel; lesson: LessonForTools; onContinue: () => void; showBridge: boolean; allowedLanguages?: string[]; primaryLanguage?: string }) {
  const [language, setLanguage] = useState<SentenceLanguage>(primaryLanguage.toLowerCase() as SentenceLanguage);
  const [mode, setMode] = useState<Mode>("reading");
  const [selection, setSelection] = useState<Selection>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const allowed = new Set((allowedLanguages || ["Spanish","English",...(showBridge ? ["Vietnamese"] : [])]).map(item=>item.toLowerCase()));
  const availableRealizations = model.realizations.filter(item => allowed.has(item.language)).map(item=>({...item, label: item.language === primaryLanguage.toLowerCase() ? `${primaryLanguage} target` : item.language === "english" ? "English meaning anchor" : `${item.language === "spanish" ? "Spanish" : "Vietnamese"} comparison`}))
    .sort((a,b)=>Number(b.language===primaryLanguage.toLowerCase())-Number(a.language===primaryLanguage.toLowerCase()));
  const activeLanguage = allowed.has(language) ? language : availableRealizations[0]?.language || language;
  const realization = availableRealizations.find(item => item.language === activeLanguage) || availableRealizations[0];
  const availableMappings = model.mappings.filter(mapping => allowed.has(mapping.from.language) && allowed.has(mapping.to.language));
  const visibleModel = {...model, relatedPatterns: allowed.has("spanish") ? model.relatedPatterns : []};

  function changeMode(nextMode: Mode) {
    setMode(nextMode);
    setSelection(null);
    triggerRef.current = null;
  }

  function selectUnit(unit: SentenceUnit, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setSelection({ kind: "unit", unit });
  }

  const closeInspector = useCallback(() => {
    setSelection(null);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") closeInspector(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [closeInspector]);

  const relationships = selection?.kind === "unit"
    ? model.relationships.filter((relationship) => relationship.unitIds.includes(selection.unit.id))
    : [];

  return (
    <div className="interactive-sentence" data-mode={mode}>
      {mode === "reading" && <>
        <p className="eyebrow">One meaning · {availableRealizations.length} structures</p>
        <p className="sentence-meaning">{model.meaning}</p>
      </>}

      <div className="sentence-controls" aria-label="Sentence exploration controls">
        {(["reading", "changes", "xray"] as Mode[]).map((item) => (
          <button key={item} className={mode === item ? "selected" : ""} aria-pressed={mode === item} onClick={() => changeMode(item)}>
            {item === "reading" ? "Read naturally" : item === "changes" ? "See what changes" : "Language X-Ray"}
          </button>
        ))}
      </div>

      {mode === "xray" ? <XRayWorkspace lesson={lesson} showBridge={showBridge} allowedLanguages={allowedLanguages} model={model}
        initialLanguage={realization?.language} /> : mode === "changes" ? <AlignedPhraseComparison key={lesson.id} lesson={lesson} languages={availableRealizations.map(item=>item.language==="spanish"?"Spanish":item.language==="vietnamese"?"Vietnamese":"English")} /> : <>
      <div className="language-switcher" role="tablist" aria-label="Sentence language">
        {availableRealizations.map((item) => {
          return <button key={item.language} role="tab" aria-selected={activeLanguage === item.language} className={activeLanguage === item.language ? "selected" : ""} onClick={() => { setLanguage(item.language); closeInspector(); }}>{item.label}</button>;
        })}
      </div>

      <LessonAudioSpeed />
      <div className="anatomy-layout" data-inspector={Boolean(selection)}>
        <section className="sentence-reading" aria-label={realization ? `${realization.label} sentence` : "Sentence unavailable"}>
          {!realization ? <p className="instruction">This sentence is being prepared. Continue with the lesson while its anatomy is completed.</p> : <>
          <p className="anatomy-language-label">{realization.label}</p>
          <p className="anatomy-sentence" lang={speechLanguage(realization.language) || undefined}>
            {realization.units.map((unit, index) => <button key={unit.id} className={`sentence-unit ${selection?.kind === "unit" && selection.unit.id === unit.id ? "selected" : ""}`} aria-pressed={selection?.kind === "unit" && selection.unit.id === unit.id} data-follows-word={index < realization.units.length - 1} onClick={(event) => selectUnit(unit, event.currentTarget)}>{unit.text}</button>)}
          </p>
          {speechLanguage(realization.language) && <ListenButton text={realization.sentence} language={speechLanguage(realization.language)!} hideSpeed />}
          {<div className="relationship-list" aria-label="Sentence relationships">{model.relationships.filter((relationship) => relationship.languages.includes(activeLanguage)).map((relationship) => <button key={relationship.id} onClick={(event) => { triggerRef.current = event.currentTarget; setSelection({ kind: "relationship", relationship }); }}><span>Relationship</span>{relationship.label}</button>)}</div>}
          </>}
        </section>

        {selection && <Inspector selection={selection} relationships={relationships} model={visibleModel} onRelationship={(relationship) => setSelection({ kind: "relationship", relationship })} onClose={closeInspector} />}
      </div>

      <div className="anatomy-stack" aria-label="Other expressions of the same meaning">
        {availableRealizations.filter((item) => item.language !== activeLanguage).map((item) => <p key={item.language}><span>{item.label}</span><span className="anatomy-expression"><span className="anatomy-expression-text" lang={speechLanguage(item.language)||undefined}>{item.sentence}</span>{speechLanguage(item.language) && <ListenButton text={item.sentence} language={speechLanguage(item.language)!} compact hideSpeed />}</span></p>)}
      </div>
      </>}
      <button className="primary-action" onClick={onContinue}>Continue with the lesson <span aria-hidden="true">→</span></button>
    </div>
  );
}

function ComparisonChoreography({ realizations, mapping }: { realizations: InteractiveSentenceModel["realizations"]; mapping: CrossLanguageMapping | null }) {
  const selectedIds = new Set(mapping ? [...mapping.from.unitIds, ...mapping.to.unitIds] : []);
  const involvedLanguages = new Set(mapping ? [mapping.from.language, mapping.to.language] : []);
  return <div className="meaning-choreography" aria-live="polite">
    {realizations.map((item, rowIndex) => <div key={item.language} className="choreography-row" data-role={item.role} data-involved={involvedLanguages.has(item.language)}>
      <span className="choreography-label">{item.label}</span>
      <p lang={item.language === "spanish" ? "es" : item.language === "vietnamese" ? "vi" : "en"}>{item.units.map((unit, unitIndex) => <span key={unit.id} className={selectedIds.has(unit.id) ? "mapped-unit" : "stable-unit"} style={{ "--unit-order": rowIndex * 3 + unitIndex } as React.CSSProperties}>{unit.text}{unit.after}</span>)}</p>
      {speechLanguage(item.language) && <ListenButton text={item.sentence} language={speechLanguage(item.language)!} compact hideSpeed />}
    </div>)}
  </div>;
}

function Inspector({ selection, relationships, model, onRelationship, onClose }: { selection: Exclude<Selection, null>; relationships: SentenceRelationship[]; model: InteractiveSentenceModel; onRelationship: (relationship: SentenceRelationship) => void; onClose: () => void }) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButtonRef.current?.focus({ preventScroll: true }); }, []);
  const title = selection.kind === "unit" ? selection.unit.text : selection.kind === "relationship" ? selection.relationship.label : selection.mapping.label;
  const body = selection.kind === "unit" ? <>
    <InspectorSection title="Meaning"><p>{selection.unit.meaning}</p>{selection.unit.literal && <p><span>Literal</span>{selection.unit.literal}</p>}{selection.unit.structural && <p><span>Structure</span>{selection.unit.structural}</p>}{selection.unit.natural && <p><span>Natural</span>{selection.unit.natural}</p>}</InspectorSection>
    <InspectorSection title="Why this form appears"><p>{selection.unit.why}</p></InspectorSection>
    {selection.unit.grammar.length > 0 && <InspectorSection title="In this sentence"><dl>{selection.unit.grammar.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl></InspectorSection>}
    {relationships.length > 0 && <InspectorSection title="Connected here"><div className="inspector-actions">{relationships.map((relationship) => <button key={relationship.id} onClick={() => onRelationship(relationship)}>{relationship.label}</button>)}</div></InspectorSection>}
  </> : selection.kind === "relationship" ? <InspectorSection title="Relationship"><p>{selection.relationship.explanation}</p></InspectorSection> : <>
    <InspectorSection title="What changes"><p>{selection.mapping.explanation}</p></InspectorSection>
    {selection.mapping.reusablePattern && <InspectorSection title="Reusable pattern"><p>{selection.mapping.reusablePattern}</p></InspectorSection>}
  </>;
  return <aside className="sentence-inspector" role="region" aria-label={`${title} explanation`}>
    <div className="inspector-heading"><span>{selection.kind === "mapping" ? "Cross-language mapping" : selection.kind === "relationship" ? "Sentence relationship" : "Sentence unit"}</span><button ref={closeButtonRef} onClick={onClose} aria-label="Close explanation">×</button></div>
    <h2>{title}</h2>{body}
    {selection.kind !== "relationship" && <InspectorSection title="Related patterns"><ul>{model.relatedPatterns.map((pattern) => <li key={pattern.sentence}><strong>{pattern.sentence}</strong><span>{pattern.explanation}</span></li>)}</ul></InspectorSection>}
  </aside>;
}

function InspectorSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="inspector-section"><h3>{title}</h3>{children}</section>;
}
