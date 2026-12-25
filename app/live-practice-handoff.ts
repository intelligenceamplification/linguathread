import { newSessionId } from "./session-id";
// Only this boundary knows about the clipboard and external destination.
export const chatGPTDestination = "https://chatgpt.com/";
type NativePractice = { postMessage: (value: unknown) => void };
function nativePractice(): NativePractice | undefined {
  return (window as Window & { webkit?: { messageHandlers?: { linguathreadPractice?: NativePractice } } }).webkit?.messageHandlers?.linguathreadPractice;
}

export async function copyPracticeContext(text: string, clipboard?: { fallback: string; personal: string }): Promise<boolean> {
  const native = nativePractice();
  if (!native) {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(clipboard?.fallback ?? text);
    return false;
  }
  return await new Promise<boolean>((resolve, reject) => {
    const requestID = newSessionId();
    const cleanup = () => { clearTimeout(timeout); window.removeEventListener("linguathread:practice-copy", result); };
    const result = (event: Event) => {
      const detail = (event as CustomEvent<{ requestID: string; copied: boolean; personalPracticeReady?: boolean }>).detail;
      if (detail?.requestID !== requestID) return;
      cleanup();
      if (detail.copied) resolve(detail.personalPracticeReady === true); else reject(new Error("Clipboard unavailable"));
    };
    const timeout = setTimeout(() => { cleanup(); reject(new Error("Clipboard unavailable")); }, 5000);
    window.addEventListener("linguathread:practice-copy", result);
    try { native.postMessage({ action: "copy", text, requestID, ...(clipboard ? { fallbackText: clipboard.fallback, personalText: clipboard.personal } : {}) }); }
    catch { cleanup(); reject(new Error("Clipboard unavailable")); }
  });
}

// Return true only when native code takes responsibility; otherwise use the normal anchor.
export function openNativeChatGPT(): boolean {
  const native = nativePractice();
  if (!native) return false;
  try { native.postMessage({ action: "openChatGPT" }); return true; }
  catch { return false; }
}

export function hasPersonalPracticeConnection(): boolean {
  return typeof window !== "undefined" && (window as Window & { __LINGUATHREAD_PERSONAL_PRACTICE_ENABLED__?: boolean }).__LINGUATHREAD_PERSONAL_PRACTICE_ENABLED__ === true;
}
export function connectPersonalPractice(): void {
  nativePractice()?.postMessage({ action: "connectPersonalPractice" });
}

// Personal native builds only. Existing builds ignore this optional action.
// This does not touch the clipboard, open ChatGPT, or mark practice complete.
export function syncPracticeContext(text: string): void {
  if (!hasPersonalPracticeConnection() || !text.trim()) return;
  try { nativePractice()?.postMessage({ action: "sync", text }); } catch { /* Explicit handoff remains available. */ }
}
