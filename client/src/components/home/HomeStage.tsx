import { useLocation } from "wouter";
import { roomPath, discoveryRooms } from "@shared/discoveryRooms";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import HomeFlight from "@/components/home/HomeFlight";
import { useTheme } from "@/context/ThemeContext";
import { prefersStillMotion } from "@/lib/motion";
import HomeStageCard from "@/components/home/HomeStageCard";
import { HandwritingText } from "@/components/ui/handwriting-text";
import {
  useHomeStageSamples,
  type HomeStageBoardKey,
  type HomeStageCardData,
  type HomeStageSamples,
} from "@/lib/homeStageSamples";
import "./HomeStage.css";
import WorldSlider2 from "./WorldSlider2";
import { useHomeEventz } from "./useHomeEventz";

const EventsDrawer = lazy(() => import("../events/EventsDrawer"));
const EventzContent = lazy(() => import("../events/GuestEventzDrawer"));

export type { HomeStageBoardKey, HomeStageCardData, HomeStageSamples };
export { useHomeStageSamples, HomeStageCard };

const WORDMARK = "/brand/family/zaylist-primary.svg";
const IDENTITY_LINES = [
  "Find your people",
  "Share what matters",
  "Show up together",
  "You are not a product",
  "Fuck Meta",
  "Connection over content",
  "You’re not here for content",
  "Not your daddy's Craigslist.",
] as const;

type Props = {
  afterWelcome?: ReactNode;
};

export default function HomeStage({ afterWelcome }: Props) {
  const [, navigate] = useLocation();
  const { eventz, closeEventz } = useHomeEventz();
  const { calmMode } = useTheme();
  const logoRef = useRef<HTMLImageElement>(null);
  const [logoReady, setLogoReady] = useState(false);
  const [identityLine, setIdentityLine] = useState(0);
  const [stillIdentity, setStillIdentity] = useState(() => calmMode || prefersStillMotion());

  useEffect(() => {
    let cancelled = false, firstPaint = 0, secondPaint = 0;
    const afterLogo = () => {
      if (cancelled) return;
      firstPaint = requestAnimationFrame(() => {
        secondPaint = requestAnimationFrame(() => { if (!cancelled) setLogoReady(true); });
      });
    };
    // Give the real wordmark a paint before starting the map engine or poster download.
    void logoRef.current?.decode().then(afterLogo, afterLogo);
    return () => { cancelled = true; cancelAnimationFrame(firstPaint); cancelAnimationFrame(secondPaint); };
  }, []);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStillIdentity(calmMode || prefersStillMotion());
    sync();
    motion.addEventListener("change", sync);
    return () => motion.removeEventListener("change", sync);
  }, [calmMode]);

  useEffect(() => {
    if (stillIdentity) {
      setIdentityLine(0);
      return;
    }
    const timer = window.setTimeout(() => setIdentityLine(line => (line + 1) % IDENTITY_LINES.length), 4000);
    return () => window.clearTimeout(timer);
  }, [stillIdentity, identityLine]);

  return (
    <div className="home-front" id="top">
      <div className="home-front__welcome home-front__welcome--worlds">
        <HomeFlight enabled={logoReady} paused={eventz} />
        <div className="home-front__hero">
          <div className="home-front__brand-group">
            <h1 className="sr-only">Zaylist</h1>
            <span className="home-front__beta">BETA</span>
            <div className="home-front__mark">
              <div className="home-front__mark-art">
                <img ref={logoRef} className="home-front__mark-core" src={WORDMARK} alt="Zaylist" width="2393" height="824" loading="eager" decoding="sync" />
              </div>
            </div>
          </div>
          <div className="home-front__welcome-copy">
            <p className="home-front__identity-line">
              <span key={identityLine} className="home-front__identity-cycle" data-still={stillIdentity}>
                <HandwritingText
                  text={IDENTITY_LINES[identityLine]}
                  animate={!stillIdentity}
                  className="home-front__identity-script"
                  height="1.35em"
                />
              </span>
            </p>
          </div>
          <WorldSlider2 discovery initialWorld={eventz ? "eventz" : "hub"}
            onWorldChange={index => navigate(roomPath(discoveryRooms[index]))}
            onHub={() => navigate(roomPath("hub"))} />
        </div>
        {afterWelcome}
        {eventz && <Suspense fallback={<p role="status">Opening Eventz…</p>}>
          <EventsDrawer open initialSnap="full" title="Eventz" onClose={closeEventz}
            meta={<button type="button" onClick={closeEventz}>Close</button>}>
            <EventzContent />
          </EventsDrawer>
        </Suspense>}
      </div>
    </div>
  );
}
