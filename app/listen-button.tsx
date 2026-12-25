"use client";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { languageInfo, type FoundationLanguage } from "./multilingual-foundation";
import { speechLocales, voiceForLanguage } from "./speech";
import { audioContextParts, approvedAudioFor, vocabularySentenceModel, vocabularyContextFocus, vocabularyNeedsReviewedAudio, normalizeAudioText, mayUseDeviceVoice, nativeAudioNeedsUpdate, requiresNativeApprovedAudio, type ApprovedAudioClip } from "./audio-pack";
import { spokenText } from "./spoken-text";
import { instructionalAudioText } from "./instructional-audio-models";

const speedEvent = "linguathread:audio-speed";
const speedKey = "linguathread.audio-speed.v1";
let memorySpeed = "normal";
const readSpeed = () => { try { return window.localStorage.getItem(speedKey) === "slow" ? "slow" : "normal"; } catch { return memorySpeed; } };
const subscribeSpeed = (notify: () => void) => {
 window.addEventListener(speedEvent, notify);
 window.addEventListener("storage", notify);
 return () => { window.removeEventListener(speedEvent, notify); window.removeEventListener("storage", notify); };
};
const serverSpeed = () => "normal";

const speechEvent = "linguathread:speech-start";
const nativeSpeechStartEvent = "linguathread:native-speech-started";
const nativeSpeechEndEvent = "linguathread:native-speech-ended";
const nativeSpeechCancelEvent = "linguathread:native-speech-cancelled";
const nativeSpeechErrorEvent = "linguathread:native-speech-error";
const subscribeToSpeechSupport = () => () => {};
const nativeHandler = () => (window as Window & { webkit?: { messageHandlers?: { linguathreadAudio?: { postMessage: (value: unknown) => void } } }; __LINGUATHREAD_NATIVE_SPEECH__?: boolean; __LINGUATHREAD_NATIVE_CLIP__?: boolean }).webkit?.messageHandlers?.linguathreadAudio;
const supportsNativeClip = () => Boolean((window as Window & { __LINGUATHREAD_NATIVE_CLIP__?: boolean }).__LINGUATHREAD_NATIVE_CLIP__);
const hasSpeechSupport = () => Boolean(nativeHandler()) || typeof Audio !== "undefined" || ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window);
const noServerSpeechSupport = () => false;
const nativeAudioVersion = () => (window as Window & { __LINGUATHREAD_NATIVE_AUDIO_VERSION__?: number }).__LINGUATHREAD_NATIVE_AUDIO_VERSION__ ?? 0;

export function LessonAudioSpeed(){
 const speed=useSyncExternalStore(subscribeSpeed,readSpeed,serverSpeed);
 return <label className="lesson-audio-speed"><span>Lesson speed</span><select className="audio-speed" aria-label="Lesson playback speed" value={speed} onChange={event=>{memorySpeed=event.target.value==="slow"?"slow":"normal";try{localStorage.setItem(speedKey,memorySpeed);}catch{/* Keep memory speed. */}window.dispatchEvent(new Event(speedEvent));}}><option value="normal">Normal</option><option value="slow">Slow</option></select></label>;
}
export default function ListenButton({ text: requestedText, language, contextText, onUse, onPlayback, onComplete, onError, compact = false, approvedOnly = false, vocabulary = false, labelText, reviewedOnly = false, hideSpeed = false, studySpeed, onStudySpeedChange }: { text: string; language: FoundationLanguage; contextText?: string; onUse?: () => void; onPlayback?: () => void; onComplete?: (reviewed?: boolean) => void; onError?: () => void; compact?: boolean; approvedOnly?: boolean; vocabulary?: boolean; labelText?: string; reviewedOnly?: boolean; hideSpeed?:boolean; studySpeed?: "normal" | "slow"; onStudySpeedChange?: (speed: "normal" | "slow") => void }) {
 const text = requiresNativeApprovedAudio(language) && !reviewedOnly ? instructionalAudioText(requestedText, language) : requestedText;
 const sentenceModel = vocabulary ? vocabularySentenceModel(requestedText, language) : undefined;
 const activeTextKey = `${language}\u0000${text}\u0000${vocabulary}\u0000${reviewedOnly}\u0000${sentenceModel || contextText || ""}`;
 const [contextModel, setContextModel] = useState<{ key: string; text: string } | null>(null);
 const requireVerifiedModel = reviewedOnly || (vocabulary && vocabularyNeedsReviewedAudio(requestedText, language));
 const [verifiedModel, setVerifiedModel] = useState<{ key: string; available: boolean } | null>(null);
 const displayText = contextModel?.key === activeTextKey ? contextModel.text : requireVerifiedModel ? text : sentenceModel || text;
 const contextual = normalizeAudioText(displayText) !== normalizeAudioText(requestedText);
 const contextFocus = vocabulary ? vocabularyContextFocus(requestedText, language) : requestedText;
 const contextParts = contextual ? audioContextParts(displayText, contextFocus) : [];
 const partialContext = contextual && contextFocus !== requestedText;
 const textOnlyAlternatives = partialContext ? requestedText.split(/\s*[\/／]\s*/).filter(form => form !== contextFocus).join(" / ") : "";
 const listenLabel = partialContext ? `Hear ${contextFocus} in a sentence` : contextual ? "Hear sentence" : "Listen";
 const id = useId();
 const supported = useSyncExternalStore(subscribeToSpeechSupport, hasSpeechSupport, noServerSpeechSupport);
 const [speaking, setSpeaking] = useState(false);
 const [liveRateAvailable, setLiveRateAvailable] = useState(false);
 const [unavailable, setUnavailable] = useState(false);
 const [preparingKey, setPreparingKey] = useState<string | null>(null);
 const preparing = preparingKey === activeTextKey;
 const preparingRef = useRef(false);
 const requestGeneration = useRef(0);
 const nativeRequest = useRef(id);
 const mainSpeed = useSyncExternalStore(subscribeSpeed, readSpeed, serverSpeed);
 const speed = studySpeed ?? mainSpeed;
 const rate = speed === "slow" ? 0.75 : 1;
 const playback = useRef(onPlayback);
 const completion = useRef(onComplete);
 const failure = useRef(onError);
 const speakingRef = useRef(false);
 const audioRef = useRef<HTMLAudioElement | null>(null);
 const selectedClip = useRef<{ key: string; clip: ApprovedAudioClip | null } | null>(null);
 const independentPlayback = useRef(false);
 const startDeadline = useRef<number | null>(null);
 const clearDeadline = () => { if (startDeadline.current !== null) window.clearTimeout(startDeadline.current); startDeadline.current = null; };
 const markFailure = () => {
   clearDeadline(); selectedClip.current = null; setPreparingKey(null); setSpeaking(false); setUnavailable(true); failure.current?.();
 };
 const cancelCurrent = () => {
   clearDeadline();
   const stoppedRequest = nativeRequest.current; requestGeneration.current++;
   nativeRequest.current = `${id}:inactive:${requestGeneration.current}`;
   nativeHandler()?.postMessage({ action: "stop", requestID: stoppedRequest });
   audioRef.current?.pause(); window.speechSynthesis?.cancel();
   setPreparingKey(null); setSpeaking(false);
 };
 useEffect(() => {
  if (!supported || nativeAudioNeedsUpdate(language)) return;
  let cancelled = false;
  approvedAudioFor(text, language, contextText, vocabulary, reviewedOnly).then((clip) => {
   if (cancelled) return;
   if (clip) selectedClip.current = { key: activeTextKey, clip };
   if (requireVerifiedModel) {
    setVerifiedModel({ key: activeTextKey, available: Boolean(clip) });
    if (!clip) { setUnavailable(true); failure.current?.(); }
   }
   if (clip) setContextModel({ key: activeTextKey, text: clip.text });
  });
  return () => { cancelled = true; };
 }, [activeTextKey, contextText, language, requireVerifiedModel, reviewedOnly, sentenceModel, supported, text, vocabulary]);
 useEffect(() => { playback.current = onPlayback; }, [onPlayback]);
 useEffect(() => { completion.current = onComplete; }, [onComplete]);
 useEffect(() => { failure.current = onError; }, [onError]);
 useEffect(() => {
  if (!hasSpeechSupport() || nativeAudioNeedsUpdate(language)) failure.current?.();
 }, [supported, language]);
 useEffect(() => { speakingRef.current = speaking; }, [speaking]);
 useEffect(() => { preparingRef.current = preparing; }, [preparing]);
 useEffect(() => {
  if (!speakingRef.current) return;
  if (audioRef.current) audioRef.current.playbackRate = rate;
  if (nativeAudioVersion() >= 2) nativeHandler()?.postMessage({ action: "setRate", rate, requestID: nativeRequest.current });
 }, [rate]);

 useEffect(() => {
  const requests = requestGeneration;
  const resetForAnother = (event: Event) => { if ((event as CustomEvent<string>).detail !== id) { clearDeadline(); const stoppedRequest = nativeRequest.current; requestGeneration.current++; nativeRequest.current = `${id}:inactive:${requestGeneration.current}`; nativeHandler()?.postMessage({ action: "stop", requestID: stoppedRequest }); audioRef.current?.pause(); setSpeaking(false); setPreparingKey(null); } };
  window.addEventListener(speechEvent, resetForAnother);
  const nativeEnded = (event: Event) => { if ((event as CustomEvent<string>).detail === nativeRequest.current) { clearDeadline(); setPreparingKey(null); setSpeaking(false); completion.current?.(independentPlayback.current); } };
  const nativeStarted = (event: Event) => { if ((event as CustomEvent<string>).detail === nativeRequest.current) { clearDeadline(); setPreparingKey(null); setSpeaking(true); playback.current?.(); } };
  const nativeCancelled = (event: Event) => { if ((event as CustomEvent<string>).detail === nativeRequest.current) { clearDeadline(); setPreparingKey(null); setSpeaking(false); } };
  const nativeError = (event: Event) => { if ((event as CustomEvent<string>).detail === nativeRequest.current) { markFailure(); } };
  window.addEventListener(nativeSpeechEndEvent, nativeEnded);
  window.addEventListener(nativeSpeechStartEvent, nativeStarted);
  window.addEventListener(nativeSpeechCancelEvent, nativeCancelled);
  window.addEventListener(nativeSpeechErrorEvent, nativeError);
  const hidden = () => { if (document.visibilityState === "hidden" && (speakingRef.current || preparingRef.current)) cancelCurrent(); };
  document.addEventListener("visibilitychange", hidden);
  return () => {
   clearDeadline(); document.removeEventListener("visibilitychange",hidden); window.removeEventListener(speechEvent, resetForAnother); window.removeEventListener(nativeSpeechEndEvent, nativeEnded); window.removeEventListener(nativeSpeechStartEvent, nativeStarted); window.removeEventListener(nativeSpeechCancelEvent, nativeCancelled); window.removeEventListener(nativeSpeechErrorEvent, nativeError);
   const stoppedRequest = nativeRequest.current; requests.current++; nativeRequest.current = `${id}:inactive:${requests.current}`;
   if (speakingRef.current || preparingRef.current) { nativeHandler()?.postMessage({ action: "stop", requestID: stoppedRequest }); window.speechSynthesis?.cancel(); audioRef.current?.pause(); }
  };
 }, [id, language, text]);

 async function toggle() {
  if (!supported) return;
  if (speaking || preparing) { cancelCurrent(); return; }
  onUse?.();
  const retry = unavailable;
  setUnavailable(false);
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  window.dispatchEvent(new CustomEvent(speechEvent, { detail: id }));
  const generation = ++requestGeneration.current;
  nativeRequest.current = `${id}:${generation}`;
  preparingRef.current = true; setPreparingKey(activeTextKey);
  clearDeadline();
  startDeadline.current = window.setTimeout(() => {
    if (generation !== requestGeneration.current) return;
    cancelCurrent(); markFailure();
  }, 25000);
  const clipKey = activeTextKey;
  const approved = !retry && selectedClip.current?.key === clipKey && selectedClip.current.clip
   ? selectedClip.current.clip
   : await approvedAudioFor(text, language, contextText, vocabulary, reviewedOnly, retry);
  if (generation !== requestGeneration.current) return;
  selectedClip.current = approved ? { key: clipKey, clip: approved } : null;
  independentPlayback.current = Boolean(approved?.reviewedAt) && approved?.normalizedText === normalizeAudioText(requestedText);
  if (approved) { setContextModel({ key: activeTextKey, text: approved.text }); if (requireVerifiedModel) setVerifiedModel({key:activeTextKey, available:true}); }
  // The iOS bridge only accepts catalog URLs and legacy pack paths. A web
  // asset can still play in WKWebView while the native catalog refreshes.
  const useNativeClip = Boolean(approved && nativeHandler() && supportsNativeClip() && (
   approved.url.startsWith("linguathread-audio://pack/") || approved.url.startsWith("/audio/packs/")
  ));
  setLiveRateAvailable(Boolean(approved) && (!useNativeClip || nativeAudioVersion() >= 2));
  if (approved) {
   const native = nativeHandler();
   if (native && useNativeClip) {
    try { native.postMessage({ action: "playClip", url: approved.url, language, rate, requestID: nativeRequest.current }); } catch { markFailure(); }
    return;
   }
   const audio = new Audio(approved.url);
   // Preserve the exact timing of a clip accepted through listening review.
   audio.playbackRate = rate;
   audio.preservesPitch = true;
   audioRef.current = audio;
   audio.onplay = () => { if (generation !== requestGeneration.current) return; clearDeadline(); setPreparingKey(null); setSpeaking(true); playback.current?.(); };
   audio.onended = () => { if (generation !== requestGeneration.current) return; clearDeadline(); setPreparingKey(null); setSpeaking(false); completion.current?.(independentPlayback.current); };
   audio.onerror = () => { if (generation !== requestGeneration.current) return; markFailure(); };
   try { await audio.play(); } catch { if (generation !== requestGeneration.current) return; markFailure(); }
   return;
  }
  if (sentenceModel || requireVerifiedModel || approvedOnly || !mayUseDeviceVoice(language)) {
    markFailure();
    return;
  }
  const native = nativeHandler();
  if (native) {
    try {
      native.postMessage({ action: "speak", text: spokenText(text), language: speechLocales[language], rate, requestID: nativeRequest.current });
      return;
    } catch {
      // Continue with the browser/device speech engine below.
    }
  }
  const utterance = new SpeechSynthesisUtterance(spokenText(text));
  utterance.lang = speechLocales[language];
  utterance.rate = 0.78 * rate;
  utterance.pitch = 1;
  const voice = voiceForLanguage(window.speechSynthesis.getVoices(), language);
  if (voice) utterance.voice = voice;
  utterance.onstart = () => { clearDeadline(); setPreparingKey(null); setSpeaking(true); playback.current?.(); };
  utterance.onend = () => { if (generation !== requestGeneration.current) return; setPreparingKey(null); setSpeaking(false); completion.current?.(false); };
  utterance.onerror = () => { if (generation === requestGeneration.current) markFailure(); };
  window.speechSynthesis.speak(utterance);
 }

 if (supported === false) return <span className="audio-unavailable">Audio unavailable on this device</span>;
 if (nativeAudioNeedsUpdate(language)) return <span role="status" className="audio-unavailable">Update the iPhone app to use approved lesson audio.</span>;
 if (requireVerifiedModel && !unavailable && !preparing && (verifiedModel?.key !== activeTextKey || !verifiedModel.available)) {
  return <span role="status" className="audio-unavailable">{verifiedModel?.key === activeTextKey ? "Text only · No reviewed recording yet" : "Checking audio…"}</span>;
 }
 return <span className={`audio-controls${compact ? " audio-controls-compact" : ""}${contextual ? " audio-controls-contextual" : ""}`}>{contextual && <span className="audio-model-context"><span lang={language}>{contextParts.length ? contextParts.map((part, i) => part.highlight ? <mark key={i}>{part.text}</mark> : part.text) : displayText}</span></span>}<button type="button" className={`listen-action${compact && !contextual ? " listen-action-compact" : ""}`} aria-busy={preparing} aria-label={`${preparing ? "Cancel loading" : speaking ? "Stop" : unavailable ? "Retry" : partialContext ? listenLabel + " in" : contextual ? "Hear sentence in" : "Listen to"} ${labelText || languageInfo(language).name}`} title={compact && !contextual ? `${speaking ? "Stop" : "Listen to"} ${languageInfo(language).name}` : undefined} onClick={toggle}>
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d={speaking || preparing ? "M7 7h10v10H7z" : "M4 10v4h4l5 4V6L8 10H4zm12.5-1.8a5 5 0 010 7.6m2.2-9.8a8 8 0 010 12"} /></svg>
  <span className="listen-action-label">{preparing ? "Cancel" : speaking ? "Stop" : unavailable ? "Retry audio" : listenLabel}</span>
 </button>{!hideSpeed && <select className="audio-speed" aria-label="Audio playback speed" value={speed} disabled={preparing || (speaking && !liveRateAvailable)} onChange={(event) => { if (onStudySpeedChange) { onStudySpeedChange(event.target.value === "slow" ? "slow" : "normal"); return; } memorySpeed = event.target.value; try { window.localStorage.setItem(speedKey, memorySpeed); } catch { /* Playback still works when storage is unavailable. */ } window.dispatchEvent(new Event(speedEvent)); }}><option value="normal">Normal</option><option value="slow">Slow</option></select>}{textOnlyAlternatives && <small className="audio-context-note">{textOnlyAlternatives} · Text only</small>}{unavailable && <span role="status" className="audio-unavailable">Lesson audio unavailable. Please retry.</span>}</span>;
}
