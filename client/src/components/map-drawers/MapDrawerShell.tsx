/**
 * Five Map Drawers — the shell every room mounts inside.
 *
 * Owns: the sheet, the header (room wordmark + name), the LIP PAGER (the
 * house page control: left lip goes back a page, right lip goes forward;
 * a room with one page — ZayDark — has its right lip disabled), the
 * two-page viewport (horizontal page movement, vertical scroll only
 * inside a page), horizontal swipe between pages, and the sub-page layer
 * (category pages open over the room page and close back to exactly where
 * the member was, Escape included).
 *
 * The shell knows nothing about room content. Rooms pass pages in.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MAP_STRIP_VEIL, type MapDrawerRoom } from "./config";

export type DrawerPage = { id: string; label: string; node: ReactNode };
export type DrawerSubPage = { id: string; title: string; node: ReactNode } | null;

export function MapDrawerShell({
  room,
  pages,
  sub,
  onCloseSub,
}: {
  room: MapDrawerRoom;
  pages: DrawerPage[];
  sub: DrawerSubPage;
  onCloseSub: () => void;
}) {
  const [page, setPage] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const shell=useRef<HTMLElement>(null);
  const last = pages.length - 1;

  const go = useCallback(
    (next: number) => setPage(Math.max(0, Math.min(last, next))),
    [last],
  );

  useEffect(() => {
    if (!sub) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !shell.current?.closest("[hidden]")) onCloseSub();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sub, onCloseSub]);

  return (
    <section
      ref={shell} className="md-sheet"
      data-room={room.id}
      style={{ ["--md-accent" as string]: room.accentVar }}
      aria-label={`${room.name} drawer`}
    >
      <header className="md-head">
        <span className="md-wordmark" aria-hidden="true">{room.name}</span>
        <span className="md-page-name" role="status">
          {sub ? sub.title : pages[page]?.label}
        </span>
        {/* Lip pager. The lips ARE the page control — no text labels. */}
        <div className="md-lips" role="group" aria-label="Drawer pages">
          <button
            type="button"
            className="md-lip md-lip--prev"
            aria-label="Previous drawer page"
            disabled={page === 0 || !!sub}
            onClick={() => go(page - 1)}
          >
            ‹
          </button>
          <button
            type="button"
            className="md-lip md-lip--next"
            aria-label="Next drawer page"
            disabled={page === last || !!sub}
            onClick={() => go(page + 1)}
          >
            ›
          </button>
        </div>
      </header>

      <div
        className="md-viewport"
        onPointerDown={e => {
          touch.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={e => {
          const start = touch.current;
          touch.current = null;
          if (!start || sub) return;
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) {
            go(page + (dx < 0 ? 1 : -1));
          }
        }}
      >
        <div
          className="md-track"
          style={{ transform: `translateX(-${page * 100}%)` }}
        >
          {pages.map(p => (
            <div className="md-page" key={p.id} inert={!!sub || pages[page]?.id !== p.id} aria-hidden={!!sub || pages[page]?.id !== p.id}>
              <div className="md-scroll">{p.node}</div>
            </div>
          ))}
        </div>

        {sub && (
          <div className="md-sub" role="dialog" aria-label={sub.title}>
            <div className="md-sub__bar">
              <button type="button" className="md-sub__back" onClick={onCloseSub}>
                ‹ Back
              </button>
              <span className="md-sub__title">{sub.title}</span>
            </div>
            <div className="md-scroll md-sub__scroll">{sub.node}</div>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * The COMING SOON veil. Launch state for Afterz + ZayDark: it covers the
 * MAP STRIP ONLY (the map area left visible above the drawer sheet) and
 * never the drawer — the drawer below stays fully visible and
 * interactive. Pointer events pass through; the map underneath is not
 * live yet for these rooms, so there is nothing to block. Lift it per
 * room in config.ts (MAP_STRIP_VEIL).
 */
export function MapStripVeil({ room }: { room: MapDrawerRoom }) {
  if (!MAP_STRIP_VEIL[room.id]) return null;
  return (
    <div
      className="md-veil"
      data-room={room.id}
      style={{ ["--md-accent" as string]: room.accentVar }}
      aria-hidden="true"
    >
      <span className="md-veil__word">{room.name}</span>
      <span className="md-veil__soon">COMING SOON</span>
    </div>
  );
}
