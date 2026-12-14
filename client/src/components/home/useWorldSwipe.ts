import { useCallback, useEffect, useRef, type DragEvent, type MouseEvent, type PointerEvent } from "react";
import { edgeStart, onTouchAbort, touchBusy } from "@/lib/touchSafety";
import { discoveryRooms } from "@shared/discoveryRooms";

type Contact = {
  id: number; index: number; x: number; y: number; at: number; horizontal: boolean;
  root: HTMLElement; held: boolean; offset: number; timer?: number; listeners?: AbortController;
  preview: Actions["preview"]; onScrub: Actions["onScrub"];
};
type Actions = {
  index: number;
  select: (index: number) => void;
  preview?: (offset: number | null) => void;
  cancelGrip?: () => void;
  hold?: boolean;
  worldControls?: boolean;
  onScrub?: (index: number | null, origin: number) => void;
  // In the older map sheets, a deliberate slow drag still pages locally.
  page?: (direction: number) => void;
};

function localGesture(target: Element, root: HTMLElement) {
  if (target.closest(
    'input,textarea,select,video,audio,[contenteditable]:not([contenteditable=false]),dialog,[role=dialog],[role=textbox],[role=slider],.mobile-world-dock,.b-map,.maplibregl-map,[data-local-gesture],[draggable=true]'
  )) return true;
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.classList.contains("world-tour__rail")) return false;
    if (el.matches(".mobile-home__grip,.dock-drawer__grip")) return true;
    const style = getComputedStyle(el);
    if (style.touchAction === "none" ||
        (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(style.overflowX))) return true;
  }
  return false;
}

// Capture on the shell so links, artwork and the handle all have one owner.
// Leave taps alone until horizontal intent wins. A swipe commits only on lift.
export function useWorldSwipe({index, select, preview, cancelGrip, page, hold, worldControls, onScrub}: Actions) {
  const contact = useRef<Contact | null>(null);
  const suppressUntil = useRef(0);
  const count = discoveryRooms.length;

  // Keep the gesture alive through preview rerenders, but never across a
  // committed world change, drawer close or unmount.
  const abort = useCallback(() => {
    const d = contact.current;
    if (!d) return;
    contact.current = null;
    window.clearTimeout(d.timer);
    d.listeners?.abort();
    if (!d.horizontal) return;
    suppressUntil.current = performance.now() + 480;
    if (d.root.hasPointerCapture(d.id)) d.root.releasePointerCapture(d.id);
    d.preview?.(null);
    if (d.held) d.onScrub?.(null, d.index);
  }, []);
  useEffect(() => {
    const off = onTouchAbort(abort);
    return () => { off(); abort(); };
  }, [abort, index, hold, worldControls]);

  function claim(d: Contact) {
    window.clearTimeout(d.timer);
    d.horizontal = true;
    cancelGrip?.();
    try { d.root.setPointerCapture(d.id); } catch { abort(); }
  }

  function start(e: PointerEvent<HTMLElement>) {
    if (contact.current) abort();
    if (!e.isPrimary || e.button !== 0 || e.defaultPrevented || touchBusy()) return;
    suppressUntil.current = 0;
    if ((e.pointerType === "touch" && edgeStart(e.clientX)) ||
        !(e.target instanceof Element) || !e.currentTarget.contains(e.target)) return;
    // Only the drawer shell opts in. The standalone slider still owns its
    // own gestures, as do any unmarked controls in the dock.
    const control = worldControls && e.target.closest("[data-world-control]");
    if (!control && localGesture(e.target, e.currentTarget)) return;
    const d: Contact = {
      id:e.pointerId,index,x:e.clientX,y:e.clientY,at:e.timeStamp,horizontal:false,
      root:e.currentTarget,held:false,offset:0,preview,onScrub,
    };
    contact.current = d;
    const surface = control || (hold && e.target.closest(".mobile-home__sheet"));
    if (!surface) return;

    d.listeners = new AbortController();
    const {signal} = d.listeners;
    window.addEventListener("pointerup", event => {
      if (event.pointerId === d.id && !d.root.contains(event.target as Node)) abort();
    }, {capture:true, signal});
    window.addEventListener("resize", abort, {signal});
    window.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !d.held) return;
      event.preventDefault();
      event.stopPropagation();
      abort();
    }, {capture:true, signal});
    d.root.addEventListener("touchmove", event => {
      if (d.horizontal && event.touches.length === 1 && event.cancelable) event.preventDefault();
    }, {capture:true, passive:false, signal});
    d.timer = window.setTimeout(() => {
      if (contact.current !== d || d.horizontal) return;
      if (touchBusy() || document.hidden || !surface.isConnected || surface.closest("[data-dragging]")) return abort();
      claim(d);
      if (contact.current !== d) return;
      d.held = true;
      d.onScrub?.(d.index, d.index);
      d.preview?.(0);
    }, 300);
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d = contact.current;
    if (!d || e.pointerId !== d.id) return;
    if (d.index !== index || touchBusy()) return abort();
    const dx = d.x - e.clientX, dy = Math.abs(e.clientY - d.y);
    if (!d.horizontal) {
      if (Math.max(Math.abs(dx), dy) < 8) return;
      if (Math.abs(dx) < 2 * dy) return abort();
      claim(d);
      if (contact.current !== d) return;
    }
    if (d.held) {
      const step = Math.max(24, Math.min(62, d.root.clientWidth * .068));
      const limit = Math.floor(count / 2);
      const offset = Math.min(limit, Math.max(-limit, dx / step));
      d.preview?.(offset);
      // A little hysteresis keeps the destination steady at a boundary.
      if (Math.abs(offset - d.offset) > .54) {
        d.offset = Math.round(offset);
        d.onScrub?.((d.index + d.offset + count) % count, d.index);
      }
      return;
    }
    const step = Math.max(96, Math.min(240, e.currentTarget.clientWidth * .42));
    d.preview?.(Math.min(1, Math.max(-1, dx / step)));
  }
  function end(e: PointerEvent<HTMLElement>) {
    const d = contact.current;
    if (!d || d.id !== e.pointerId) return;
    abort();
    if (d.index !== index || touchBusy() || e.defaultPrevented) return;
    if (d.held) {
      if (Math.abs(e.clientX - d.x) < 2 * Math.abs(e.clientY - d.y)) return;
      if (d.offset) select((d.index + d.offset + count) % count);
      return;
    }
    const dx = d.x - e.clientX, dy = Math.abs(e.clientY - d.y);
    if (Math.abs(dx) < Math.max(32, 2 * dy)) return;
    const duration = Math.max(0, e.timeStamp - d.at);
    const direction = Math.sign(dx);
    const quick = duration <= 430 && Math.abs(dx) >= duration * .32;
    if (page && !quick) {
      if (Math.abs(dx) >= 56) page(direction);
      return;
    }
    if (!quick && Math.abs(dx) < Math.max(84, Math.min(165, e.currentTarget.clientWidth * .25))) return;
    suppressUntil.current = performance.now() + 480;
    cancelGrip?.();
    select((index + direction + count) % count);
  }
  function click(e: MouseEvent<HTMLElement>) {
    if (e.detail && performance.now() < suppressUntil.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  // Native image/link dragging can cancel the pointer before the swipe
  // threshold. Preserve ordinary taps and intentionally draggable widgets.
  function dragStart(e: DragEvent<HTMLElement>) {
    if (contact.current && e.target instanceof Element && e.target.closest("img,a[href]")) {
      e.preventDefault();
    }
  }
  return {
    onDragStartCapture:dragStart,
    onContextMenuCapture:(e:MouseEvent<HTMLElement>) => {
      if (contact.current?.held || performance.now() < suppressUntil.current) e.preventDefault();
    },
    onPointerDownCapture:start, onPointerMoveCapture:move, onPointerUpCapture:end,
    onPointerCancelCapture:abort, onLostPointerCaptureCapture:(e:PointerEvent<HTMLElement>) => {
      if (e.currentTarget === e.target && contact.current?.id === e.pointerId) abort();
    },
    onClickCapture:click,
  };
}
