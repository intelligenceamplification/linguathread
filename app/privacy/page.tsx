import Link from "next/link";
import { BrandLogo } from "../brand-mark";
import { LearnerDataControls } from "./learner-data-controls";

export const metadata = { title: "Privacy · Nuevo Flow" };
export default function Privacy() {
 return <main className="information-page">
  <header><Link href="/" aria-label="Return to Nuevo Flow"><BrandLogo /></Link><Link href="/">Return to learning →</Link></header>
  <article><p className="eyebrow">Nuevo Flow · Data and privacy</p><h1>Privacy.</h1>
  <p className="information-lead">Your learning belongs to you.</p>
  <h2>What stays on your device</h2><p>Language choices, lesson position, written responses in progress, review history, writing practice, appearance and playback preferences are stored in this browser or app installation. The iPhone app also stores a limited cache of approved recordings and a copy of course content.</p>
  <h2>What may be saved online</h2><p>When the hosted database is available, Nuevo Flow creates an anonymous installation session and saves language settings, lesson completions and practice results, including lesson, language, correctness and time. It does not require an email or account to study. The service uses this information to maintain the installation’s learning history. A secure session cookie identifies that installation. Cross-device account recovery is not enabled.</p>
  <h2>Audio and Live Practice</h2><p>Course audio consists of recorded examples. Listening and speaking self-comparison do not record your microphone. Live Practice is optional: it prepares lesson context for copying into ChatGPT. If you connect the separate personal-practice integration, it also synchronizes lesson context to that connection. ChatGPT is an external service with its own privacy terms; you decide whether to send the context or enable Voice there.</p>
  <h2>Hosting and retention</h2><p>The web runtime and approved audio are served by Vercel; curriculum content comes from GitHub. Where database storage is enabled, installation records are stored in the configured hosted database. Hosting providers may process ordinary connection and diagnostic information. Nuevo Flow does not include advertising trackers or sell your learning records. Installation records remain until deleted; the device’s cache may be cleared by the operating system. Support requests are handled separately.</p>
  <h2>Your choices</h2><p>Study without connecting ChatGPT. Clearing app or site data can remove local progress permanently; uninstalling the app is not a way to guarantee deletion of server records. There is no verified account recovery after reinstall. To erase learning records for this installation, use the control below while its session is available. For records you cannot access, contact support so ownership can be verified without sending your session token.</p>
  <LearnerDataControls />
  <p><Link href="/support">Contact support</Link> for questions or requests about your data. Nuevo Flow is created by Desmond Wood.</p></article>
 </main>
}
