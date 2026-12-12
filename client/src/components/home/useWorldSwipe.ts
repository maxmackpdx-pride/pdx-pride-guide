import { useEffect, useRef, type DragEvent, type MouseEvent, type PointerEvent } from "react";
import { edgeStart, onTouchAbort, touchBusy } from "@/lib/touchSafety";
import { discoveryRooms } from "@shared/discoveryRooms";

type Contact = {
  id: number; index: number; x: number; y: number; at: number; horizontal: boolean;
};
type Actions = {
  index: number;
  select: (index: number) => void;
  preview?: (offset: number | null) => void;
  cancelGrip?: () => void;
  // In the older map sheets, a deliberate slow drag still pages locally.
  page?: (direction: number) => void;
};

function localGesture(target: Element, root: HTMLElement) {
  if (!root.contains(target) || target.closest(
    'input,textarea,select,[contenteditable]:not([contenteditable=false]),dialog,[role=dialog],[role=slider],.mobile-world-dock,.b-map,.maplibregl-map,[data-local-gesture],[draggable=true]'
  )) return true;
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.classList.contains("world-tour__rail")) return false;
    if (el.matches(".mobile-home__grip,.dock-drawer__grip")) return false;
    const style = getComputedStyle(el);
    if (style.touchAction === "none" ||
        (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(style.overflowX))) return true;
  }
  return false;
}

// Capture on the shell so links, artwork and the handle all have one owner.
// Leave taps alone until horizontal intent wins. A swipe commits only on lift.
export function useWorldSwipe({index, select, preview, cancelGrip, page}: Actions) {
  const contact = useRef<Contact | null>(null);
  const suppressUntil = useRef(0);

  function abort() {
    const wasMoving = contact.current?.horizontal;
    contact.current = null;
    if (wasMoving) preview?.(null);
  }
  useEffect(() => onTouchAbort(abort), [preview]);

  function start(e: PointerEvent<HTMLElement>) {
    suppressUntil.current = 0;
    if (contact.current) abort();
    if (!e.isPrimary || e.button !== 0 || e.defaultPrevented || touchBusy() ||
        (e.pointerType === "touch" && edgeStart(e.clientX)) ||
        !(e.target instanceof Element) || localGesture(e.target, e.currentTarget)) return;
    contact.current = {id:e.pointerId,index,x:e.clientX,y:e.clientY,at:e.timeStamp,horizontal:false};
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d = contact.current;
    if (!d || e.pointerId !== d.id) return;
    if (d.index !== index || touchBusy()) return abort();
    const dx = d.x - e.clientX, dy = Math.abs(e.clientY - d.y);
    if (!d.horizontal) {
      if (Math.max(Math.abs(dx), dy) < 8) return;
      if (Math.abs(dx) < 1.45 * dy) return abort();
      d.horizontal = true;
      cancelGrip?.();
      try { e.currentTarget.setPointerCapture(d.id); } catch { /* contact already ended */ }
    }
    const step = Math.max(96, Math.min(240, e.currentTarget.clientWidth * .42));
    preview?.(Math.min(1, Math.max(-1, dx / step)));
  }
  function end(e: PointerEvent<HTMLElement>) {
    const d = contact.current;
    if (!d || d.id !== e.pointerId) return;
    abort();
    if (d.index !== index || touchBusy() || e.defaultPrevented) return;
    const dx = d.x - e.clientX, dy = Math.abs(e.clientY - d.y);
    if (d.horizontal) suppressUntil.current = e.timeStamp + 450;
    if (Math.abs(dx) < Math.max(32, 1.55 * dy)) return;
    const duration = Math.max(0, e.timeStamp - d.at);
    const direction = Math.sign(dx);
    const quick = duration <= 430 && Math.abs(dx) >= duration * .32;
    if (page && !quick) {
      if (Math.abs(dx) >= 56) page(direction);
      return;
    }
    if (!quick && Math.abs(dx) < Math.max(84, Math.min(165, e.currentTarget.clientWidth * .25))) return;
    suppressUntil.current = e.timeStamp + 450;
    cancelGrip?.();
    const count = discoveryRooms.length;
    select((index + direction + count) % count);
  }
  function click(e: MouseEvent<HTMLElement>) {
    if (e.detail && e.timeStamp < suppressUntil.current) {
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
    onPointerDownCapture:start, onPointerMoveCapture:move, onPointerUpCapture:end,
    onPointerCancelCapture:abort, onLostPointerCaptureCapture:(e:PointerEvent<HTMLElement>) => {
      if (e.currentTarget === e.target && contact.current?.id === e.pointerId) abort();
    },
    onClickCapture:click,
  };
}
