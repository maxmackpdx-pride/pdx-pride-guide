import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type CSSProperties } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { prefersStillMotion } from "@/lib/motion";
import { PortlandMetroGlobe } from "@/components/ui/portland-metro-globe";
import { HandwritingText } from "@/components/ui/handwriting-text";
import MobileLip from "./MobileLip";
import MobileWorldDock from "./MobileWorldDock";
import WorldTour from "./WorldTour";
import { WorldSlider2, worlds, type WorldPreview } from "./WorldSlider2";
import { useWorldSwipe } from "./useWorldSwipe";
import { edgeStart, onTouchAbort, touchBusy } from "@/lib/touchSafety";
import { sharedMapRoomHref, mapContentQuery } from "../demo-b/fullMap";
import { useHomeDrawer } from "./useHomeEventz";
import { useInboxHostRef } from "@/context/InboxSheetContext";
import { settle, type Stop, type Travel } from "../demo-b/sheetMotion";
import { roomPath, type DiscoveryRoom } from "@shared/discoveryRooms";
import "./MobileHome.css";
import "../demo-b/WorldShell.css";
import "../catalog/catalog-shell.css";

const EventzDrawer = lazy(() => import("../events/GuestEventzDrawer"));
const PlacezDrawer = lazy(() => import("@/pages/PlacezBrowse"));

const MobileHubBody = lazy(() => import("./MobileHubBody"));
const BuilderHost = lazy(() => import("../demo-b/BuilderHost"));
const WorldBody = lazy(() => import("../demo-b/WorldBody"));
const WorldMap = lazy(() => import("../demo-b/WorldMap"));
const colors: Record<DiscoveryRoom, string> = {
  hub: "--room-hub", placez: "--placez-label", afterz: "--room-afterz", outzide: "--room-outz",
  zaydark: "--room-zaydark", mizzed: "--room-mizzed", ridez: "--neon-orange", houz: "--room-hauz",
  needz: "--green-acid", gigz: "--room-gigz-ink", boardz: "--room-glitz", scenez: "--neon-cyan", eventz: "--room-eventz",
};
function lipStyle(index: number) {
  const tint = (step: number) => "var(" + colors[worlds[(index + step + worlds.length) % worlds.length][0]] + ")";
  return { "--world-last": tint(-1), "--world-ink": tint(0), "--world-next": tint(1) } as CSSProperties;
}
function entry(room: DiscoveryRoom | null): Stop {
  return room === "boardz" ? "full" : "half";
}
type Tab = "hub" | "deck" | "updates" | "mizzed" | "manage" | "schedule";

function HomeGlobe({ paused, discovery, hub }: { paused: boolean; discovery: boolean; hub: boolean }) {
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
        <div className="mobile-home__globe-brand" data-hub={hub || undefined}>
          <h1>{discovery ? <Link href="/" aria-label="Return to Zaylist home">{mark}</Link> : mark}</h1>
          <p><HandwritingText text="Not your daddy's Craigslist." animate={false} height="1.35em" /></p>
        </div>
        <small>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a></small>
      </div>
    </div>
  );
}

type Props = {
  mapRoom?: Exclude<DiscoveryRoom, "hub">;
  mapDrawerOpen?: boolean;
  onMapDrawerOpenChange?: (open: boolean) => void;
  pageRoom?: DiscoveryRoom;
  children?: ReactNode;
};

export default function MobileHome({ mapRoom, mapDrawerOpen, onMapDrawerOpenChange, pageRoom, children }: Props) {
  const inboxHost = useInboxHostRef();
  const { user, loading } = useAuth();
  const [path, navigate] = useLocation();
  const { drawer: homeDrawer, discovery: homeDiscovery, builder, closeBuilder, initialType, closeDrawer, openRoom, query } = useHomeDrawer(pageRoom);
  const discovery = homeDiscovery || !!mapRoom;
  const requested = mapRoom ?? homeDrawer;
  // Keep old Mizzed post and builder URLs working, including guest and map links.
  const memberMizzed = requested === "mizzed" && user && !mapRoom;
  const drawer = requested === "hub" || memberMizzed ? null : requested;
  const hubTab = memberMizzed ? "mizzed" : requested === "hub" ? new URLSearchParams(query).get("tab") : null;
  const detail = pageRoom || path.startsWith("/directory/") || path.startsWith("/events/") ||
    (!mapRoom && (new URLSearchParams(query).has("place") || new URLSearchParams(query).has("event")));
  const content = new URLSearchParams(mapRoom ? mapContentQuery(query) : query);
  if (drawer === "needz") {
    // Food Finder removes legacy ZIP prefills from the URL without discarding its live form.
    for (const key of ["door", "resource", "resourcePin", "community", "find", "zip"]) content.delete(key);
  }
  const drawerIndex = drawer === "mizzed" ? 0 : worlds.findIndex(([id]) => id === drawer);
  const guest = !loading && !user;
  const guestTour = guest && !pageRoom && !mapRoom && !drawer;
  const homeEntry: Stop = pageRoom || hubTab==="schedule" || hubTab==="manage" || hubTab==="mizzed" ? "full" : "half";
  const drawerEntry: Stop = detail ? "full" : mapRoom ? "half" : entry(drawer);
  function swipeEntry(): Stop | undefined {
    const swipe = window.history.state?.worldSwipe as { url: string; stop: Stop } | undefined;
    return swipe?.url === path + (query ? "?" + query : "") ? swipe.stop : undefined;
  }
  const welcomeSet = useRef(false);
  const [gripHint, setGripHint] = useState(false);
  const [homeStop, setHomeStop] = useState<Stop>(() => requested === "hub" ? swipeEntry() ?? homeEntry : "peek");
  const [drawerStop, setDrawerStop] = useState<Stop>(() => swipeEntry() ?? drawerEntry);
  const stop = mapRoom && mapDrawerOpen === false ? "peek" : drawer ? drawerStop : homeStop;
  const [pulling, setPulling] = useState(false);
  const [tab, setTab] = useState<Tab>("hub");
  const [world, setWorld] = useState(0);
  const [hubVisit, setHubVisit] = useState(0);
  const [joinRequest, setJoinRequest] = useState(0);
  const sheet = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<(Travel & { min: number; x: number }) | null>(null);
  const previewWheel = useRef<WorldPreview | null>(null);
  const [previewState, setPreviewState] = useState<{ index: number; moved: boolean } | null>(null);
  const scrub = previewState?.index ?? null;
  const selected = drawer ? drawerIndex : world;

  useLayoutEffect(() => {
    if (loading || welcomeSet.current) return;
    welcomeSet.current = true;
    if (guestTour && discovery && path === "/" && !requested && !builder) {
      setHomeStop("half");
      try {
        if (!sessionStorage.getItem("zaylist:welcome-grip")) {
          sessionStorage.setItem("zaylist:welcome-grip", "1");
          setGripHint(true);
        }
      } catch { setGripHint(true); }
    }
  }, [loading, guestTour, discovery, path, requested, builder]);

  useLayoutEffect(() => {
    if (builder) return;
    body.current?.scrollTo(0, 0);
    if (drawer) {
      setWorld(drawerIndex);
      setDrawerStop(swipeEntry() ?? drawerEntry);
      // A detail dialog may already have focused itself in a child layout
      // effect. Moving focus back to its drawer would dismiss it on WebKit.
      if (!body.current?.contains(document.activeElement)) body.current?.focus({ preventScroll: true });
    } else if (requested === "hub" || memberMizzed) {
      setWorld(0);
      setTab(hubTab === "schedule" || hubTab === "deck" || hubTab === "updates" || hubTab === "manage" || hubTab === "mizzed" ? hubTab : "hub");
      // The router can remount the drawer between tabs. Use its per-entry
      // height when present, leaving cold links on their normal landing.
      setHomeStop(swipeEntry() ?? homeEntry);
    }
  }, [drawerIndex, drawer, requested, initialType, builder, hubTab, drawerEntry, homeEntry, mapRoom, pageRoom]);

  function setStop(next: Stop) {
    setGripHint(false);
    if (next === "header") body.current?.scrollTo(0, 0);
    if (mapRoom) {
      onMapDrawerOpenChange?.(next !== "peek");
      if (next !== "peek" || !onMapDrawerOpenChange) setDrawerStop(next);
      return;
    }
    if (drawer) setDrawerStop(next);
    else setHomeStop(next);
  }
  function open(next: Tab, reset = true, swipeStop?: Stop) {
    const params = new URLSearchParams({ tab: next });
    if (mapRoom) {
      const url = roomPath("hub", params);
      navigate(url, { state: { fromDrawer: true, worldSwipe: swipeStop ? { url, stop: swipeStop } : undefined } });
      return;
    }
    // Leave the collapsed source untouched while opening a new Hub visit.
    if (!requested) return openRoom("hub", params, undefined, swipeStop);
    if (reset) setHubVisit(n => n + 1);
    setWorld(0);
    openRoom("hub", params, undefined, swipeStop);
    setTab(next);
    if (swipeStop || drawer || stop === "peek") setHomeStop(swipeStop ?? homeEntry);
    body.current?.scrollTo(0, 0);
  }

  function cancelGrip() {
    if (!drag.current) return;
    drag.current = null;
    setPulling(false);
    sheet.current?.removeAttribute("data-dragging");
    sheet.current?.style.removeProperty("top");
  }
  useEffect(() => onTouchAbort(cancelGrip), []);

  function start(event: PointerEvent<HTMLButtonElement>) {
    const el = sheet.current;
    if (!el || !event.isPrimary || event.button !== 0 || touchBusy() ||
      (event.pointerType === "touch" && edgeStart(event.clientX))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, top: el.offsetTop,
      min: parseFloat(getComputedStyle(el).getPropertyValue("--rim-clearance")),
      max: el.offsetTop + el.clientHeight - event.currentTarget.parentElement!.offsetHeight - event.currentTarget.parentElement!.offsetTop - 4,
      lastTime: event.timeStamp, lastY: event.clientY, speed: 0, moved: false };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    const el = sheet.current;
    if (!d || d.id !== event.pointerId || !el) return;
    const dy = event.clientY - d.y;
    if (!d.moved) {
      const dx = Math.abs(event.clientX - d.x);
      if (Math.max(dx, Math.abs(dy)) < 8) return;
      if (Math.abs(dy) < 2 * dx) {
        cancelGrip();
        return;
      }
    }
    if (!d.moved) setPulling(true);
    d.moved = true;
    if (event.timeStamp > d.lastTime) d.speed = (event.clientY - d.lastY) / (event.timeStamp - d.lastTime);
    d.lastTime = event.timeStamp;
    d.lastY = event.clientY;
    el.dataset.dragging = "true";
    el.style.top = Math.max(d.min, Math.min(d.max, d.top + dy)) + "px";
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
    if (event.type !== "pointerup" || touchBusy()) return;
    const dx = Math.abs(event.clientX - d.x);
    const dy = event.clientY - d.y;
    if (Math.max(dx, Math.abs(dy)) >= 8 && Math.abs(dy) < 2 * dx) return;
    if (!d.moved) {
      setStop(stop === "peek" ? (drawer ? drawerEntry : homeEntry) : "peek");
      return;
    }
    if (discovery && drawer) {
      const art = body.current?.querySelector<HTMLImageElement>('img[src^="/brand/tour/"]');
      const header = art ? art.offsetHeight + 14 : 0;
      el.parentElement!.style.setProperty("--b-header", header + "px");
      setStop(settle(d, top, el.parentElement!.clientHeight, header, event.timeStamp));
      return;
    }
    const half = el.parentElement!.clientHeight / 2;
    let next: Stop = top < half / 2 ? "full" : top < (half + d.max) / 2 ? "half" : "peek";
    if (next === stop && Math.abs(dy) > 35) {
      next = stop === "half" ? (dy < 0 ? "full" : "peek") : "half";
    }
    setStop(next);
  }
  function selectWorld(index: number) {
    setWorld(index);
    if (stop !== "peek") body.current?.scrollTo(0, 0);
  }
  const touring = guest && !pageRoom && !drawer && stop !== "peek";
  function choose(index: number) {
    if (touring) return selectWorld(index);
    openWorld(index, stop === "peek" ? undefined : stop);
  }
  // The dialog and the slide's Open action enter a room, even when its
  // preview is already selected. Only next/previous and swipes browse slides.
  function openWorld(index: number, swipeStop?: Stop) {
    const room = worlds[index][0];
    if (room === "hub") return open("hub", true, swipeStop);
    if (mapRoom) {
      if (mapRoom !== room) {
        const url = sharedMapRoomHref(room);
        window.history.pushState({
          ...window.history.state,
          worldSwipe: swipeStop ? { url, stop: swipeStop } : undefined,
        }, "", url);
        window.dispatchEvent(new PopStateEvent("popstate", {state:window.history.state}));
      }
      else if (stop === "peek") setStop("half");
      return;
    }
    if (room === drawer && !pageRoom) return;
    if (touring) return openRoom(room, undefined, "push");
    openRoom(room, undefined, undefined, swipeStop);
  }
  const closeRoom = () => {
    if (mapRoom) return setStop("peek");
    if (user) { setWorld(0); setHomeStop("peek"); }
    closeDrawer();
  };
  const swipe = useWorldSwipe({
    // Mizzed has a route, but lives inside Hub and has no wheel position.
    count: worlds.length,
    index: selected, select: choose, cancelGrip,
    worldControls: true, hold: stop !== "peek",
    onScrub: (index, origin) => setPreviewState(prev => index === null ? null : {
      index, moved: index !== origin || !!prev?.moved,
    }),
    preview: offset => previewWheel.current?.(offset),
  });
  if (builder) return <Suspense fallback={<p role="status">Opening form…</p>}>
    <BuilderHost key={builder + ":" + (user?.id ?? (loading ? "loading" : "guest"))}
      builder={builder} onClose={closeBuilder} />
  </Suspense>;
  const preview = !mapRoom && discovery && drawer && (stop !== "full" || pulling);
  return (
    <div ref={inboxHost} className="mobile-home" data-discovery={discovery || undefined} data-full-map={mapRoom} data-no-pull-to-refresh
      data-guest={discovery && guest || undefined}
      data-page-room={pageRoom}
      data-tour={!pageRoom && discovery && guest && !drawer && stop !== "peek" || undefined}
      {...swipe}
      data-room={discovery ? worlds[selected][0] : undefined} data-scrubbing={scrub !== null || undefined}
      style={lipStyle(scrub ?? selected)}>
      {preview && <Suspense fallback={null}><WorldMap key={drawer} world={drawer} /></Suspense>}
      {!mapRoom && <HomeGlobe discovery={discovery} hub={!pageRoom && !drawer && selected === 0} paused={stop === "full" || !!preview} />}
      <section ref={sheet} className="mobile-home__sheet" data-stop={stop} aria-label={drawer === "mizzed" ? "Mizzed" : drawer ? (discovery && worlds[drawerIndex][0] === "boardz" ? "Glitz" : worlds[drawerIndex][1]) : !pageRoom && guest ? "Explore Zaylist" : "Hub"}
        onClickCapture={e => {
          // Expanding on focus moves the button between touch-down and click.
          if (drawer === "placez" && e.target instanceof Element && e.target.closest("#pzrFilter, .pzr-dinner button[aria-label='Dinner filters']")) setDrawerStop("full");
        }}
        onFocusCapture={e => {
          if (discovery && drawer === "placez" && e.target.id === "pzSearch") {
            setDrawerStop("full");
          }
        }}
        onKeyDown={e => { if (e.key === "Escape" && !e.defaultPrevented && e.currentTarget.contains(e.target as Node)) setStop("peek"); }}>
        <div className="mobile-home__band" data-world-control>
          <WorldSlider2 rim onHub={() => { setWorld(0); open("hub"); }}
            discovery={discovery} worldIndex={selected} onWorldChange={choose}
            previewWheel={previewWheel}
            onOpenWorld={() => openWorld(selected)}
            onCloseDrawer={(drawer || pageRoom) && stop !== "peek" ? closeRoom : undefined} />
        </div>
        <div className="mobile-home__shade" aria-hidden />
        {scrub !== null && <div className="mobile-home__destination" role="status">
          <strong>{discovery && worlds[scrub][0] === "boardz" ? "Glitz" : worlds[scrub][1]}</strong>
          <span>{scrub !== selected ? "Release to switch" : previewState?.moved ? "Release to stay" : "Slide to choose"}</span>
        </div>}
        <MobileLip onDeck={() => open("deck")} onHub={() => open("hub")} joinRequest={joinRequest}>
          <button className="mobile-home__grip" data-grip-lift={gripHint && guestTour && stop === "half" || undefined} type="button" aria-expanded={stop !== "peek"} aria-controls="home-drawer"
            aria-label={stop === "peek" && mapRoom ? "Open " + (discovery && worlds[drawerIndex][0] === "boardz" ? "Glitz" : worlds[drawerIndex][1]) + " drawer" : stop === "peek" ? (guest ? "Explore worlds" : "Open Hub") : "Collapse drawer"}
            onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
            onClick={e => { if (e.detail === 0) setStop(stop === "peek" ? (drawer ? drawerEntry : homeEntry) : "peek"); }}
            onKeyDown={e => {
              if (e.key === "ArrowUp") setStop(stop === "peek" ? "half" : "full");
              if (e.key === "ArrowDown") setStop(stop === "full" ? "half" : "peek");
            }}>
            <span />{guestTour && "Drag"}
          </button>
        </MobileLip>
        <div id="home-drawer" className="mobile-home__body" ref={body} tabIndex={drawer ? -1 : undefined} inert={stop === "peek"}>
          {pageRoom ? <Suspense fallback={<p role="status">Opening page…</p>}>{children}</Suspense> : drawer ? <Suspense fallback={<p role="status">Opening {drawer === "mizzed" ? "Mizzed" : (discovery && worlds[drawerIndex][0] === "boardz" ? "Glitz" : worlds[drawerIndex][1])}…</p>}>
            {drawer === "eventz" ? <EventzDrawer demoB={discovery} />
              : drawer === "placez" ? <PlacezDrawer embedded key={initialType} initialType={initialType} />
              : <WorldBody key={drawer + content.toString()} room={drawer} collapsed={stop === "header"} />}
          </Suspense> : (pulling || stop !== "peek") && (guest
            ? <WorldTour discovery={discovery} index={world} showHubLogo={stop === "full"} select={selectWorld} join={() => setJoinRequest(n => n + 1)} />
            : user && <Suspense fallback={<p role="status">Opening Hub…</p>}>
                <MobileHubBody key={hubVisit} tab={tab} onTab={(next: Tab) => open(next, false, stop === "peek" ? undefined : stop)} />
              </Suspense>)}
        </div>
      </section>
      <MobileWorldDock discovery={discovery} index={scrub ?? selected} choose={choose} openWorld={openWorld} />
    </div>
  );
}
