import { edgeStart, onTouchAbort, touchBusy } from "@/lib/touchSafety";
import { worldArt } from "./worldArt";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { X } from "lucide-react";
import { worlds } from "./WorldSlider2";
import "./MobileWorldDock.css";

type Props = {
  index: number;
  discovery?: boolean;
  choose: (index: number) => void;
  openWorld: (index: number) => void;
};

// The worlds sit on a drum seen from the side: the name stays in the middle,
// the dots squeeze and fade toward the edges, and the drum stops at Hub and Eventz.
const RADIUS = 180;
const DEG = 9;
const STEP_PX = 32;
const count = worlds.length;
const clamp = (i: number) => Math.max(0, Math.min(count - 1, i));
const rad = (d: number) => d * Math.PI / 180;

export function MobileWorldDock({ index, discovery, choose, openWorld }: Props) {
  const picker = useRef<HTMLDialogElement>(null);
  const [showArt, setShowArt] = useState(false);
  function showPicker() {
    const current = picker.current;
    if (!current?.isConnected || current.open) return;
    setShowArt(true);
    current.showModal();
  }
  useEffect(() => {
    const current = picker.current;
    current?.addEventListener("zaylist:all-worlds", showPicker);
    return () => current?.removeEventListener("zaylist:all-worlds", showPicker);
  }, []);
  const drag = useRef<{ x: number; y: number; id: number; scrubAt: number | null; scrub: boolean; moved: boolean; steps: number } | null>(null);
  const dragged = useRef(false);
  const [turn, setTurn] = useState(0);
  const name = (i: number) => discovery && worlds[i][0] === "boardz" ? "Glitz" : worlds[i][1];

  // Drag right-to-left turns toward Eventz. Past an end the drum gives a little, then stops.
  function turnFor(dx: number, scrub: boolean) {
    // One normal swipe steps once. Hold before moving to spin through the list.
    const raw = scrub ? -dx / STEP_PX * DEG : Math.max(-1, Math.min(1, -dx / 64)) * DEG;
    const min = -index * DEG, max = (count - 1 - index) * DEG;
    if (raw < min) return min - Math.min(DEG / 2, (min - raw) / 4);
    if (raw > max) return max + Math.min(DEG / 2, (raw - max) / 4);
    return raw;
  }
  function down(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || touchBusy() ||
        (event.pointerType === "touch" && edgeStart(event.clientX))) return;
    dragged.current = false;
    // The neighboring names always step once, even after a pause. Hold
    // the current name to deliberately turn through several worlds.
    const title = event.target instanceof Element && event.target.closest(".mobile-world-dock__title");
    drag.current = {
      x: event.clientX, y: event.clientY, id: event.pointerId,
      scrubAt: title ? event.timeStamp + 300 : null, scrub: false, moved: false, steps: 0,
    };
  }
  function cancel() {
    if (drag.current) dragged.current = true;
    drag.current = null;
    setTurn(0);
  }

  useEffect(() => onTouchAbort(cancel), []);

  function move(event: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.x;
    if (!d.moved) {
      const dy = Math.abs(event.clientY - d.y);
      if (Math.max(Math.abs(dx), dy) < 8) return;
      if (Math.abs(dx) < 2 * dy) {
        dragged.current = true;
        cancel();
        return;
      }
      d.moved = true;
      d.scrub = d.scrubAt !== null && event.timeStamp >= d.scrubAt;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const t = turnFor(dx, d.scrub);
    const steps = clamp(index + Math.round(t / DEG)) - index;
    if (steps !== d.steps) {
      d.steps = steps;
      navigator.vibrate?.(6);
    }
    setTurn(t);
  }
  function up(event: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    if (!d.moved) return;
    dragged.current = true;
    const dx = event.clientX - d.x;
    setTurn(0);
    if (touchBusy() || Math.abs(dx) < 2 * Math.abs(event.clientY - d.y)) return;
    if (!d.scrub && Math.abs(dx) < 32) return;
    const target = clamp(index + (d.scrub ? Math.round(turnFor(dx, true) / DEG) : -Math.sign(dx)));
    if (target !== index) choose(target);
  }
  const shown = clamp(index + Math.round(turn / DEG));
  const before = index > 0 ? index - 1 : null;
  const after = index < count - 1 ? index + 1 : null;
  const at = (deg: number, r = RADIUS) => `calc(50% + ${(r * Math.sin(rad(deg))).toFixed(1)}px)`;

  return (
    <>
      {/* The dock owns its drag. Opting into the shell swipe handler steals pointer capture. */}
      <nav className="mobile-world-dock" aria-label="Worlds"
        data-dragging={turn !== 0 || undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
        onClickCapture={event => {
          // A drag ends on whatever sits under the thumb. It is not a tap.
          if (event.detail && dragged.current) { event.stopPropagation(); event.preventDefault(); dragged.current = false; }
        }}>
        <div className="mobile-world-dock__drum" aria-hidden>
          {worlds.map(([id], i) => {
            const a = (i - index) * DEG - turn;
            if (Math.abs(a) >= 88) return null;
            const k = Math.cos(rad(a));
            const current = i === shown;
            return <i key={id} data-current={current || undefined}
              style={{ left: at(a), width: ((current ? 6 : 2.2) * k + .6).toFixed(1) + "px", opacity: ((current ? 1 : .55) * k).toFixed(2) }} />;
          })}
          {[-.5, count - .5].map(edge => {
            const a = (edge - index) * DEG - turn;
            return Math.abs(a) < 88
              ? <b key={edge} style={{ left: at(a), opacity: (.5 * Math.cos(rad(a))).toFixed(2) }} />
              : null;
          })}
          <s />
        </div>
        <button type="button" className="mobile-world-dock__title"
          aria-haspopup="dialog" aria-label={name(index) + ", all worlds"}
          onClick={showPicker}>
          {name(shown)}
        </button>
        {before !== null && (
          <button type="button" className="mobile-world-dock__step" data-side="before"
            onClick={() => choose(before)} aria-label={"Previous world, " + name(before)}>{turn === 0 && name(before)}</button>
        )}
        {after !== null && (
          <button type="button" className="mobile-world-dock__step" data-side="after"
            onClick={() => choose(after)} aria-label={"Next world, " + name(after)}>{turn === 0 && name(after)}</button>
        )}
      </nav>
      <dialog className="world-picker" ref={picker} aria-label="All worlds"
        onClick={e => { if (e.target === e.currentTarget) picker.current?.close(); }}>
        <div>
          <h2>All worlds</h2>
          <button type="button" aria-label="Close world picker" onClick={() => picker.current?.close()}><X size={20} /></button>
          {worlds.map(([id], i) => (
            <button key={id} type="button" aria-current={index === i ? "true" : undefined}
              onClick={() => { picker.current?.close(); openWorld(i); }}>
              {showArt && <img alt="" src={worldArt(id)} loading="lazy" />}
              <span>{name(i)}</span>
            </button>
          ))}
        </div>
      </dialog>
    </>
  );
}

export default MobileWorldDock;
