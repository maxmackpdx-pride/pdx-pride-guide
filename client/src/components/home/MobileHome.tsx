import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { prefersStillMotion } from "@/lib/motion";
import { PortlandMetroGlobe } from "@/components/ui/portland-metro-globe";
import MobileLip from "./MobileLip";
import MobileWorldDock from "./MobileWorldDock";
import WorldTour from "./WorldTour";
import { worlds } from "./WorldSlider2";
import { useHomeDrawer } from "./useHomeEventz";
import DiscoveryLinks from "./DiscoveryLinks";
import "./MobileHome.css";

const EventzDrawer = lazy(() => import("../events/GuestEventzDrawer"));
const PlacezDrawer = lazy(() => import("@/pages/PlacezBrowse"));

const MobileHubBody = lazy(() => import("./MobileHubBody"));
type Stop = "peek" | "half" | "full";
type Tab = "hub" | "deck";

function HomeGlobe({ paused, counts, discovery }: { paused: boolean; counts: ReactNode; discovery: boolean }) {
  const mark = <img src="/brand/family/zaylist-primary.svg" alt="Zaylist" width="2393" height="824" />;
  const { calmMode } = useTheme();
  const [still, setStill] = useState(prefersStillMotion);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(prefersStillMotion());
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return (
    <div className="mobile-home__stage" inert={paused}>
      <div className="mobile-home__globe">
        <PortlandMetroGlobe active={!paused} still={calmMode || still} backdrop />
        <h1>{discovery ? <Link href="/" aria-label="Return to Zaylist home">{mark}</Link> : mark}</h1>
        <p>Not your daddies Craigslist</p>
        <small>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a></small>
      </div>
      {counts}
    </div>
  );
}

export default function MobileHome({ counts }: { counts: ReactNode }) {
  const { user, loading } = useAuth();
  const { drawer, discovery, initialType, closeDrawer } = useHomeDrawer();
  const drawerIndex = worlds.findIndex(([id]) => id === drawer);
  const [homeStop, setHomeStop] = useState<Stop>("peek");
  const [drawerStop, setDrawerStop] = useState<Stop>("full");
  const stop = drawer ? drawerStop : homeStop;
  const [pulling, setPulling] = useState(false);
  const [tab, setTab] = useState<Tab>("hub");
  const [world, setWorld] = useState(0);
  const [joinRequest, setJoinRequest] = useState(0);
  const sheet = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; top: number; max: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    body.current?.scrollTo(0, 0);
    if (drawer) {
      setWorld(drawerIndex);
      setDrawerStop("full");
      body.current?.focus({ preventScroll: true });
    }
  }, [drawerIndex, drawer, initialType]);

  function setStop(next: Stop) {
    if (drawer && next !== "peek") setDrawerStop(next);
    else {
      if (drawer) closeDrawer();
      setHomeStop(next);
    }
  }
  function open(next: Tab) {
    closeDrawer();
    setTab(next);
    setHomeStop("full");
    body.current?.scrollTo(0, 0);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    const el = sheet.current;
    if (!el || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, y: event.clientY, top: el.offsetTop,
      max: el.offsetTop + el.clientHeight - event.currentTarget.parentElement!.offsetHeight - 4, moved: false };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    const el = sheet.current;
    if (!d || d.id !== event.pointerId || !el) return;
    const dy = event.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 5) return;
    if (!d.moved) setPulling(true);
    d.moved = true;
    el.dataset.dragging = "true";
    el.style.top = Math.max(0, Math.min(d.max, d.top + dy)) + "px";
  }
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    const el = sheet.current;
    if (!d || !el || d.id !== event.pointerId) return;
    drag.current = null;
    setPulling(false);
    const top = el.offsetTop;
    delete el.dataset.dragging;
    el.style.removeProperty("top");
    if (event.type === "pointercancel") return;
    if (!d.moved) {
      setStop(stop === "peek" ? "full" : "peek");
      return;
    }
    const dy = event.clientY - d.y;
    const half = el.parentElement!.clientHeight / 2;
    let next: Stop = top < half / 2 ? "full" : top < (half + d.max) / 2 ? "half" : "peek";
    if (next === stop && Math.abs(dy) > 35) {
      next = stop === "half" ? (dy < 0 ? "full" : "peek") : "half";
    }
    setStop(next);
  }
  function selectWorld(index: number) {
    setWorld(index);
    if (drawer && index !== drawerIndex) closeDrawer();
    if (!user && (stop === "peek" || drawer)) setHomeStop(stop === "peek" ? "half" : stop);
    if (stop !== "peek") body.current?.scrollTo(0, 0);
  }
  const guest = !loading && !user;
  return (
    <div className="mobile-home" data-discovery={discovery || undefined} data-no-pull-to-refresh>
      <HomeGlobe discovery={discovery} paused={stop === "full"} counts={counts} />
      {discovery && stop === "peek" && <DiscoveryLinks onHub={() => open("hub")} />}
      <section ref={sheet} className="mobile-home__sheet" data-stop={stop} aria-label={drawer ? worlds[drawerIndex][1] : guest ? "Explore Zaylist" : "Hub"}
        onKeyDown={e => { if (e.key === "Escape" && !e.defaultPrevented && e.currentTarget.contains(e.target as Node)) setStop("peek"); }}>
        <MobileLip onDeck={() => open("deck")} onHub={() => open("hub")} joinRequest={joinRequest}>
          <button className="mobile-home__grip" type="button" aria-expanded={stop !== "peek"} aria-controls="home-drawer"
            aria-label={stop === "peek" ? (guest ? "Explore worlds" : "Open Hub") : "Collapse drawer"}
            onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
            onClick={e => { if (e.detail === 0) setStop(stop === "peek" ? "full" : "peek"); }}
            onKeyDown={e => {
              if (e.key === "ArrowUp") setStop(stop === "peek" ? "half" : "full");
              if (e.key === "ArrowDown") setStop(stop === "full" ? "half" : "peek");
            }}>
            <span />Drag
          </button>
        </MobileLip>
        <div id="home-drawer" className="mobile-home__body" ref={body} tabIndex={drawer ? -1 : undefined} inert={stop === "peek"}>
          {drawer ? <Suspense fallback={<p role="status">Opening {worlds[drawerIndex][1]}…</p>}>
            {drawer === "eventz" ? <EventzDrawer /> : <PlacezDrawer embedded key={initialType} initialType={initialType} />}
          </Suspense> : (pulling || stop !== "peek") && (guest
            ? <WorldTour discovery={discovery} index={world} select={selectWorld} join={() => setJoinRequest(n => n + 1)} />
            : user && <Suspense fallback={<p role="status">Opening Hub…</p>}>
                <MobileHubBody tab={tab} onTab={open} />
              </Suspense>)}
        </div>
      </section>
      <MobileWorldDock onHub={() => { setWorld(0); open("hub"); }}
        discovery={discovery} worldIndex={drawer ? drawerIndex : world} onWorldChange={selectWorld}
        onCloseDrawer={drawer ? closeDrawer : undefined} />
    </div>
  );
}
