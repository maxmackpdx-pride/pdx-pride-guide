import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Volume2, VolumeX } from "lucide-react";
import { roomPath, readRoom } from "@shared/discoveryRooms";
import { Link } from "wouter";
import { useTheme } from "@/context/ThemeContext";
import { prefersStillMotion } from "@/lib/motion";
import { edgeStart, onTouchAbort, touchBusy } from "@/lib/touchSafety";
import type { GelState } from "./worldGel2";
import "./WorldSlider2.css";

// Mizzed is a Hub tab. discoveryGel skips its original artwork slot.
// Owner direction (29 Dec 2026): Scenez sits sixth, in the slot Mizzed left.
export const worlds = [
  ["hub", "Hub", "/hub"],
  ["placez", "Placez", "/directory"],
  ["afterz", "Afterz", "/map?mode=afterz"],
  ["outzide", "Outzide", "/outzide"],
  ["zaydark", "ZayDark", "/map?mode=zaydark"],
  ["scenez", "Scenez", "/scenez"],
  ["ridez", "Ridez", "/placez/map?mode=mapz&drawer=ridez"],
  ["houz", "Haüz", "/boardz?board=housing"],
  ["needz", "Needz", "/needz"],
  ["gigz", "Gigz", "/boardz?board=gigz"],
  ["boardz", "Glitz", "/boardz"],
  ["eventz", "Eventz", "/?drawer=eventz"],
] as const;
// Keep the original deep links outside /b, including the dedicated flyer wall.
export function worldHref(path: string, discovery = false) {
  if (!discovery || path === "/hub") return path;
  const direct = worlds.find(([, , href]) => href === path);
  if (direct) return roomPath(direct[0]);
  const [base, search] = path.split("?");
  const params = new URLSearchParams(search);
  if (base === "/directory") return roomPath(params.get("type") === "outzide" ? "outzide" : "placez", params);
  if (base === "/needz") return roomPath("needz", params);
  if (base === "/boardz") return roomPath(readRoom(params.get("board")) ?? "boardz", params);
  return path;
}

const loadWorldGel = async () => (await import("../demo-b/discoveryGel")).createDiscoveryGel;
const wrap = (n: number) => (Math.round(n) % worlds.length + worlds.length) % worlds.length;
const alias: Record<string, string> = { mapz: "placez", housing: "houz", hauz: "houz", glitz: "boardz", events: "eventz" };
export type WorldPreview = (offset: number | null) => void;
export type WorldDockProps = {
  previewWheel?: RefObject<WorldPreview | null>;
  onHub: () => void;
  discovery?: boolean;
  onCloseDrawer?: () => void;
  onOpenWorld?: () => void;
  worldIndex?: number;
  onWorldChange?: (index: number) => void;
};
type Props = { rim?: boolean; initialWorld?: string; onNavigate?: () => void } & Partial<WorldDockProps>;
type Drag = { id: number; x: number; y: number; time: number; width: number; start: number; moved: boolean };

function tone(context: AudioContext | null, hz: number, duration: number, volume: number) {
  if (!context || context.state !== "running" || document.hidden) return;
  const time = context.currentTime;
  const wave = context.createOscillator();
  const envelope = context.createGain();
  wave.frequency.setValueAtTime(hz * 0.58, time);
  wave.frequency.exponentialRampToValueAtTime(hz * 1.2, time + duration);
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(volume, time + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  wave.connect(envelope).connect(context.destination);
  wave.start(time);
  wave.stop(time + duration);
}

export function WorldSlider2({ rim, initialWorld = "hub", onNavigate, onHub, discovery, onCloseDrawer, onOpenWorld, worldIndex, onWorldChange, previewWheel: previewWheelRef }: Props) {
  const { calmMode } = useTheme();
  const [localIndex, select] = useState(() =>
    Math.max(0, worlds.findIndex(([name]) => name === (alias[initialWorld] || initialWorld))));
  const index = worldIndex === undefined ? localIndex : wrap(worldIndex);
  const [id, title, path] = worlds[index];
  const name = discovery && id === "boardz" ? "Glitz" : title;
  const neighbor = (step: number) => {
    const [room, label] = worlds[wrap(index + step)];
    return discovery && room === "boardz" ? "Glitz" : label;
  };
  const href = worldHref(path, discovery);
  const canvas = useRef<HTMLCanvasElement>(null);
  const destination = useRef<HTMLAnchorElement>(null);
  const lastTap = useRef<{ at: number; x: number } | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const [sound, setSound] = useState(false);
  const drag = useRef<Drag | null>(null);
  const scrubbing = useRef<number | null>(null);
  const wake = useRef<() => void>(() => {});
  const gel = useRef<GelState>({ target: index, disp: index, lag: index, vel: 0, press: 0, pulseAt: 0 });

  useEffect(() => () => { void audio.current?.close(); audio.current = null; }, []);

  useEffect(() => {
    const node = canvas.current!;
    const state = gel.current;
    state.band = node.closest(".mobile-home")?.querySelector<HTMLElement>(".mobile-home__band") ?? null;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = calmMode || prefersStillMotion();
    let visible = false, disposed = false, loading = false;
    let frame = 0, last = 0, lagVelocity = 0;
    let draw: ReturnType<typeof import("./worldGel2").createWorldGel> | undefined;
    let previewDraw: typeof draw;
    let returning = false;
    const pop = (hz: number, duration: number, volume: number) => tone(audio.current, hz, duration, volume);

    function tick(now: number) {
      frame = 0;
      if (!draw || disposed || !visible || document.hidden) return;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
      last = now;
      if (reduced) {
        state.disp = state.lag = state.target;
        state.vel = lagVelocity = state.press = 0;
      } else if (rim && (scrubbing.current !== null || returning)) {
        // Substeps keep the faster tracking spring stable on slow frames.
        const tracking = scrubbing.current !== null;
        for (let i = 0; i < 4; i++) {
          state.vel += ((state.target - state.disp) * (tracking ? 820 : 214) - state.vel * (tracking ? 50 : 21)) * dt / 4;
          state.disp += state.vel * dt / 4;
        }
        lagVelocity = 0;
        state.lag += (state.disp - state.lag) * (1 - Math.exp(-dt * 12));
        state.press += ((tracking ? 1 : 0) - state.press) * (1 - Math.exp(-dt * 11));
      } else {
        // Separate springs keep the trailing color attached as the gel stretches.
        state.vel += ((state.target - state.disp) * 135 - state.vel * 10.8) * dt;
        state.disp += state.vel * dt;
        lagVelocity += ((state.disp - state.lag) * 95 - lagVelocity * 9.6) * dt;
        state.lag += lagVelocity * dt;
        state.press += ((drag.current ? 1 : 0) - state.press) * (1 - Math.exp(-dt * (drag.current ? 11 : 5.5)));
      }
      const sliding = Math.abs(state.vel) > 0.35 || Math.abs(state.target - state.disp) > 0.03;
      const moving = !!drag.current || scrubbing.current !== null || sliding;
      // Scrubbing has a separate clock. Sliding back keeps the original
      // arrival alive instead of replaying the whole sequence.
      if (returning && !sliding) returning = false;
      const origin = scrubbing.current;
      if (previewDraw && (returning || (origin !== null && Math.abs(state.target - origin) > .015))) {
        previewDraw(node, now, state, true, () => {});
      } else if (rim && origin !== null) {
        draw(node, now, { ...state, disp: origin, lag: origin, vel: 0, target: origin }, false, pop);
      } else draw(node, now, state, moving, pop);
      if (!reduced) frame = requestAnimationFrame(tick);
      else last = 0;
    }

    function sync() {
      if (disposed || !visible || document.hidden) {
        cancelAnimationFrame(frame);
        frame = last = 0;
        return;
      }
      if (draw) {
        if (!frame) frame = requestAnimationFrame(tick);
      } else if (!loading) {
        loading = true;
        void loadWorldGel().then(createWorldGel => {
          if (disposed) return;
          draw = createWorldGel(reduced);
          if (rim) previewDraw = createWorldGel(reduced);
          sync();
        }).catch(() => {
          // The native link, buttons and keyboard control stay usable without canvas.
          if (!disposed) node.dataset.fallback = "true";
        });
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    const resize = new ResizeObserver(sync);
    const updateMotion = () => {
      reduced = calmMode || prefersStillMotion();
      if (draw) {
        draw = undefined;
        loading = false;
      }
      sync();
    };
    wake.current = sync;
    function abort() {
      const previous = drag.current?.start ?? scrubbing.current;
      drag.current = null;
      scrubbing.current = null;
      lastTap.current = null;
      if (previous === null) return;
      state.target = previous;
      if (rim) returning = true;
      else state.pulseAt++;
      sync();
    }
    const unsubscribe = onTouchAbort(abort);
    if (previewWheelRef) previewWheelRef.current = offset => {
      if (offset === null) { abort(); return; }
      if (drag.current || touchBusy()) return;
      returning = false;
      if (scrubbing.current === null) scrubbing.current = Math.round(state.target);
      state.target = scrubbing.current + offset;
      sync();
    };
    observer.observe(node.parentElement!);
    resize.observe(node);
    function metal(event: Event) {
      const tab = (event as CustomEvent<string | null>).detail;
      if (tab === null) node.removeAttribute("data-metal");
      else if (["giftz", "sellz", "artitz", "mine"].includes(tab) && !node.closest("[data-tour]")) node.dataset.metal = tab;
      else return;
      state.pulseAt++;
      sync();
    }
    if (discovery) document.addEventListener("glitz:metal", metal);
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", updateMotion);
    return () => {
      disposed = true;
      unsubscribe();
      if (previewWheelRef) previewWheelRef.current = null;
      state.band = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      if (discovery) document.removeEventListener("glitz:metal", metal);
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", updateMotion);
    };
  }, [calmMode, discovery, previewWheelRef, rim]);

  // Returning to the Glitz tour can leave the wheel on the very same index.
  // Drop the selected tab's metal and wake even a settled or reduced-motion rail.
  const drawerOpen = !!onCloseDrawer;
  useEffect(() => {
    const node = canvas.current;
    if (drawerOpen || !node?.dataset.metal) return;
    delete node.dataset.metal;
    gel.current.pulseAt++;
    wake.current();
  }, [drawerOpen]);

  // An external slide change travels the shorter way around the wheel.
  // Ignore echoes of our own drag so we retain the fractional gel position.
  useEffect(() => {
    if (worldIndex === undefined) return;
    const state = gel.current;
    const current = Math.round(state.target);
    const distance = wrap(index - current);
    if (!distance) return;
    scrubbing.current = null;
    drag.current = null;
    state.target = current + (distance > worlds.length / 2 ? distance - worlds.length : distance);
    state.pulseAt++;
    wake.current();
  }, [index, worldIndex]);

  function toggleSound() {
    if (audio.current) {
      void audio.current.close();
      audio.current = null;
      setSound(false);
      return;
    }
    const context = new AudioContext();
    audio.current = context;
    void context.resume().then(() => {
      if (context === audio.current) {
        setSound(true);
        tone(context, 420, 0.12, 0.06);
      }
    }).catch(() => {
      if (context === audio.current) audio.current = null;
      void context.close();
    });
  }

  function move(target: number, land = true) {
    const state = gel.current;
    const next = wrap(target);
    if (next !== wrap(state.target)) tone(audio.current, 300 + next * 19, 0.09, 0.05);
    state.target = target;
    if (land) {
      state.pulseAt++;
      if (next !== index) onWorldChange?.(next);
      select(next);
    }
    wake.current();
  }
  const step = (by: number) => move(Math.round(gel.current.target) + by);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || drag.current || scrubbing.current !== null ||
      touchBusy() || (e.pointerType === "touch" && edgeStart(e.clientX))) return;
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { return; }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, width: e.currentTarget.clientWidth,
      start: Math.round(gel.current.target), moved: false };
    wake.current();
  }

  function track(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 7) return;
    if (!d.moved && Math.abs(e.clientY - d.y) >= Math.abs(dx)) {
      drag.current = null;
      lastTap.current = null;
      wake.current();
      return;
    }
    d.moved = true;
    move(d.start - dx / (d.width * 0.2375), false);
  }

  function tap(e: React.MouseEvent<HTMLDivElement>, start: number) {
    // Invert the renderer's curved stop positions for taps on side droplets.
    const dx = (e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.clientWidth - 0.5;
    const offset = Math.round(Math.sign(dx) * (0.475 - Math.sqrt(Math.max(0, 0.225625 - 0.2 * Math.abs(dx)))) / 0.05);
    if (offset) {
      lastTap.current = null;
      move(start + Math.max(-2, Math.min(2, offset)));
    } else {
      const prev = lastTap.current;
      if (discovery && onHub && prev && e.timeStamp - prev.at < 350 && Math.abs(prev.x - e.clientX) <= 28) {
        lastTap.current = null;
        onHub();
        return;
      }
      lastTap.current = { at: e.timeStamp, x: e.clientX };
      destination.current?.click();
    }
  }

  function end(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    drag.current = null;
    if (e.type !== "pointerup" || touchBusy() || Math.abs(e.clientY - d.y) > 32 && !d.moved) {
      lastTap.current = null;
      gel.current.target = d.start;
      wake.current();
      return;
    }
    // A quick flick can end short of the next detent, especially on wide screens.
    const travel = d.x - e.clientX;
    if (Math.round(gel.current.target) === d.start &&
      Math.abs(travel) >= Math.max(28, 2 * Math.abs(e.clientY - d.y), (e.timeStamp - d.time) * .55)) {
      lastTap.current = null;
      return move(d.start + Math.sign(travel));
    }
    if (d.moved) {
      lastTap.current = null;
      return move(Math.round(gel.current.target));
    }
    tap(e, d.start);
  }

  return (
    <div className="world-slider2" role="group" aria-label="Explore worlds"
      onKeyDown={e => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") step(-1);
        else if (e.key === "ArrowRight" || e.key === "ArrowUp") step(1);
        else if (e.key === "Home") move(gel.current.target - index);
        else if (e.key === "End") move(gel.current.target - index + worlds.length - 1);
        else if ((e.key === "Enter" || e.key === " ") && e.target === canvas.current?.parentElement) destination.current?.click();
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}>
      <button type="button" onClick={() => step(-1)} aria-label={"Previous world, " + neighbor(-1)}>
        <ChevronLeft size={23} aria-hidden/>
      </button>
      <div className="world-slider2__rail" role="slider" tabIndex={0} aria-label="Choose a world"
        aria-valuemin={1} aria-valuemax={worlds.length} aria-valuenow={index + 1} aria-valuetext={name}
        {...(rim ? { onClick: (e: React.MouseEvent<HTMLDivElement>) => tap(e, Math.round(gel.current.target)) }
          : { onPointerDown: start, onPointerMove: track, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end })}>
        <canvas ref={canvas} data-rim={rim || undefined} aria-hidden/>
      </div>
      <button type="button" onClick={() => step(1)} aria-label={"Next world, " + neighbor(1)}>
        <ChevronRight size={23} aria-hidden/>
      </button>
      <span className="world-slider2__count" aria-hidden>{String(index + 1).padStart(2, "0")}<span>/{worlds.length}</span></span>
      <Link className="world-slider2__link" ref={destination} href={href} onClick={event => {
        if (rim && discovery && onHub && event.detail > 0) {
          const prev = lastTap.current;
          if (prev && event.timeStamp - prev.at < 350 && Math.abs(prev.x - event.clientX) <= 28) {
            event.preventDefault();
            lastTap.current = null;
            return onHub();
          }
          lastTap.current = { at: event.timeStamp, x: event.clientX };
        }
        if (onCloseDrawer) {
          event.preventDefault();
          onCloseDrawer();
        } else if (onOpenWorld && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          onOpenWorld();
        } else if (href === "/hub" && onHub) {
          event.preventDefault();
          onHub();
        } else {
          onNavigate?.();
        }
      }} aria-live="polite" aria-atomic="true">
        {onCloseDrawer ? "Close " + name : <>Open {name}<ArrowUpRight size={17} aria-hidden/></>}
      </Link>
      {typeof AudioContext !== "undefined" && <button type="button" aria-label="World sounds" aria-pressed={sound} onClick={toggleSound}>
        {sound ? <Volume2 size={18} aria-hidden/> : <VolumeX size={18} aria-hidden/>}
      </button>}
    </div>
  );
}

export default WorldSlider2;
