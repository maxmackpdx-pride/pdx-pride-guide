import { InDrawer } from "../cards/CardStage";
import { lazy, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type CSSProperties } from "react";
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
import { fullMapHref, sharedMapRoomHref, mapContentQuery } from "../demo-b/fullMap";
import { ActiveDrawer } from "./DrawerHistory";
import { useHomeDrawer } from "./useHomeEventz";
import { useInboxHostRef } from "@/context/InboxSheetContext";
import { releaseTop, settle, sheetBounds, visibleHeader, type Stop, type Travel } from "../demo-b/sheetMotion";
import { roomPath, type DiscoveryRoom } from "@shared/discoveryRooms";
import "./MobileHome.css";
import "../demo-b/WorldShell.css";
import "../catalog/catalog-shell.css";

const EventzDrawer = lazy(() => import("../events/GuestEventzDrawer"));
const PlacezDrawer = lazy(() => import("@/pages/PlacezBrowse"));

const MobileHubBody = lazy(() => import("./MobileHubBody"));
const BuilderHost = lazy(() => import("../demo-b/BuilderHost"));
const WorldBody = lazy(() => import("../demo-b/WorldBody"));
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

// A native fling on a pointer-driven grip can eat the next tap in Chromium.
// Limit the non-passive listener to this button and leave pinch zoom alone.
function bindGripTouch(button: HTMLButtonElement | null) {
  if (!button) return;
  let start: Touch | undefined;
  function remember(event: TouchEvent) {
    start = event.touches.length === 1 ? event.touches[0] : undefined;
  }
  function preventFling(event: TouchEvent) {
    if (!start || !event.cancelable || event.touches.length !== 1 || touchBusy()) return;
    const finger = event.touches[0];
    if (Math.max(Math.abs(finger.clientX - start.clientX), Math.abs(finger.clientY - start.clientY)) >= 8) {
      event.preventDefault();
    }
  }
  button.addEventListener("touchstart", remember, { passive: true });
  button.addEventListener("touchmove", preventFling, { passive: false });
  return () => {
    button.removeEventListener("touchstart", remember);
    button.removeEventListener("touchmove", preventFling);
  };
}

type GripTravel = Travel & { x: number; scrolled: boolean };

function releaseGrip(el: HTMLElement, d: GripTravel, y = d.lastY) {
  const top = releaseTop(d, y);
  if (!d.moved) return top;
  // A scrolled list needs its original viewport until it settles. Keep the
  // rest of an upward pull in the transform so it can't clamp scrollTop.
  const origin = d.scrolled ? Math.max(d.top, top) : top;
  el.style.top = origin + "px";
  el.style.transform = "translate3d(0," + (top - origin) + "px,0)";
  // Commit the last finger position before restoring the snap transition.
  el.getBoundingClientRect();
  delete el.dataset.dragging;
  el.style.removeProperty("--drag-space");
  el.style.removeProperty("top");
  el.style.removeProperty("transform");
  return top;
}

function HomeGlobe({ paused, discovery, hub }: { paused: boolean; discovery: boolean; hub: boolean }) {
  // Guide bloom (brand guide v2 §03): three passes of the mark itself, so each
  // stop glows in its own color, screen blend, over the black halo (audit C001).
  const markSrc = "/brand/family/zaylist-primary.svg";
  const mark = <span className="mobile-home__mark">
    <img className="mobile-home__mark-bloom mobile-home__mark-bloom--atmos" src={markSrc} alt="" aria-hidden="true" width="2393" height="824" />
    <img className="mobile-home__mark-bloom mobile-home__mark-bloom--outer" src={markSrc} alt="" aria-hidden="true" width="2393" height="824" />
    <img className="mobile-home__mark-bloom mobile-home__mark-bloom--inner" src={markSrc} alt="" aria-hidden="true" width="2393" height="824" />
    <img className="mobile-home__mark-main" src={markSrc} alt="Zaylist" width="2393" height="824" />
  </span>;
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
  inlineMap?: boolean;
  onMapReveal?: () => void;
  mapDrawerOpen?: boolean;
  onMapDrawerOpenChange?: (open: boolean) => void;
  pageRoom?: DiscoveryRoom;
  children?: ReactNode;
};

export default function MobileHome({ mapRoom, inlineMap, onMapReveal, mapDrawerOpen, onMapDrawerOpenChange, pageRoom, children }: Props) {
  const inboxHost = useInboxHostRef();
  const { user, loading } = useAuth();
  const [path, navigate] = useLocation();
  const { drawer: homeDrawer, discovery: homeDiscovery, builder: routeBuilder, closeBuilder, initialType, closeDrawer, openRoom, query } = useHomeDrawer(pageRoom);
  // The room query returns null and the detail route omits builder.
  // Treat both as the same state so opening a card keeps the scroll position.
  const builder = routeBuilder ?? null;
  const discovery = homeDiscovery || !!mapRoom;
  const requested = mapRoom ?? homeDrawer;
  // Keep old Mizzed post and builder URLs working, including guest and map links.
  const memberMizzed = requested === "mizzed" && user && !mapRoom;
  const drawer = requested === "hub" || memberMizzed ? null : requested;
  const hubTab = memberMizzed ? "mizzed" : requested === "hub" ? new URLSearchParams(query).get("tab") : null;
  const detail = pageRoom || path.startsWith("/directory/") || path.startsWith("/events/") ||
    ((!mapRoom || inlineMap) && (new URLSearchParams(query).has("place") || new URLSearchParams(query).has("event")));
  const content = new URLSearchParams(mapRoom ? mapContentQuery(query) : query);
  if (drawer === "needz") {
    // Food Finder removes legacy ZIP prefills from the URL without discarding its live form.
    for (const key of ["door", "resource", "resourcePin", "community", "find", "zip"]) content.delete(key);
  }
  const drawerIndex = drawer === "mizzed" ? 0 : worlds.findIndex(([id]) => id === drawer);
  const guest = !loading && !user;
  const guestTour = guest && !pageRoom && !mapRoom && !drawer;
  const homeEntry: Stop = pageRoom || hubTab==="schedule" || hubTab==="manage" || hubTab==="mizzed" ? "full" : "half";
  const drawerEntry: Stop = pageRoom ? "full" : mapRoom && !inlineMap ? "half" : entry(drawer);
  function swipeEntry(): Stop | undefined {
    const swipe = window.history.state?.worldSwipe as { url: string; stop: Stop } | undefined;
    const url = query ? path + "?" + query : path;
    if (inlineMap && !detail) {
      const saved = window.history.state?.returnStop;
      if (saved === "half" || saved === "full") return saved;
    }
    return swipe?.url === url ? swipe.stop : undefined;
  }
  const active = useContext(ActiveDrawer);
  const landing = !pageRoom && (!mapRoom || inlineMap) && !builder && (path === "/" || path === "/b" || path === "/b/");
  const home = landing && !requested;
  const hubLanding = landing && requested === "hub" && (!hubTab || hubTab === "hub");
  const worldLanding = landing && !!drawer && /^drawer=[^&]+$/.test(query);
  const welcomeSet = useRef(false);
  const [gripHint, setGripHint] = useState(false);
  const [homeStop, setHomeStop] = useState<Stop>(() => requested === "hub" ? swipeEntry() ?? homeEntry : home ? "half" : "peek");
  const [drawerStop, setDrawerStop] = useState<Stop>(() => swipeEntry() ?? drawerEntry);
  const stop = mapRoom && mapDrawerOpen === false ? "peek" : drawer ? drawerStop : homeStop;
  const [pulling, setPulling] = useState(false);
  useLayoutEffect(() => {
    if (active && (pulling || stop !== "full")) onMapReveal?.();
  }, [active, pulling, stop, onMapReveal]);
  const [tab, setTab] = useState<Tab>("hub");
  const [world, setWorld] = useState(0);
  const [hubVisit, setHubVisit] = useState(0);
  const [joinRequest, setJoinRequest] = useState(0);
  const sheet = useRef<HTMLElement>(null);
  const stops = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<GripTravel | null>(null);
  const gripTap = useRef(false);
  const previewWheel = useRef<WorldPreview | null>(null);
  const [previewState, setPreviewState] = useState<{ index: number; moved: boolean } | null>(null);
  const scrub = previewState?.index ?? null;
  const selected = drawer ? drawerIndex : world;

  // A retained route can become active again without a mount. Reopen a
  // collapsed world on foreground return without disturbing detail links.
  useLayoutEffect(() => {
    if (!active || (!home && !hubLanding && !worldLanding)) return;
    function restore() {
      if (document.hidden || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      if (worldLanding) {
        onMapDrawerOpenChange?.(true);
        setDrawerStop(current => current === "peek" || current === "header" ? "half" : current);
      }
      else setHomeStop("half");
    }
    function show(event: PageTransitionEvent) {
      if (event.persisted) restore();
    }
    if (home) restore();
    window.addEventListener("pageshow", show);
    document.addEventListener("visibilitychange", restore);
    return () => {
      window.removeEventListener("pageshow", show);
      document.removeEventListener("visibilitychange", restore);
    };
  }, [active, home, hubLanding, worldLanding, onMapDrawerOpenChange]);

  useLayoutEffect(() => {
    if (loading || welcomeSet.current) return;
    welcomeSet.current = true;
    if (guestTour && discovery && path === "/" && !requested && !builder) {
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
      if (!body.current?.contains(document.activeElement) &&
          !document.activeElement?.closest('.zay-card-stage, [role="dialog"]')) {
        body.current?.focus({ preventScroll: true });
      }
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
      else if (inlineMap) setDrawerStop("half");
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
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setPulling(false);
    if (sheet.current) releaseGrip(sheet.current, d);
  }
  useEffect(() => onTouchAbort(cancelGrip), []);

  function start(event: PointerEvent<HTMLButtonElement>) {
    gripTap.current = false;
    const el = sheet.current;
    if (!el || !event.isPrimary || event.button !== 0 || touchBusy() ||
      (event.pointerType === "touch" && edgeStart(event.clientX))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, top: el.offsetTop,
      ...sheetBounds(stops.current!), scrolled: !!body.current?.scrollTop,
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
      if (d.scrolled) el.style.setProperty("--drag-space", d.top - d.min + "px");
      el.dataset.dragging = "true";
      setPulling(true);
    }
    const elapsed = event.timeStamp - d.lastTime;
    if (elapsed > 0) {
      const speed = (event.clientY - d.lastY) / elapsed;
      d.speed = d.moved && elapsed < 90 ? .6 * speed + .4 * d.speed : speed;
    }
    d.moved = true;
    d.lastTime = event.timeStamp;
    d.lastY = event.clientY;
    // Keep the content at one height throughout the drag. Only the layer moves.
    const top = Math.max(d.min, Math.min(d.max, d.top + dy));
    el.style.transform = "translate3d(0," + (top - d.min) + "px,0)";
  }
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    const el = sheet.current;
    if (!d || !el || d.id !== event.pointerId) return;
    drag.current = null;
    setPulling(false);
    const header = d.moved && drawer && discovery ? visibleHeader(body.current) : 0;
    const top = releaseGrip(el, d, event.type === "pointerup" ? event.clientY : d.lastY);
    if (event.type !== "pointerup" || touchBusy()) return;
    const dx = Math.abs(event.clientX - d.x);
    const dy = event.clientY - d.y;
    if (Math.max(dx, Math.abs(dy)) >= 8 && Math.abs(dy) < 2 * dx) return;
    if (!d.moved) {
      // A tap must not move the handle until the browser delivers its click.
      // WebKit can otherwise send it to a newly exposed button underneath.
      gripTap.current = Math.max(dx, Math.abs(dy)) < 8;
      return;
    }
    if (discovery && drawer) {
      const next = settle(d, top, header, event.timeStamp);
      if (next === "header") el.parentElement!.style.setProperty("--b-header", header + "px");
      setStop(next);
      return;
    }
    setStop(settle(d, top, 0, event.timeStamp, stop));
  }
  function selectWorld(index: number) {
    setWorld(index);
    if (stop !== "peek") body.current?.scrollTo(0, 0);
  }
  const touring = guest && !pageRoom && !drawer && stop !== "peek";
  // The dialog and the slide's Open action enter a room, even when its
  // preview is already selected. Only next/previous and swipes browse slides.
  function openWorld(index: number, swipeStop?: Stop, swiping = false) {
    const room = worlds[index][0];
    if (room === "hub") return open("hub", true, swipeStop);
    if (mapRoom) {
      if (mapRoom !== room) {
        if (stop === "peek") onMapDrawerOpenChange?.(true);
        const url = inlineMap
          ? roomPath(room).replace(/^\/b\?/, path === "/" ? "/?" : "/b?")
          : sharedMapRoomHref(room);
        // A swipe stays on this visit. Keep explicit picker choices in Back.
        const method = swiping ? "replaceState" : "pushState";
        const targetStop = swipeStop ?? (inlineMap ? stop === "full" ? "full" : "half" : undefined);
        if (inlineMap && !swiping) {
          window.history.replaceState({...window.history.state, returnStop:stop}, "");
        }
        window.history[method]({
          ...window.history.state,
          returnStop: undefined,
          worldSwipe: targetStop ? { url, stop: targetStop } : undefined,
        }, "", url);
        window.dispatchEvent(new PopStateEvent("popstate", {state:window.history.state}));
      }
      else if (stop === "peek" || stop === "header") setStop("half");
      return;
    }
    if (room === drawer && !pageRoom) {
      if (stop === "peek" || stop === "header") setStop(drawerEntry);
      return;
    }
    if (touring) return openRoom(room, undefined, "push");
    openRoom(room, undefined, undefined, swipeStop);
  }
  function choose(index: number) {
    if (touring) return selectWorld(index);
    // A logo-only stop is measured for this room. The next room may not
    // have a logo (for example, Eventz starts with its date tabs).
    const next = stop === "header" ? "half" : stop;
    openWorld(index, next === "peek" ? undefined : next, true);
  }
  const closeRoom = () => {
    if (mapRoom && !inlineMap) return setStop("peek");
    if (user) setWorld(0);
    closeDrawer();
  };
  const swipe = useWorldSwipe({
    // Mizzed has a route, but lives inside Hub and has no wheel position.
    count: worlds.length,
    index: selected, select: choose, cancelGrip,
    // Reserve multi-world hold-and-scrub for the rim. Resting a thumb
    // on room content before swiping must still move a single world.
    worldControls: true,
    onScrub: (index, origin) => setPreviewState(prev => index === null ? null : {
      index, moved: index !== origin || !!prev?.moved,
    }),
    preview: offset => previewWheel.current?.(offset),
  });
  if (builder) return <Suspense fallback={<p role="status">Opening form…</p>}>
    <BuilderHost key={builder + ":" + (user?.id ?? (loading ? "loading" : "guest"))}
      builder={builder} onClose={closeBuilder} />
  </Suspense>;
  return (
    <div ref={inboxHost} className="mobile-home" data-discovery={discovery || undefined} data-full-map={mapRoom} data-inline-map={inlineMap || undefined} data-no-pull-to-refresh
      data-guest={discovery && guest || undefined}
      data-page-room={pageRoom}
      data-tour={!pageRoom && discovery && guest && !drawer && stop !== "peek" || undefined}
      {...swipe}
      data-room={discovery ? worlds[selected][0] : undefined} data-scrubbing={scrub !== null || undefined}
      style={lipStyle(scrub ?? selected)}>
      {inlineMap && drawer === "afterz" && <Link className="catalog-afterz-cover" href={fullMapHref("afterz")} aria-label="Open Afterz map">
        <img src="/brand/tour/rev4/afterz.webp" alt="" draggable={false}/>
      </Link>}
      {!mapRoom && <HomeGlobe discovery={discovery} hub={!pageRoom && !drawer && selected === 0} paused={stop === "full"} />}
      {/* CSS supplies the actual stop positions, including short screens and invitation covers. */}
      <span className="mobile-home__stops" ref={stops} aria-hidden />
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
        onKeyDown={e => {
          if (e.key !== "Escape" || e.defaultPrevented || !(e.target instanceof Element)) return;
          // Inline modals can handle Escape on document, after this event bubbles.
          if (e.currentTarget.contains(e.target) && !e.target.closest('[role="dialog"][aria-modal="true"], dialog[open]')) setStop("peek");
        }}>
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
          <button ref={bindGripTouch} className="mobile-home__grip" data-grip-lift={gripHint && guestTour && stop === "half" || undefined} type="button" aria-expanded={stop !== "peek"} aria-controls="home-drawer"
            aria-label={stop === "peek" && drawer ? "Open " + (drawer === "mizzed" ? "Mizzed" : worlds[drawerIndex][1]) + " drawer" : stop === "peek" ? (guest ? "Explore worlds" : "Open Hub") : "Collapse drawer"}
            onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
            onClick={e => {
              if (e.detail && !gripTap.current) return;
              gripTap.current = false;
              setStop(stop === "peek" ? (drawer ? drawerEntry : homeEntry) : "peek");
            }}
            onKeyDown={e => {
              if (e.key === "ArrowUp") setStop(stop === "peek" ? "half" : "full");
              if (e.key === "ArrowDown") setStop(stop === "full" ? "half" : "peek");
            }}>
            <span />{guestTour && "Pull"}
          </button>
        </MobileLip>
        <div id="home-drawer" className="mobile-home__body" ref={body} tabIndex={drawer ? -1 : undefined} inert={stop === "peek"}>
          <InDrawer.Provider value>
          {pageRoom ? <Suspense fallback={<p role="status">Opening page…</p>}>{children}</Suspense> : drawer ? <Suspense fallback={<p role="status">Opening {drawer === "mizzed" ? "Mizzed" : (discovery && worlds[drawerIndex][0] === "boardz" ? "Glitz" : worlds[drawerIndex][1])}…</p>}>
            {drawer === "eventz" ? <EventzDrawer demoB={discovery} />
              : drawer === "placez" ? <PlacezDrawer embedded key={initialType} initialType={initialType} />
              : <WorldBody key={drawer + content.toString()} room={drawer} collapsed={!active || stop === "header" || stop === "peek"} />}
          </Suspense> : (pulling || stop !== "peek") && (guest
            ? <WorldTour discovery={discovery} index={world} showHubLogo={stop === "full"} select={selectWorld} join={() => setJoinRequest(n => n + 1)} />
            : user && <Suspense fallback={<p role="status">Opening Hub…</p>}>
                <MobileHubBody key={hubVisit} tab={tab} onTab={(next: Tab) => open(next, false, stop === "peek" ? undefined : stop)} />
              </Suspense>)}
          </InDrawer.Provider>
        </div>
      </section>
      <MobileWorldDock discovery={discovery} index={scrub ?? selected} choose={choose} openWorld={openWorld} />
    </div>
  );
}
