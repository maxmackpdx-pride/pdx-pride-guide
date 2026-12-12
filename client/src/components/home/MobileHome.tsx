import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type TouchEvent, type ReactNode, type CSSProperties } from "react";
import { Link, useLocation } from "wouter";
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
import { settle, type Stop, type Travel } from "../demo-b/sheetMotion";
import { roomPath, type DiscoveryRoom } from "@shared/discoveryRooms";
import "./MobileHome.css";
import "../demo-b/WorldShell.css";

const EventzDrawer = lazy(() => import("../events/GuestEventzDrawer"));
const PlacezDrawer = lazy(() => import("@/pages/PlacezBrowse"));

const MobileHubBody = lazy(() => import("./MobileHubBody"));
const BuilderHost = lazy(() => import("../demo-b/BuilderHost"));
const WorldBody = lazy(() => import("../demo-b/WorldBody"));
const WorldMap = lazy(() => import("../demo-b/WorldMap"));
const colors: Record<DiscoveryRoom, string> = {
  hub: "--text-hi", placez: "--room-placez", afterz: "--yellow", outzide: "--room-outz",
  zaydark: "--room-zaydark", mizzed: "--room-mizzed", ridez: "--neon-orange", houz: "--room-hauz",
  needz: "--green-acid", gigz: "--room-gigz-ink", boardz: "--b-glitz", scenez: "--neon-cyan", eventz: "--room-eventz",
};
function lipStyle(index: number) {
  const tint = (step: number) => "var(" + colors[worlds[(index + step + worlds.length) % worlds.length][0]] + ")";
  return { "--world-last": tint(-1), "--world-ink": tint(0), "--world-next": tint(1) } as CSSProperties;
}
function entry(room: DiscoveryRoom | null): Stop {
  return room === "placez" || room === "ridez" || room === "zaydark" ? "half" : "full";
}
type Tab = "hub" | "deck";
type Swipe = { x: number; y: number; time: number; index: number; tourRail: boolean };

// Keep native scrolling, map panning, profile swipes and card carousels local.
// Listening passively avoids disabling vertical scroll or browser back gestures.
function worldSwipeStart(event: TouchEvent<HTMLDivElement>, index: number): Swipe | null {
  const target = event.target;
  if (event.touches.length !== 1 || !(target instanceof Element) || !event.currentTarget.contains(target) ||
    target.closest('input,textarea,select,[contenteditable],dialog,[role="dialog"],[role="slider"],.mobile-world-dock,.b-map')) return null;
  const {clientX: x, clientY: y} = event.touches[0];
  if (x < 24 || x > window.innerWidth - 24 || (window.visualViewport?.scale ?? 1) > 1) return null;
  for (let node: Element | null = target; node && node !== event.currentTarget; node = node.parentElement) {
    if (node.classList.contains("world-tour__rail")) return { x, y, time: event.timeStamp, index, tourRail: true };
    const { touchAction, overflowX } = getComputedStyle(node);
    if (touchAction === "none" || touchAction.includes("pan-y") ||
      (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(overflowX))) return null;
  }
  return { x, y, time: event.timeStamp, index, tourRail: false };
}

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

export default function MobileHome({ counts, mapRoom }: { counts: ReactNode; mapRoom?: Exclude<DiscoveryRoom, "hub"> }) {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();
  const { drawer: homeDrawer, discovery: homeDiscovery, builder, closeBuilder, initialType, closeDrawer, openRoom, query } = useHomeDrawer();
  const discovery = homeDiscovery || !!mapRoom;
  const requested = mapRoom ?? homeDrawer;
  const drawer = requested === "hub" ? null : requested;
  const hubTab = requested === "hub" ? new URLSearchParams(query).get("tab") : null;
  const drawerIndex = worlds.findIndex(([id]) => id === drawer);
  const [homeStop, setHomeStop] = useState<Stop>(requested === "hub" ? "full" : "peek");
  const [drawerStop, setDrawerStop] = useState<Stop>(entry(drawer));
  const stop = drawer ? drawerStop : homeStop;
  const [pulling, setPulling] = useState(false);
  const [tab, setTab] = useState<Tab>("hub");
  const [world, setWorld] = useState(0);
  const [hubVisit, setHubVisit] = useState(0);
  const [joinRequest, setJoinRequest] = useState(0);
  const sheet = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<Travel | null>(null);
  const swipe = useRef<Swipe | null>(null);
  const selected = drawer ? drawerIndex : world;

  useLayoutEffect(() => {
    if (builder) return;
    body.current?.scrollTo(0, 0);
    if (drawer) {
      setWorld(drawerIndex);
      setDrawerStop(mapRoom ? "half" : entry(drawer));
      body.current?.focus({ preventScroll: true });
    } else if (requested === "hub") {
      setWorld(0);
      setTab(hubTab === "deck" ? "deck" : "hub");
      setHomeStop("full");
    }
  }, [drawerIndex, drawer, requested, initialType, builder, hubTab, mapRoom]);

  function setStop(next: Stop) {
    if (next === "header") body.current?.scrollTo(0, 0);
    if (mapRoom) { setDrawerStop(next); return; }
    if (requested === "hub" && next === "peek") closeDrawer();
    if (drawer && next !== "peek") setDrawerStop(next);
    else {
      if (drawer) closeDrawer();
      setHomeStop(next);
    }
  }
  function open(next: Tab, reset = true) {
    if (mapRoom) { navigate(roomPath("hub", new URLSearchParams({tab:next}))); return; }
    closeDrawer();
    if (discovery) {
      setWorld(0);
      if (reset) setHubVisit(n => n + 1);
    }
    setTab(next);
    setHomeStop("full");
    body.current?.scrollTo(0, 0);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    const el = sheet.current;
    if (!el || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, y: event.clientY, top: el.offsetTop,
      max: el.offsetTop + el.clientHeight - event.currentTarget.parentElement!.offsetHeight - 4,
      lastTime: event.timeStamp, lastY: event.clientY, speed: 0, moved: false };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    const el = sheet.current;
    if (!d || d.id !== event.pointerId || !el) return;
    const dy = event.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 5) return;
    if (!d.moved) setPulling(true);
    d.moved = true;
    if (event.timeStamp > d.lastTime) d.speed = (event.clientY - d.lastY) / (event.timeStamp - d.lastTime);
    d.lastTime = event.timeStamp;
    d.lastY = event.clientY;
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
    if (discovery && drawer) {
      const art = body.current?.querySelector<HTMLImageElement>('img[src^="/brand/tour/"]');
      const header = art ? art.offsetHeight + 14 : 0;
      el.parentElement!.style.setProperty("--b-header", header + "px");
      setStop(settle(d, top, el.parentElement!.clientHeight, header, event.timeStamp));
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
  function choose(index: number) {
    // A wheel swipe in an open guest tour previews the next slide. From the
    // collapsed lip or an open world it lands directly in the selected room.
    if (!discovery || (guest && !drawer && stop !== "peek")) return selectWorld(index);
    if (index === 0) return open("hub");
    openRoom(worlds[index][0]);
  }
  function endSwipe(event: TouchEvent<HTMLDivElement>) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || start.index !== selected || event.defaultPrevented || event.touches.length || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    const duration = event.timeStamp - start.time;
    if (duration > 360 || Math.abs(dx) < Math.max(56, 2 * Math.abs(dy), duration * .45)) return;
    const next = selected - Math.sign(dx);
    const destination = (next + worlds.length) % worlds.length;
    if (!start.tourRail) return choose(destination);
    // Native snap handles adjacent slides. Wrap only once the browser has
    // released the rail, so residual momentum cannot skip a second slide.
    if (!worlds[next]) requestAnimationFrame(() => choose(destination));
  }
  if (builder) return <Suspense fallback={<p role="status">Opening form…</p>}>
    <BuilderHost key={builder + ":" + (user?.id ?? (loading ? "loading" : "guest"))}
      builder={builder} onClose={closeBuilder} />
  </Suspense>;
  const preview = !mapRoom && discovery && drawer && (stop !== "full" || pulling);
  return (
    <div className="mobile-home" data-discovery={discovery || undefined} data-full-map={mapRoom} data-no-pull-to-refresh
      data-guest={discovery && guest || undefined}
      data-tour={discovery && guest && !drawer && stop !== "peek" || undefined}
      onTouchStart={discovery && !mapRoom ? event => { swipe.current = worldSwipeStart(event, selected); } : undefined}
      onTouchEnd={discovery && !mapRoom ? endSwipe : undefined}
      onTouchCancel={discovery ? () => { swipe.current = null; } : undefined}
      data-room={discovery ? worlds[selected][0] : undefined} style={discovery ? lipStyle(selected) : undefined}>
      {preview && <Suspense fallback={null}><WorldMap key={drawer} world={drawer} /></Suspense>}
      {!mapRoom && <HomeGlobe discovery={discovery} paused={stop === "full" || !!preview} counts={counts} />}
      {!mapRoom && discovery && stop === "peek" && <DiscoveryLinks onHub={() => open("hub")} />}
      <section ref={sheet} className="mobile-home__sheet" data-stop={stop} aria-label={drawer ? worlds[drawerIndex][1] : guest ? "Explore Zaylist" : "Hub"}
        onFocusCapture={e => {
          if (discovery && drawer === "placez" && (e.target.id === "pzSearch" || e.target.id === "pzrFilter")) {
            setDrawerStop("full");
          }
        }}
        onKeyDown={e => { if (e.key === "Escape" && !e.defaultPrevented && e.currentTarget.contains(e.target as Node)) setStop("peek"); }}>
        <MobileLip onDeck={() => open("deck")} onHub={() => open("hub")} joinRequest={joinRequest}>
          <button className="mobile-home__grip" type="button" aria-expanded={stop !== "peek"} aria-controls="home-drawer"
            aria-label={stop === "peek" && mapRoom ? "Open " + worlds[drawerIndex][1] + " drawer" : stop === "peek" ? (guest ? "Explore worlds" : "Open Hub") : "Collapse drawer"}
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
            {drawer === "eventz" ? <EventzDrawer demoB={discovery} />
              : drawer === "placez" ? <PlacezDrawer embedded key={initialType} initialType={initialType} />
              : <WorldBody key={drawer + query} room={drawer} collapsed={stop === "header"} />}
          </Suspense> : (pulling || stop !== "peek") && (guest
            ? <WorldTour discovery={discovery} index={world} select={selectWorld} join={() => setJoinRequest(n => n + 1)} />
            : user && <Suspense fallback={<p role="status">Opening Hub…</p>}>
                <MobileHubBody key={hubVisit} demoB={discovery} tab={tab} onTab={(next: Tab) => open(next, false)} />
              </Suspense>)}
        </div>
      </section>
      {!mapRoom && <MobileWorldDock onHub={() => { setWorld(0); open("hub"); }}
        discovery={discovery} worldIndex={selected} onWorldChange={choose}
        onCloseDrawer={drawer ? closeDrawer : undefined} />}
    </div>
  );
}
