"use client";

/**
 * Lanyard Team — a team section where every member hangs on a lanyard.
 * Drag a badge and let go, brush past it, or click to flip it for the bio.
 * Zero dependencies (React + Tailwind), RTL-ready, keyboard accessible,
 * respects prefers-reduced-motion. © El Mehdi Sekrare — MIT.
 */
import * as React from "react";

export type LanyardLink = { label: string; href: string };

export type LanyardMember = {
  id?: string;
  name: string;
  role: string;
  /** Image URL. Falls back to initials on the badge colour. */
  avatar?: string;
  /** Badge + strap colour. Defaults to a palette colour. */
  accent?: string;
  location?: string;
  bio?: string;
  skills?: string[];
  links?: LanyardLink[];
  /** Printed on the badge, e.g. "042". Generated from the name when empty. */
  badgeNumber?: string;
};

export type LanyardLabels = {
  flip: string;
  flipBack: string;
  about: string;
  access: string;
};

export type LanyardTeamProps = Omit<React.HTMLAttributes<HTMLElement>, "title"> & {
  members: LanyardMember[];
  /** Supply an existing interactive card to suspend from the cable. */
  renderCard?: (member:LanyardMember, index:number) => React.ReactNode;
  cardSize?: {width:number;height:number};
  railLabel?: string;
  paused?: boolean;
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Printed along every strap and on the badge band. */
  event?: string;
  /** Gentle idle sway. */
  breeze?: boolean;
  /** Badges drop in on first view. */
  entrance?: boolean;
  labels?: Partial<LanyardLabels>;
};

const DEFAULT_LABELS: LanyardLabels = {
  flip: "Flip badge",
  flipBack: "Show front",
  about: "About",
  access: "All access",
};

const PALETTE = ["#E5484D", "#3E63DD", "#12A594", "#8E4EC6", "#F76B15", "#D6409F", "#0090FF", "#46A758"];

// ---------- small utils ----------
const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

// ---------- physics constants ----------
const GRAVITY = 2600; // px/s², tuned for a ~1.4 s swing on a 150 px strap
const SWING_DAMP = 0.85;
const HINGE_K = 95;
const HINGE_DAMP = 7;
const STRETCH_K = 260;
const STRETCH_DAMP = 16;
const FLIP_K = 170;
const FLIP_DAMP = 2 * Math.sqrt(FLIP_K) * 0.72;
const DROP_K = 110;
const DROP_DAMP = 2 * Math.sqrt(DROP_K) * 0.5;
const MAX_ANGLE = 1.25;
const RAIL_Y = 18;

type Sim = {
  th: number[]; om: number[]; acc: number[];
  ph: number[]; pv: number[];
  s: number[]; sv: number[];
  f: number[]; fv: number[]; ft: number[];
  dy: number[]; dv: number[]; delay: number[];
  drag: number; t0: number; raf: number; last: number;
  visible: boolean; entered: boolean;
};

const emptySim = (): Sim => ({
  th: [], om: [], acc: [], ph: [], pv: [], s: [], sv: [], f: [], fv: [], ft: [],
  dy: [], dv: [], delay: [], drag: -1, t0: 0, raf: 0, last: 0, visible: false, entered: false,
});

// ---------- decorative pieces ----------
function Barcode({ seed, className }: { seed: number; className?: string }) {
  const r = seeded(seed);
  const bars: Array<[number, number]> = [];
  let x = 0;
  while (x < 96) {
    const w = 0.8 + Math.floor(r() * 3) * 0.9;
    if (r() > 0.3) bars.push([x, w]);
    x += w + 0.9 + r() * 1.2;
  }
  return (
    <svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true" className={className}>
      {bars.map(([bx, w], i) => (
        <rect key={i} x={bx} y={0} width={w} height={20} fill="currentColor" />
      ))}
    </svg>
  );
}

function DotCode({ seed, className }: { seed: number; className?: string }) {
  const r = seeded(seed);
  const n = 13;
  const cells: React.ReactNode[] = [];
  const finder = (x: number, y: number) =>
    (x < 4 && y < 4) || (x > n - 5 && y < 4) || (x < 4 && y > n - 5);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (finder(x, y)) continue;
      if (r() > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width={0.86} height={0.86} rx={0.2} />);
    }
  const Finder = ({ x, y }: { x: number; y: number }) => (
    <g>
      <rect x={x} y={y} width={3.6} height={3.6} rx={0.8} fill="none" stroke="currentColor" strokeWidth={0.7} />
      <rect x={x + 1.1} y={y + 1.1} width={1.4} height={1.4} rx={0.3} />
    </g>
  );
  return (
    <svg viewBox={`0 0 ${n} ${n}`} aria-hidden="true" className={className} fill="currentColor">
      {cells}
      <Finder x={0} y={0} />
      <Finder x={n - 3.6} y={0} />
      <Finder x={0} y={n - 3.6} />
    </svg>
  );
}

function FlipIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 8a5.5 5.5 0 0 1 9.4-3.9L13.5 5.6" />
      <path d="M13.5 2.5v3.1h-3.1" />
      <path d="M13.5 8a5.5 5.5 0 0 1-9.4 3.9L2.5 10.4" />
      <path d="M2.5 13.5v-3.1h3.1" />
    </svg>
  );
}

// ---------- component ----------
export function LanyardTeam({
  members, renderCard, cardSize, railLabel, paused=false,
  eyebrow,
  title,
  description,
  event = "TEAM",
  breeze = true,
  entrance = true,
  labels: labelsProp,
  className,
  ...rest
}: LanyardTeamProps) {
  const labels = { ...DEFAULT_LABELS, ...labelsProp };
  const count = members.length;
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const stageRef = React.useRef<HTMLDivElement>(null);
  const colEls = React.useRef<Array<HTMLDivElement | null>>([]);
  const groupEls = React.useRef<Array<HTMLDivElement | null>>([]);
  const hookEls = React.useRef<Array<HTMLDivElement|null>>([]);
  const strapEls = React.useRef<Array<HTMLDivElement | null>>([]);
  const cardEls = React.useRef<Array<HTMLDivElement | null>>([]);
  const innerEls = React.useRef<Array<HTMLDivElement | null>>([]);
  const sheenEls = React.useRef<Array<HTMLDivElement | null>>([]);
  const faceEls = React.useRef<Array<[HTMLDivElement | null, HTMLDivElement | null]>>([]);
  const sim = React.useRef<Sim>(emptySim());
  const pointer = React.useRef({ id: -1, index: -1, x: 0, y: 0, grab: 1, moved: false, lastT: 0, lastX: 0, lastY: 0 });

  const [layout, setLayout] = React.useState({ colW: 200, cardW: 172, scroll: false, ready: false });
  const [flipped, setFlipped] = React.useState<boolean[]>(() => members.map(() => false));
  const [reducePreference, setReduced] = React.useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const reduced = reducePreference || paused;

  const cardH = cardSize?.height ?? Math.round(layout.cardW * 1.46);
  const strapW = clamp(Math.round(layout.cardW * 0.085), 10, 16);
  const lengths = React.useMemo(
    () =>
      members.map((m, i) => {
        const h = hashString((m.id ?? m.name) + i);
        if(cardSize)return 24 + h % 13;
        return Math.round(layout.cardW * (0.42 + (h % 4) * 0.09));
      }),
    [members, layout.cardW, cardSize],
  );
  const maxLen = lengths.length ? Math.max(...lengths) : 0;
  const stageH = RAIL_Y + maxLen + cardH + (cardSize ? 14 : 48);

  // keep latest values for the animation loop
  const live = React.useRef({ lengths, cardH, reduced, breeze, count, cable:!!renderCard });
  React.useLayoutEffect(()=>{live.current = { lengths, cardH, reduced, breeze, count, cable:!!renderCard };},[lengths,cardH,reduced,breeze,count,renderCard]);

  React.useEffect(() => {
    setFlipped((f) => members.map((_, i) => f[i] ?? false));
  }, [members]);

  // reduced motion
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // measure
  React.useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = (width: number) => {
      const minCol = cardSize ? cardSize.width+18 : 168;
      const scroll = count * minCol > width;
      const colW = scroll ? minCol : width / Math.max(1, count);
      const cardW = cardSize?.width ?? Math.round(clamp(colW * 0.8, 132, 212));
      setLayout((p) =>
        p.ready && Math.abs(p.colW - colW) < 0.5 && p.cardW === cardW && p.scroll === scroll
          ? p
          : { colW, cardW, scroll, ready: true },
      );
    };
    measure(el.clientWidth);
    const ro = new ResizeObserver((e) => e[0] && measure(e[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [count,cardSize]);

  // ---- render one badge from the sim ----
  const paint = React.useCallback((i: number) => {
    const S = sim.current;
    const L = live.current.lengths[i] ?? 0;
    const g = groupEls.current[i];
    const st = strapEls.current[i];
    const c = cardEls.current[i];
    const inner = innerEls.current[i];
    const sheen = sheenEls.current[i];
    const th = S.th[i] ?? 0, ph = S.ph[i] ?? 0, s = S.s[i] ?? 1, f = S.f[i] ?? 0, dy = S.dy[i] ?? 0, om = S.om[i] ?? 0;
    // CSS rotate() is clockwise; the physics angle is positive when the badge swings right
    const travel = live.current.cable ? `${dy.toFixed(2)}px,0` : `0,${dy.toFixed(2)}px`;
    if (g) g.style.transform = `translate3d(${travel},0) rotate(${(-th).toFixed(4)}rad)`;
    const hook = hookEls.current[i];
    if (hook && live.current.cable) hook.style.translate = `calc(-50% + ${dy.toFixed(2)}px) 0`;
    if (st) st.style.transform = `scaleY(${s.toFixed(4)})`;
    if (c) c.style.transform = `translate3d(-50%,${((s - 1) * L).toFixed(2)}px,0) rotate(${(-ph).toFixed(4)}rad)`;
    if (inner) inner.style.transform = `perspective(900px) rotateY(${(f * 180 + clamp(-om * 7, -22, 22)).toFixed(2)}deg)`;
    if (sheen) sheen.style.transform = `translate3d(${(-(th + ph) * 140).toFixed(1)}%,0,0)`;
  }, []);

  const nextFrame = React.useRef<FrameRequestCallback>(()=>{});
  const step = React.useCallback(
    (now: number) => {
      const S = sim.current;
      const { lengths: Ls, reduced: red, breeze: br, count: n } = live.current;
      const dt = S.last ? Math.min(1 / 30, (now - S.last) / 1000) : 1 / 60;
      S.last = now;
      const sub = 2;
      const h = dt / sub;
      const t = now / 1000;
      let busy = false;

      for (let k = 0; k < sub; k++) {
        for (let i = 0; i < n; i++) {
          const L = Math.max(40, Ls[i] ?? 120);
          // swing (pendulum around the hook)
          if (i !== S.drag) {
            const wind = br ? 0.55 * Math.sin(t * 0.9 + i * 1.31) + 0.35 * Math.sin(t * 0.37 + i * 2.07) : 0;
            const a = -(GRAVITY / L) * Math.sin(S.th[i]) - SWING_DAMP * S.om[i] + wind;
            S.acc[i] = a;
            S.om[i] += a * h;
            S.th[i] = clamp(S.th[i] + S.om[i] * h, -MAX_ANGLE, MAX_ANGLE);
          }
          // card hinge at the clip lags behind the strap
          const pa = -HINGE_K * S.ph[i] - HINGE_DAMP * S.pv[i] - S.acc[i] * 0.5;
          S.pv[i] += pa * h;
          S.ph[i] = clamp(S.ph[i] + S.pv[i] * h, -0.7, 0.7);
          // strap stretch springs back
          if (i !== S.drag) {
            const sa = -STRETCH_K * (S.s[i] - 1) - STRETCH_DAMP * S.sv[i];
            S.sv[i] += sa * h;
            S.s[i] += S.sv[i] * h;
          }
          // flip
          const fa = -FLIP_K * (S.f[i] - S.ft[i]) - FLIP_DAMP * S.fv[i];
          S.fv[i] += fa * h;
          S.f[i] += S.fv[i] * h;
          // entrance drop
          if (now - S.t0 > S.delay[i]) {
            const da = -DROP_K * S.dy[i] - DROP_DAMP * S.dv[i];
            S.dv[i] += da * h;
            S.dy[i] += S.dv[i] * h;
          }
        }
      }

      for (let i = 0; i < n; i++) {
        paint(i);
        if (
          Math.abs(S.om[i]) > 0.01 || Math.abs(S.th[i]) > 0.002 || Math.abs(S.pv[i]) > 0.01 ||
          Math.abs(S.s[i] - 1) > 0.001 || Math.abs(S.f[i] - S.ft[i]) > 0.002 || Math.abs(S.fv[i]) > 0.01 ||
          Math.abs(S.dy[i]) > 0.3 || Math.abs(S.dv[i]) > 0.3
        )
          busy = true;
      }
      if (S.drag >= 0) busy = true;
      if (br && S.visible) busy = true;

      if (busy && !red && S.visible) S.raf = requestAnimationFrame(nextFrame.current);
      else S.raf = 0;
    },
    [paint],
  );

  React.useLayoutEffect(()=>{nextFrame.current=step;},[step]);

  const kick = React.useCallback(() => {
    const S = sim.current;
    if (live.current.reduced || S.raf || !S.visible) return;
    S.last = 0;
    S.raf = requestAnimationFrame(step);
  }, [step]);

  // (re)size sim arrays when members change
  React.useEffect(() => {
    const S = sim.current;
    for (const key of ["th","om","acc","ph","pv","s","sv","f","fv","ft","dy","dv","delay"] as const) {
      const values = S[key];
      while(values.length < count) values.push(key === "s" ? 1 : 0);
      values.length = count;
    }
    for (let i = 0; i < count; i++) paint(i);
  }, [count, paint]);

  // visibility + entrance
  React.useEffect(() => {
    const el = stageRef.current;
    if (!el || !layout.ready) return;
    const S = sim.current;
    const io = new IntersectionObserver(
      ([e]) => {
        S.visible = !!e?.isIntersecting;
        if (!S.visible) return;
        if (!S.entered) {
          S.entered = true;
          const showAll = () => groupEls.current.forEach((g) => g && (g.style.opacity = "1"));
          if (entrance && !live.current.reduced) {
            S.t0 = performance.now();
            for (let i = 0; i < count; i++) {
              S.dy[i] = live.current.cable ? -65 : -(RAIL_Y + (live.current.lengths[i] ?? 0) + live.current.cardH + 80);
              S.dv[i] = 0;
              S.delay[i] = 90 * Math.min(i,6) + (hashString(String(i)) % 60);
              S.om[i] = (i % 2 ? 1 : -1) * (0.6 + (i % 3) * 0.25);
              paint(i);
            }
          }
          showAll();
        }
        kick();
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(S.raf);
      S.raf = 0;
    };
  }, [layout.ready, count, entrance, kick, paint]);

  // repaint on layout / reduced changes
  React.useEffect(() => {
    const S = sim.current;
    if (reduced) {
      for (let i = 0; i < count; i++) {
        S.th[i] = 0; S.om[i] = 0; S.ph[i] = 0; S.pv[i] = 0; S.s[i] = 1; S.sv[i] = 0;
        S.f[i] = S.ft[i]; S.fv[i] = 0; S.dy[i] = 0; S.dv[i] = 0;
      }
    }
    for (let i = 0; i < count; i++) paint(i);
    kick();
  }, [layout, reduced, count, paint, kick]);

  // hidden face is inert (works in React 18 and 19)
  React.useEffect(() => {
    faceEls.current.forEach((pair, i) => {
      const [front, back] = pair ?? [];
      if (front) (front as HTMLElement & { inert: boolean }).inert = !!flipped[i];
      if (back) (back as HTMLElement & { inert: boolean }).inert = !flipped[i];
    });
  }, [flipped]);

  const toggleFlip = React.useCallback(
    (i: number) => {
      setFlipped((prev) => {
        const next = [...prev];
        next[i] = !prev[i];
        const S = sim.current;
        S.ft[i] = next[i] ? 1 : 0;
        if (live.current.reduced) {
          S.f[i] = S.ft[i];
          paint(i);
        } else {
          S.om[i] += (i % 2 ? -1 : 1) * 1.4; // a little twist when it flips
          kick();
        }
        return next;
      });
    },
    [kick, paint],
  );

  const nudge = React.useCallback(
    (i: number, dir: number) => {
      sim.current.om[i] += dir * 2.2;
      kick();
    },
    [kick],
  );

  // ---- pointer: drag, fling, brush ----
  const anchorOf = (i: number) => {
    const col = colEls.current[i];
    if (!col) return null;
    const r = col.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + RAIL_Y };
  };

  const onCardPointerDown = (i: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    if ((renderCard && e.pointerType === "touch") || e.button !== 0 || (e.target as HTMLElement).closest("a,button")) return;
    const a = anchorOf(i);
    if (!a) return;
    const p = pointer.current;
    p.id = e.pointerId;
    p.index = i;
    p.x = e.clientX;
    p.y = e.clientY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    p.lastT = performance.now();
    p.moved = false;
    p.grab = Math.max(40, Math.hypot(e.clientX - a.x, e.clientY - a.y));
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCardPointerMove = (i: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pointer.current;
    if (p.id !== e.pointerId || p.index !== i || live.current.reduced) return;
    const S = sim.current;
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5) {
      p.moved = true;
      S.drag = i;
    }
    if (!p.moved) return;
    const a = anchorOf(i);
    if (!a) return;
    const now = performance.now();
    const dt = Math.max(8, now - p.lastT) / 1000;
    const dx = e.clientX - a.x;
    const dy = Math.max(8, e.clientY - a.y);
    const th = clamp(Math.atan2(dx, dy), -MAX_ANGLE, MAX_ANGLE);
    const prev = S.th[i];
    S.th[i] = th;
    S.om[i] = S.om[i] * 0.4 + ((th - prev) / dt) * 0.6;
    S.s[i] = clamp(Math.hypot(dx, dy) / p.grab, 0.9, 1.22);
    S.sv[i] = 0;
    p.lastT = now;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    kick();
  };

  const onCardPointerUp = (i: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pointer.current;
    if (p.id !== e.pointerId) return;
    const S = sim.current;
    p.id = -1;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (S.drag === i) {
      S.drag = -1;
      S.om[i] = clamp(S.om[i], -9, 9);
      kick();
    } else if (!renderCard && !p.moved && e.type === "pointerup") {
      toggleFlip(i);
    }
  };

  // brushing past a badge with the mouse pushes it
  const brush = React.useRef({ x: 0, t: 0 });
  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || pointer.current.id >= 0 || live.current.reduced) return;
    const now = performance.now();
    const b = brush.current;
    const vx = b.t ? (e.clientX - b.x) / Math.max(8, now - b.t) : 0; // px/ms
    b.x = e.clientX;
    b.t = now;
    if (Math.abs(vx) < 0.05) return;
    for (let i = 0; i < count; i++) {
      const c = cardEls.current[i];
      if (!c) continue;
      const r = c.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const L = live.current.lengths[i] ?? 120;
        sim.current.om[i] = clamp(sim.current.om[i] + vx * 0.9 * (150 / L), -6, 6);
        kick();
      }
    }
  };

  return (
    <section
      {...rest}
      data-slot="lanyard-team"
      className={cx("relative w-full overflow-hidden bg-background text-foreground", className)}
    >
      {(eyebrow || title || description) && (
        <header className="relative z-10 mx-auto flex max-w-2xl flex-col items-center gap-3 px-6 pt-14 text-center">
          {eyebrow && (
            <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-muted-foreground rtl:tracking-normal">{eyebrow}</p>
          )}
          {title && <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>}
          {description && <p className="text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">{description}</p>}
        </header>
      )}

      <div
        ref={stageRef}
        role="list"
        aria-label={railLabel ?? (typeof title === "string" ? title : "Team")}
        onPointerMove={onStagePointerMove}
        className={cx(
          "relative mt-6 w-full",
          layout.scroll ? "snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none]" : "overflow-visible",
        )}
        style={{ height: stageH }}
      >
        <div className="relative flex h-full" style={{ width: layout.scroll ? count * layout.colW : "100%" }}>
          {/* ceiling rail */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0" style={{ top: RAIL_Y - 4 }}>
            <div className="lanyard-cable h-[5px] w-full rounded-full bg-gradient-to-b from-foreground/20 via-foreground/10 to-foreground/25 shadow-[0_6px_14px_-6px_rgba(0,0,0,.35)]" />
          </div>

          {members.map((m, i) => {
            const accent = m.accent ?? PALETTE[i % PALETTE.length];
            const seed = hashString(m.id ?? m.name);
            const number = m.badgeNumber ?? String(seed % 1000).padStart(3, "0");
            const L = lengths[i] ?? 100;
            const isFlipped = !!flipped[i];
            const strapText = `${event} · ${event} · ${event} · ${event} · ${event} · `;
            return (
              <div
                key={m.id ?? `${m.name}-${i}`}
                role="listitem"
                ref={(el) => {
                  colEls.current[i] = el;
                }}
                className="relative h-full shrink-0 snap-center"
                style={{ width: layout.colW }}
              >
                {/* hook */}
                <div ref={el=>{hookEls.current[i]=el;}}
                  aria-hidden="true"
                  className="absolute left-1/2 size-[11px] -translate-x-1/2 rounded-full border-2 border-foreground/30 bg-background"
                  style={{ top: RAIL_Y - 7 }}
                />
                {/* pendulum: strap + card rotate around the hook */}
                <div
                  ref={(el) => {
                    groupEls.current[i] = el;
                  }}
                  className="absolute left-1/2 top-0 will-change-transform"
                  style={{
                    top: RAIL_Y,
                    width: 0,
                    height: L,
                    transformOrigin: "0 0",
                    opacity: entrance ? 0 : 1,
                  }}
                >
                  {/* strap */}
                  <div
                    ref={(el) => {
                      strapEls.current[i] = el;
                    }}
                    aria-hidden="true"
                    className="absolute top-0 overflow-hidden rounded-b-[3px] shadow-[inset_1px_0_0_rgba(255,255,255,.18),inset_-1px_0_0_rgba(0,0,0,.18)]"
                    style={{ left: -strapW / 2, width: strapW, height: L, background: accent, transformOrigin: "50% 0" }}
                  >
                    <span
                      className="absolute left-1/2 top-1 -translate-x-1/2 whitespace-nowrap font-mono font-semibold uppercase text-white/75 [writing-mode:vertical-rl] rtl:font-sans rtl:!tracking-normal"
                      style={{ fontSize: Math.max(7, strapW * 0.62), letterSpacing: "0.18em" }}
                    >
                      {strapText}
                    </span>
                  </div>

                  {/* card, hinged at the clip */}
                  <div
                    ref={(el) => {
                      cardEls.current[i] = el;
                    }}
                    onPointerDown={onCardPointerDown(i)}
                    onPointerMove={onCardPointerMove(i)}
                    onPointerUp={onCardPointerUp(i)}
                    onPointerCancel={onCardPointerUp(i)}
                    className={cx("absolute left-0 cursor-grab select-none active:cursor-grabbing",renderCard?"touch-pan-x":"touch-pan-y")}
                    style={{
                      top: L,
                      width: layout.cardW,
                      height: cardH,
                      transformOrigin: "50% 0",
                      transform: "translate3d(-50%,0,0)",
                      fontSize: layout.cardW / 13.5,
                    }}
                  >
                    {/* clip */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 40 34"
                      className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 text-foreground/55"
                      style={{ top: -layout.cardW * 0.1, width: layout.cardW * 0.2 }}
                    >
                      <rect x="11" y="0" width="18" height="12" rx="3" fill="currentColor" />
                      <rect x="14" y="2.5" width="12" height="2" rx="1" fill="white" fillOpacity=".35" />
                      <path d="M15 11 L15 22 a5 5 0 0 0 10 0 L25 11" fill="none" stroke="currentColor" strokeWidth="2.6" />
                    </svg>

                    {renderCard ? renderCard(m,i) : <>
                    {/* drop shadow, stays flat */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-[8%] -bottom-3 h-6 rounded-[50%] bg-black/25 blur-md dark:bg-black/60"
                    />

                    <div
                      ref={(el) => {
                        innerEls.current[i] = el;
                      }}
                      className="relative size-full [transform-style:preserve-3d]"
                    >
                      {/* FRONT */}
                      <div
                        ref={(el) => {
                          faceEls.current[i] = [el, faceEls.current[i]?.[1] ?? null];
                        }}
                        className="absolute inset-0 flex flex-col overflow-hidden rounded-[1.1em] bg-card text-card-foreground shadow-[0_18px_40px_-18px_rgba(0,0,0,.45)] ring-1 ring-black/5 [backface-visibility:hidden] dark:ring-white/10"
                      >
                        <div
                          className="relative h-[27%] shrink-0 px-[0.9em] pt-[1.5em] text-white"
                          style={{
                            background: `linear-gradient(135deg, ${accent}, color-mix(in oklab, ${accent} 72%, black))`,
                          }}
                        >
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 opacity-25"
                            style={{
                              backgroundImage:
                                "repeating-linear-gradient(-45deg, rgba(255,255,255,.35) 0 1px, transparent 1px 7px)",
                            }}
                          />
                          {/* slot punched for the clip */}
                          <div
                            aria-hidden="true"
                            className="absolute left-1/2 top-[0.55em] h-[0.42em] w-[26%] -translate-x-1/2 rounded-full bg-background shadow-[inset_0_1px_2px_rgba(0,0,0,.45)]"
                          />
                          <div className="relative flex items-center justify-between gap-2 font-mono text-[0.55em] font-semibold uppercase tracking-[0.16em] rtl:font-sans rtl:tracking-normal">
                            <span className="truncate">{event}</span>
                            <span className="opacity-80">No. {number}</span>
                          </div>
                        </div>

                        <div className="relative -mt-[2.1em] flex flex-1 flex-col items-center px-[0.9em] text-center">
                          <div
                            className="grid size-[4.2em] place-items-center overflow-hidden rounded-[1em] text-[1em] font-semibold text-white ring-[0.2em] ring-card"
                            style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${accent} 70%, white), ${accent})` }}
                          >
                            {m.avatar ? (
                              <img src={m.avatar} alt="" draggable={false} loading="lazy" className="size-full object-cover" />
                            ) : (
                              <span aria-hidden="true">{initials(m.name)}</span>
                            )}
                          </div>
                          <p className="mt-[0.6em] line-clamp-1 text-[1.08em] font-semibold leading-tight tracking-tight">{m.name}</p>
                          <p className="mt-[0.2em] line-clamp-1 text-[0.72em] text-muted-foreground">{m.role}</p>
                          {m.location && (
                            <p className="mt-[0.5em] rounded-full border border-border px-[0.6em] py-[0.15em] text-[0.58em] text-muted-foreground">
                              {m.location}
                            </p>
                          )}
                          <div className="mt-auto flex w-full items-end justify-between gap-[0.5em] pb-[0.8em]">
                            <div className="flex min-w-0 flex-col items-start gap-[0.2em]">
                              <span className="font-mono text-[0.48em] uppercase tracking-[0.18em] text-muted-foreground rtl:font-sans rtl:tracking-normal">
                                {labels.access}
                              </span>
                              <Barcode seed={seed} className="h-[1.4em] w-[6.5em] text-foreground/80" />
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleFlip(i)}
                              onKeyDown={(e) => {
                                if (e.key === "ArrowLeft") nudge(i, -1);
                                if (e.key === "ArrowRight") nudge(i, 1);
                              }}
                              aria-label={`${labels.flip}: ${m.name}`}
                              aria-pressed={isFlipped}
                              className="grid size-[1.9em] shrink-0 place-items-center rounded-full border border-border text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <FlipIcon className="size-[0.95em]" />
                            </button>
                          </div>
                        </div>

                        {/* laminate glare */}
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
                          <div
                            ref={(el) => {
                              sheenEls.current[i] = el;
                            }}
                            className="absolute inset-y-0 -left-1/2 w-[200%] mix-blend-soft-light"
                            style={{
                              background:
                                "linear-gradient(105deg, transparent 38%, rgba(255,255,255,.55) 48%, rgba(255,255,255,.1) 53%, transparent 62%)",
                            }}
                          />
                        </div>
                      </div>

                      {/* BACK */}
                      <div
                        ref={(el) => {
                          faceEls.current[i] = [faceEls.current[i]?.[0] ?? null, el];
                        }}
                        className="absolute inset-0 flex flex-col overflow-hidden rounded-[1.1em] bg-card px-[0.9em] pb-[0.8em] pt-[1.5em] text-start text-card-foreground shadow-[0_18px_40px_-18px_rgba(0,0,0,.45)] ring-1 ring-black/5 [backface-visibility:hidden] [transform:rotateY(180deg)] dark:ring-white/10"
                      >
                        <div
                          aria-hidden="true"
                          className="absolute left-1/2 top-[0.55em] h-[0.42em] w-[26%] -translate-x-1/2 rounded-full bg-background shadow-[inset_0_1px_2px_rgba(0,0,0,.45)]"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[0.55em] font-semibold uppercase tracking-[0.16em] rtl:font-sans rtl:tracking-normal" style={{ color: accent }}>
                            {labels.about}
                          </span>
                          <span className="font-mono text-[0.5em] text-muted-foreground">No. {number}</span>
                        </div>
                        <p className="mt-[0.5em] text-[0.9em] font-semibold leading-tight">{m.name}</p>
                        {m.bio && <p className="mt-[0.45em] line-clamp-5 text-[0.64em] leading-relaxed text-muted-foreground">{m.bio}</p>}
                        {m.skills && m.skills.length > 0 && (
                          <ul className="mt-[0.6em] flex flex-wrap gap-[0.3em]">
                            {m.skills.slice(0, 4).map((s) => (
                              <li key={s} className="rounded-full bg-muted px-[0.55em] py-[0.15em] text-[0.55em] text-muted-foreground">
                                {s}
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-auto flex items-end justify-between gap-[0.5em]">
                          <div className="flex min-w-0 flex-col gap-[0.25em]">
                            {(m.links ?? []).slice(0, 3).map((l) => (
                              <a
                                key={l.href + l.label}
                                href={l.href}
                                target="_blank"
                                rel="noreferrer"
                                className="truncate text-[0.62em] font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {l.label}
                                <svg aria-hidden="true" viewBox="0 0 12 12" className="ms-[0.2em] inline size-[0.8em] align-[-0.05em] rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round"><path d="M3.5 8.5l5-5M4.5 3.5h4v4" /></svg>
                              </a>
                            ))}
                          </div>
                          <div className="flex flex-col items-end gap-[0.4em]">
                            <DotCode seed={seed} className="size-[2.6em] text-foreground/80" />
                            <button
                              type="button"
                              onClick={() => toggleFlip(i)}
                              aria-label={`${labels.flipBack}: ${m.name}`}
                              className="grid size-[1.9em] place-items-center rounded-full border border-border text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <FlipIcon className="size-[0.95em]" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                    </>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <span id={`${uid}-hint`} className="sr-only">
        {renderCard ? "Browse the rail and select a destination." : "Drag a badge to swing it, or use the flip button to read the back."}
      </span>
    </section>
  );
}

export default LanyardTeam;
