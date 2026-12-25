"use client";

import { useState, type CSSProperties, type PointerEvent } from "react";
import { BrandMark } from "./brand-mark";

type ThreadStyle = CSSProperties & {
  "--pointer-x"?: string;
  "--pointer-y"?: string;
};

export function FirstLaunchIntro({ onBegin, resume }: { onBegin: () => void; resume?: { label: string; detail?: string } | null }) {
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const threadStyle: ThreadStyle = {
    "--pointer-x": `${pointer.x}px`,
    "--pointer-y": `${pointer.y}px`,
  };

  function followPointer(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "touch" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setPointer({
      x: ((event.clientX - bounds.left) / bounds.width - 0.5) * 16,
      y: ((event.clientY - bounds.top) / bounds.height - 0.5) * 10,
    });
  }

  function releasePointer() {
    setPointer({ x: 0, y: 0 });
  }

  return (
    <main className="app-shell intro-shell">
      <section
        className="intro-stage"
        aria-labelledby="intro-title"
        onPointerMove={followPointer}
        onPointerLeave={releasePointer}
        style={threadStyle}
      >
        <div className="intro-copy">
          <div className="intro-mark">
            <svg className="intro-thread-art" viewBox="0 0 1200 500" role="presentation" aria-hidden="true">
              <defs>
                <linearGradient id="intro-thread-fade" x1="0" y1="0" x2="1" y2="0">
                  <stop className="intro-thread-stop" offset="0%" />
                  <stop className="intro-thread-stop" offset="24%" />
                  <stop className="intro-thread-stop-transparent" offset="42%" />
                  <stop className="intro-thread-stop-transparent" offset="58%" />
                  <stop className="intro-thread-stop" offset="76%" />
                  <stop className="intro-thread-stop" offset="100%" />
                </linearGradient>
              </defs>
              <path className="intro-thread-single" d="M78 250 C320 250 424 250 600 250 C776 250 880 250 1122 250" />
              <g className="intro-strands">
                <path className="intro-strand intro-strand-one" d="M148 102 C300 102 350 190 455 219 C535 241 665 241 745 219 C850 190 900 102 1052 102" />
                <path className="intro-strand intro-strand-two" d="M104 250 C288 250 352 250 458 250 C548 250 652 250 742 250 C848 250 912 250 1096 250" />
                <path className="intro-strand intro-strand-three" d="M148 398 C300 398 350 310 455 281 C535 259 665 259 745 281 C850 310 900 398 1052 398" />
                <path className="intro-strand intro-strand-four" d="M600 286 C600 330 600 365 600 454" />
              </g>
              <g className="intro-language-fragments">
                <text x="136" y="94" textAnchor="end">관계</text>
                <text x="1064" y="94">이해</text>
                <text className="intro-fragment-italic" x="114" y="258" textAnchor="end">quan hệ</text>
                <text className="intro-fragment-italic" x="1086" y="258">thấu hiểu</text>
                <text className="intro-fragment-italic" x="136" y="190" textAnchor="end">relación</text>
                <text className="intro-fragment-italic" x="1064" y="190">comprensión</text>
                <text x="400" y="32" textAnchor="middle">명령</text>
                <text className="intro-fragment-italic" x="600" y="32" textAnchor="middle">mệnh lệnh</text>
                <text className="intro-fragment-italic" x="800" y="32" textAnchor="middle">imperativo</text>
              </g>
            </svg>
            <div className="intro-mobile-fragments" aria-hidden="true">
              <div className="intro-mobile-command-row"><span>명령</span><span>mệnh lệnh</span><span>imperativo</span></div>
              <span className="intro-mobile-fragment intro-mobile-top-left">관계</span>
              <span className="intro-mobile-fragment intro-mobile-top-right">이해</span>
              <span className="intro-mobile-fragment intro-mobile-middle-left">quan hệ</span>
              <span className="intro-mobile-fragment intro-mobile-middle-right">thấu hiểu</span>
              <span className="intro-mobile-fragment intro-mobile-bottom-left">relación</span>
              <span className="intro-mobile-fragment intro-mobile-bottom-right">comprensión</span>
            </div>
            <h1 id="intro-title"><BrandMark className="intro-brand-symbol" /><span>Nuevo Flow</span></h1>
          </div>
          <p className="intro-title-line">The Language Stacking App</p>
          <p className="intro-invitation">{resume ? resume.detail || "Pick up where you left off." : "Build on your native language. Find your rhythm in others."}</p>
          <button className="primary-action intro-begin" onClick={onBegin}>{resume?.label || "Begin"} <span aria-hidden="true">→</span></button>
          <nav className="intro-information-links" aria-label="App information"><a href="/privacy">Privacy</a><a href="/support">Support</a></nav>
        </div>
      </section>
    </main>
  );
}
