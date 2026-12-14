import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { worlds } from "./WorldSlider2";
import "./MobileWorldDock.css";

type Props = {
  index: number;
  discovery?: boolean;
  choose: (index: number) => void;
  openWorld: (index: number) => void;
};

// Names and dots ride a shallow arc, like a tuner dial.
const STEP = 76;
const DOT_STEP = 9;
const RADIUS = 700;
const count = worlds.length;
const wrap = (i: number) => ((i % count) + count) % count;

function onArc(x: number, base: "names" | "dots"): CSSProperties {
  const a = x / RADIUS;
  return {
    left: `calc(50% + ${(RADIUS * Math.sin(a)).toFixed(1)}px)`,
    top: `calc(var(--arc-${base}) + ${(RADIUS * (1 - Math.cos(a))).toFixed(1)}px)`,
    transform: `translate(-50%, -50%) rotate(${(a * 180 / Math.PI).toFixed(1)}deg)`,
  };
}

// The bottom control is a thumb-reachable remote for the one live wheel:
// drag the ribbon of world names, tap a side name to step, tap the middle for every world.
export function MobileWorldDock({ index, discovery, choose, openWorld }: Props) {
  const picker = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; moved: boolean; steps: number } | null>(null);
  const dragged = useRef(false);
  const [offset, setOffset] = useState(0);
  const before = wrap(index - 1);
  const after = wrap(index + 1);
  const name = (i: number) => discovery && worlds[i][0] === "boardz" ? "Glitz" : worlds[i][1];

  function down(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragged.current = false;
    drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false, steps: 0 };
  }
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
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const steps = Math.round(-dx / STEP);
    if (steps !== d.steps) {
      d.steps = steps;
      navigator.vibrate?.(6);
    }
    setOffset(-dx);
  }
  function up(event: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    if (!d.moved) return;
    dragged.current = true;
    const dx = event.clientX - d.x;
    setOffset(0);
    if (Math.abs(dx) < 2 * Math.abs(event.clientY - d.y)) return;
    const steps = Math.round(-dx / STEP);
    if (steps) choose(wrap(index + steps));
  }
  function cancel() {
    drag.current = null;
    setOffset(0);
  }

  const names = [-2, -1, 0, 1, 2].map(k => {
    const i = wrap(index + k);
    const x = k * STEP - offset;
    const near = Math.abs(x) / STEP;
    const style = { ...onArc(x, "names"), opacity: near < .5 ? 1 : near < 1.6 ? .72 : .32 };
    return { k, i, style, center: near < .5 };
  });

  return (
    <>
      <nav className="mobile-world-dock" aria-label="Worlds" data-world-control
        data-dragging={offset !== 0 || undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
        onClickCapture={event => {
          // A drag ends on whatever name sits under the thumb. It is not a tap.
          if (dragged.current) { event.stopPropagation(); event.preventDefault(); dragged.current = false; }
        }}>
        <div className="mobile-world-dock__ribbon">
          {names.map(({ k, i, style, center }) => k === 0 ? (
            <button key={worlds[i][0]} type="button" style={style} data-current={center || undefined}
              aria-haspopup="dialog" aria-label={name(index) + ", all worlds"}
              onClick={() => picker.current?.showModal()}>
              {name(i)}
            </button>
          ) : Math.abs(k) === 1 ? (
            <button key={worlds[i][0]} type="button" style={style} data-current={center || undefined}
              tabIndex={-1} aria-hidden onClick={() => choose(i)}>
              {name(i)}
            </button>
          ) : (
            <span key={worlds[i][0]} aria-hidden style={style} data-current={center || undefined}>{name(i)}</span>
          ))}
          <span className="mobile-world-dock__dots" aria-hidden>
            {Array.from({ length: count }, (_, n) => n - Math.floor(count / 2)).map(k => (
              <i key={worlds[wrap(index + k)][0]} data-current={k === 0 || undefined}
                style={onArc(k * DOT_STEP - offset * DOT_STEP / STEP, "dots")} />
            ))}
          </span>
        </div>
        <button type="button" className="mobile-world-dock__step" data-side="before"
          onClick={() => choose(before)} aria-label={"Previous world, " + name(before)}>
          <ChevronLeft size={18} aria-hidden />
        </button>
        <button type="button" className="mobile-world-dock__step" data-side="after"
          onClick={() => choose(after)} aria-label={"Next world, " + name(after)}>
          <ChevronRight size={18} aria-hidden />
        </button>
      </nav>
      <dialog className="world-picker" ref={picker} aria-label="All worlds"
        onClick={e => { if (e.target === e.currentTarget) picker.current?.close(); }}>
        <div>
          <h2>All worlds</h2>
          <button type="button" aria-label="Close world picker" onClick={() => picker.current?.close()}><X size={20} /></button>
          {worlds.map(([id], i) => (
            <button key={id} type="button" aria-current={index === i ? "true" : undefined}
              onClick={() => { picker.current?.close(); openWorld(i); }}>
              {name(i)}
            </button>
          ))}
        </div>
      </dialog>
    </>
  );
}

export default MobileWorldDock;
