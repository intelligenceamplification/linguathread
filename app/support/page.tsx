import Link from "next/link";
import { BrandLogo } from "../brand-mark";
export const metadata={title:"Support · Nuevo Flow"};
export default function Support(){
 return <main className="information-page"><header><Link href="/" aria-label="Return to Nuevo Flow"><BrandLogo /></Link><Link href="/">Return to learning →</Link></header>
 <article><p className="eyebrow">Nuevo Flow · Support</p><h1>How can we help?</h1>
 <p className="information-lead">A quieter path to learning.</p>
 <h2>Course or audio unavailable</h2><p>Reconnect, then use Retry course or Retry audio. You can continue through text without recording listening credit. A cached recording does not guarantee an offline launch.</p>
 <h2>Language or teaching feedback</h2><p> Tell us which lesson, expression or writing exercise needs attention, and describe what you expected. You may include the app build and device, but do not send private session credentials.</p>
 <h2>Contact</h2><p>For technical support, language feedback or privacy requests, email Desmond Wood at <a href="mailto:desmondwood@me.com?subject=Nuevo%20Flow%20support">desmondwood@me.com</a>.</p>
 <p><Link href="/privacy">Privacy and learning records</Link></p>
 </article></main>
}
