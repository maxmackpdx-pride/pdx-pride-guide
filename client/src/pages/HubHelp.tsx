import {useState} from "react";
import { Link, useLocation, useSearch } from "wouter";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import { usePageSeo } from "@/hooks/usePageSeo";
import { useTheme } from "@/context/ThemeContext";
import AuthModal from "@/components/AuthModal";
import TipSupport from "@/components/TipSupport";
import "../components/hub/HelpTopics.css";

export default function HubHelp({ embedded = false }: { embedded?: boolean }) {
  const [, navigate] = useLocation();
  const [shortOpen, setShortOpen] = useState(false);
  const support = new URLSearchParams(useSearch()).get("topic") === "support";
  const [recover, setRecover] = useState(false);
  const { calmMode, toggleCalmMode } = useTheme();
  usePageSeo(support ? "Support Zaylist" : "Help | Zaylist",
    "Get help with signing in, posting, reporting and running a guest list.");
  if (support) return <article className="hub-help" data-help="support">
    <h1>Support Zaylist</h1>
    <p>Tips are optional. Choose a service to open it and review the amount there.</p>
    <TipSupport variant="compact" />
    {!window.history.state?.fromAbout && <Link href="/about" className="hub-help-action">About Zaylist</Link>}
  </article>;
  return <article className="hub-help">
    <section className="hub-help-topics" aria-labelledby="help-heading">
      <h1 id="help-heading">How can we help?</h1>
      <details>
        <summary>Sign in or recover an account</summary>
        <p>Log in with your username or email. If you forgot your password, request a reset link at the email you signed up with.</p>
        <button className="hub-help-action" type="button" onClick={() => setRecover(true)}>Account help</button>
      </details>
      <details>
        <summary>Post or update a listing</summary>
        <p>Start in the world where your post belongs. To make a change, open Manage in Hub and choose My Posts or My Listings.</p>
        <Link className="hub-help-action" href="/b?drawer=hub&tab=manage">Open Manage</Link>
      </details>
      <details>
        <summary>Report a problem</summary>
        <p>Use Report on the profile or post when it’s available. For a listing correction, include the public link and what needs to change.</p>
        <Link className="hub-help-action" state={{ fromDrawer: true }} href="/contact">Contact Zaylist</Link>
      </details>
      <details>
        <summary>Access and safety</summary>
        <p>Calm mode reduces motion and effects on this device.</p>
        <button type="button" className="hub-help-action" aria-pressed={calmMode} onClick={toggleCalmMode}>
          Calm mode {calmMode ? "on" : "off"}
        </button>
        <Link className="hub-help-action" state={{ fromDrawer: true }} href="/access">Access and safety</Link>
      </details>
      <Link className="hub-help-action" href="/b?drawer=hub">Return to Hub</Link>
    </section>
    {recover && <AuthModal defaultTab="forgot" onClose={() => setRecover(false)} />}
    <h2 id="guide">How to use your Zay’list</h2>
    <section className="hub-help-guide" aria-label="Walkthrough">
      <details>
      <summary>Earlier walkthrough and illustrated guide</summary>
      <p className="hub-help-note">These training examples use an earlier layout. For the current steps, see the instructions below.</p>
      <video controls playsInline preload="none" width="960" height="720" style={{width:"100%",height:"auto",background:"var(--surface-card)",display:"block"}} aria-label="How to use your Zay’list" poster="/brand/zaylist-logo-alpha.png">
        <source src="/guides/zaylist-walkthrough.mp4" type="video/mp4" />
        <track default kind="captions" srcLang="en" label="English" src="/guides/zaylist-walkthrough.vtt" />
      </video>
      <div className="hub-help-row"><a href="/guides/zaylist-night-guide.pdf" className="hub-help-action" download>Download the illustrated guide</a></div>
      </details>
    </section>
    <section className="hub-help-guide"><h2>Run your list</h2>
      <p>Open <strong>Working the night</strong> in your hub and select your event. <strong>View live card</strong> opens the public flyer. The card body opens your host tools.</p>
      <p>Expand <strong>Night in numbers</strong> for follows, RSVPs and door activity. Scroll to <strong>Zay’list</strong> to see pending, accepted and arrived guests. Your event role determines which list, team and message controls appear.</p>
    </section>
    <section className="hub-help-guide"><h2>Use a guest spot</h2>
      <p>Open <strong>Guest spots &amp; passes</strong> in your hub. Accept to join the list and open your QR pass. Decline to return the spot, or choose <strong>Gift this spot</strong> to transfer it.</p>
      <p>Use <strong>View pass</strong> to open the QR again and <strong>Download PDF</strong> to carry a copy. Gifting or regenerating a pass replaces its code.</p>
    </section>
    <section className="hub-help-guide"><h2>Work the door and bar</h2>
      <p>Open <strong>Event Mode</strong> for your event. In <strong>Door check-in</strong>, scan the pass or enter its code. The result confirms the guest’s arrival. A repeat scan shows the earlier check-in.</p>
      <p>Select <strong>Bar service</strong> and check the pass to see available offers. Tap the named drink or discount to redeem it. The confirmation shows how many uses remain.</p>
    </section>
    <details className="hub-help-guide" onToggle={event => setShortOpen(event.currentTarget.open)}>
      <summary>Watch the Portland short · Where to tonight?</summary>
      {shortOpen && <video controls playsInline preload="none" width="576" height="1024"
        style={{ width: "min(100%, 24rem)", height: "auto", display: "block", margin: "1rem auto" }}
        poster="/guides/zaylist-portland-cover.jpg" aria-label="Where to tonight? A 32-second tour of Zaylist">
        <source src="/guides/zaylist-portland.mp4" type="video/mp4" />
        <track kind="captions" default srcLang="en" label="English" src="/guides/zaylist-portland.vtt" />
      </video>}
    </details>
    {embedded
      ? <button type="button" className="hub-help-action" onClick={() => closeDrawerDestination(navigate, "/b?drawer=hub")}>Open your hub</button>
      : <a className="hub-help-action" href="/hub">Open your hub</a>}
  </article>;
}
