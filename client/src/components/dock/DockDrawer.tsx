import { useLocation } from 'wouter';
import { discoveryRooms, readRoom, roomPath } from '@shared/discoveryRooms';
import { useWorldSwipe } from '../home/useWorldSwipe';
import { adjacentMapHref } from '../demo-b/fullMap';
import { edgeStart, onTouchAbort, touchBusy } from '@/lib/touchSafety';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { GlassPieceLens } from '@/components/ds/GlassPieceLens';
import './DockDrawer.css';

export type DockStop = 0 | 1 | 2;

/**
 * Drawer locked to the top of the bottom dock (Tucker, Nov 19 2026).
 * A thick lip with three stacked lines sits on the dock; pulling it up
 * opens stop 1, and (when maxStops is 2) a second pull below the first
 * layer opens stop 2 full screen. Closing physics: a normal swipe down
 * from stop 2 STOPS at stop 1 with a slight bounce; only a hard/fast
 * swipe (velocity past threshold) or a second swipe down closes fully.
 */
export default function DockDrawer({
  accent = 'var(--neon-cyan)',
  ariaLabel,
  lipLabel,
  brand,
  stop,
  onStopChange,
  maxStops = 1,
  children,
  fullChildren,
  mapRoom,
  pageControls,
  onPageSwipe,
}: {
  mapRoom?:string;
  pageControls?: ReactNode;
  onPageSwipe?: (direction: number) => void;
  accent?: string;
  ariaLabel: string;
  lipLabel: string;
  brand?: ReactNode;
  stop: DockStop;
  onStopChange: (stop: DockStop) => void;
  maxStops?: 1 | 2;
  /** Stop-1 content (filters / calendar / Placez sections). */
  children: ReactNode;
  /** Stop-2 content, rendered below the stop-1 content at full screen. */
  fullChildren?: ReactNode;
}) {
  const gripRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (restoreFocus.current) gripRef.current?.focus({ preventScroll: true });
    restoreFocus.current = false;
  }, [stop]);
  const changeStop = (next: DockStop) => {
    restoreFocus.current = next !== stop && !!gripRef.current?.parentElement?.contains(document.activeElement);
    onStopChange(next);
  };
  const dragged=useRef(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [bouncing, setBouncing] = useState(false);
  const start = useRef<{ id: number; x: number; y: number; lastY: number; lastT: number; velocity: number; moving: boolean } | null>(null);

  useEffect(() => {
    if (stop !== 2) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [stop]);

  useEffect(() => {
    if (!bouncing) return;
    const timer = window.setTimeout(() => setBouncing(false), 480);
    return () => window.clearTimeout(timer);
  }, [bouncing]);

  const settle = (dy: number, velocity: number) => {
    if (Math.abs(dy) < 6) {
      // Tap on the grip: cycle stops.
      if (stop === 0) changeStop(1);
      else if (stop === 1 && maxStops === 2) changeStop(2);
      else if (stop === 2) changeStop(1);
      else changeStop(0);
      return;
    }
    if (dy < -40) { changeStop(Math.min(maxStops, stop + 1) as DockStop); return; }
    if (dy > 40) {
      if (velocity > 0.55) { changeStop(0); return; } // hard/fast drag: close fully
      if (stop === 2) { setBouncing(true); changeStop(1); return; } // normal swipe: stop at 1, bounce
      changeStop(0);
    }
  };

  const [, navigate] = useLocation();
  const room = readRoom(mapRoom ?? null);
  function cancelGrip() {
    if (!start.current) return;
    dragged.current = true;
    start.current = null;
    setDragging(false);
    setDragY(0);
  }
  useEffect(() => onTouchAbort(cancelGrip), []);
  const swipe = useWorldSwipe({
    count: discoveryRooms.length,
    index: room ? discoveryRooms.indexOf(room) : 0,
    cancelGrip,
    page: onPageSwipe,
    select: index => {
      const next = discoveryRooms[index];
      navigate(next === "hub" ? roomPath("hub") : adjacentMapHref(next), {replace:true});
    },
  });

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0 || touchBusy() ||
      (event.pointerType === "touch" && edgeStart(event.clientX))) { dragged.current = true; return; }
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* older browsers */ }
    dragged.current=false;
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, lastY: event.clientY, lastT: performance.now(), velocity: 0, moving: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s || s.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - s.x);
    const dy = event.clientY - s.y;
    if (!s.moving) {
      if (Math.max(dx, Math.abs(dy)) < 8) return;
      if (Math.abs(dy) < 2 * dx) {
        cancelGrip();
        return;
      }
      s.moving = true;
      setDragging(true);
    }
    const now = performance.now();
    const dt = now - s.lastT;
    if (dt > 0) s.velocity = (event.clientY - s.lastY) / dt;
    s.lastY = event.clientY; s.lastT = now;
    setDragY(dy);
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s || s.id !== event.pointerId) return;
    setDragging(false);
    setDragY(0);
    start.current = null;
    const dy = event.clientY - s.y;
    const dx = Math.abs(event.clientX - s.x);
    dragged.current = s.moving || Math.max(Math.abs(dy), dx) >= 8;
    if (dragged.current && (!s.moving || Math.abs(dy) < 2 * dx)) return;
    // A tap closes on the native click, after touch and mouse compatibility events finish.
    if(!mapRoom || dragged.current)settle(dy, s.velocity);
  };

  const grip = (
    <button
      type="button"
      className="dock-drawer__grip"
      ref={gripRef}
      aria-label={mapRoom ? (stop?'Close ':'Open ')+ariaLabel : stop === 0 ? `Open ${ariaLabel}` : stop === 2 ? 'Pull down to shrink or close' : maxStops === 2 ? 'Pull up for full screen, down to close' : 'Pull down to close'}
      aria-expanded={stop > 0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={cancelGrip} onLostPointerCapture={cancelGrip}
      onClick={event => { if (event.detail === 0 || (mapRoom && !dragged.current)) settle(0, 0); }}
      onKeyDown={event => {
        if (event.key === 'ArrowUp') { event.preventDefault(); changeStop(Math.min(maxStops, stop + 1) as DockStop); }
        if (event.key === 'ArrowDown') { event.preventDefault(); if (stop === 2) { setBouncing(true); changeStop(1); } else changeStop(0); }
      }}
    >
      {mapRoom && <span className="map-grip-name">{lipLabel}</span>}
      {brand && stop === 0 && <span className="dock-drawer__lip-brand" aria-hidden="true">{brand}</span>}
      {mapRoom && <span className="map-grip-action">{stop ? 'Close' : 'Open'} {stop ? <ChevronDown size={14}/> : <ChevronUp size={14}/>}</span>}
      <span className="dock-drawer__lines" aria-hidden="true"><i /><i /><i /></span>
    </button>
  );

  if(mapRoom)return <section {...(room && stop ? swipe : {})} className="map-room-drawer" data-room={mapRoom} data-open={stop>0}
    aria-label={ariaLabel} style={{'--md-accent':accent} as CSSProperties}
    onKeyDown={e=>{if(e.key==='Escape'&&!e.defaultPrevented&&stop){e.preventDefault();e.stopPropagation();changeStop(0);}}}>
    <div className="map-grip-row">
      {grip}
      {!!stop && pageControls}
    </div>
    <div className="map-room-content" hidden={!stop} inert={!stop}>{children}</div>
  </section>;

  if (stop === 0) {
    return (
      <div className="dock-drawer-lip pdx-glass-rebind" data-glass-piece="mapchrome" style={{ '--piece': accent, '--c': accent } as CSSProperties}>
        {grip}
        {!brand && <span className="dock-drawer-lip__label" aria-hidden="true">{lipLabel}</span>}
      </div>
    );
  }

  return (
    <section
      data-glass-piece="overlay"
      className={`dock-drawer pdx-glass-rebind is-stop${stop}${dragging ? ' is-dragging' : ''}${bouncing ? ' is-bounce' : ''}`}
      style={{ '--piece': accent, '--c': accent, transform: dragY !== 0 ? `translateY(${Math.max(-24, dragY)}px)` : undefined } as CSSProperties}
      role="dialog"
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopPropagation();
        changeStop(stop === 2 ? 1 : 0);
      }}
      aria-modal={stop === 2}
      aria-label={ariaLabel}
    >
      {/* Rim refraction on the 2.0 drawer glass (audit C022, Dec 30 2026):
          the existing lens, gated on CSS.supports("backdrop-filter","url()");
          engines without it keep today's tint + saturate glass. */}
      <GlassPieceLens />
      {grip}
      <div className="dock-drawer__body">
        {brand && <div className="dock-drawer__brand">{brand}</div>}
        {children}
        {stop === 2 && fullChildren}
      </div>
    </section>
  );
}
