import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/context/ThemeContext";
import { Link } from "wouter";
import { FeedbackModal } from "../FeedbackForm";
import "../hub/HelpTopics.css";
import { usePageSeo } from "@/hooks/usePageSeo";
import "@/components/ds/tokens/about-redesign.css";
import htmlRaw from "./content.html?raw";
import "./abr.css";
import { mountAboutRedesign } from "./mount";

// The About drawer redesign, ported by copy from the Muse space build
// (~/workspace/ts-spaces/about-zaylist-drawer-redesign): content.html is the
// space page's drawer content verbatim, abr.css is its stylesheet scoped
// under .abr, mount.ts is its content script root-scoped. Only mechanics
// were adapted (asset base, scroll element, unmount teardown).
const BASE = import.meta.env.BASE_URL + "about-redesign/";
const HTML = htmlRaw.replaceAll("@@ABR@@", BASE);

export default function AboutRedesign() {
  usePageSeo(
    "About Zaylist | Queer Portland, connected",
    "From Portland’s first community Pride Guide to what Zaylist is building next.",
  );
  const { calmMode, toggleCalmMode } = useTheme();
  const [feedback, setFeedback] = useState(false);
  const origin = { fromAbout: true, fromDrawer: true };
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const scroller =
      root.closest<HTMLElement>(".mobile-home__body") ?? root;
    return mountAboutRedesign(root, scroller, BASE);
  }, []);
  return (
    <>
      <details className="hub-about-topics">
        <summary>Help and support</summary>
        <nav aria-label="Help and support">
          <Link state={origin} href="/hub/help">Help with accounts and posting</Link>
          <Link state={origin} href="/contact">Contact</Link>
          <Link state={origin} href="/access">Access and safety</Link>
          <Link state={origin} href="/legal">Legal</Link>
          <button type="button" onClick={() => setFeedback(true)}>Send feedback</button>
          <Link state={origin} href="/hub/help?topic=support">Support Zaylist</Link>
          <button type="button" onClick={toggleCalmMode} aria-pressed={calmMode}>Calm mode {calmMode ? "on" : "off"}</button>
        </nav>
        {feedback && <FeedbackModal onClose={() => setFeedback(false)} />}
      </details>
      <div className="abr" ref={ref} dangerouslySetInnerHTML={{ __html: HTML }} />
    </>
  );
}
