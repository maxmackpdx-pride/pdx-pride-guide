// A one-finger action must yield to any second contact, even if that contact
// starts outside its component or the first has already been pointer-captured.
const listeners = new Set<() => void>();
const pointers = new Set<number>();
let contacts = 0;
let locked = false;
let installed = false;

export function onTouchAbort(callback: () => void): () => void {
  listeners.add(callback);
  return () => { listeners.delete(callback); };
}

function abort() {
  for (const callback of listeners) callback();
}

function zoomed() {
  return typeof window !== "undefined" && (window.visualViewport?.scale ?? 1) > 1.02;
}

export function touchBusy(): boolean {
  return locked || zoomed();
}

function iOS() {
  if (typeof window === "undefined") return false;
  const { userAgent, platform, maxTouchPoints } = window.navigator;
  return /iPhone|iPad|iPod/.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1);
}

export function edgeStart(x: number): boolean {
  return iOS() && (x <= 16 || x >= window.innerWidth - 16);
}

// Some iOS hosts let the page cancel edge navigation only at touchstart.
// Limit this to the outer gutter of our controls. Preserve interactive taps,
// native maps, zoom and the browser's own Back button and history stack.
function guardEdge(event: TouchEvent) {
  if (!event.cancelable || event.touches.length !== 1 || touchBusy() ||
      !edgeStart(event.touches[0].clientX)) return;
  const target = event.target;
  if (!(target instanceof Element) ||
      !target.closest(".mobile-home__sheet,.mobile-world-dock,.map-room-drawer") ||
      target.closest('a,button,input,textarea,select,label,[contenteditable],[role=button],[role=dialog],dialog,video,.maplibregl-map,[data-local-gesture]')) return;
  event.preventDefault();
}

function sync() {
  // These are two views of the same fingers. A browser can cancel the
  // pointer stream when pinch or scroll takes over, before physical lift.
  const count = Math.max(contacts, pointers.size);
  if (!count) locked = false;
  else if (count > 1 && !locked) {
    locked = true;
    abort();
  }
}

function pointer(event: PointerEvent) {
  if (event.pointerType !== "touch") return;
  if (event.type === "pointerdown") pointers.add(event.pointerId);
  else pointers.delete(event.pointerId);
  sync();
  if (event.type === "pointercancel") abort();
}

function touch(event: TouchEvent) {
  contacts = event.touches.length;
  if (!contacts) pointers.clear();
  sync();
  if (event.type === "touchcancel") abort();
}

function reset() {
  pointers.clear();
  contacts = 0;
  locked = false;
  abort();
}

export function installTouchSafety() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const options = { capture: true, passive: true };
  window.addEventListener("pointerdown", pointer, options);
  window.addEventListener("pointerup", pointer, options);
  window.addEventListener("pointercancel", pointer, options);
  window.addEventListener("touchstart", touch, options);
  if (iOS()) document.addEventListener("touchstart", guardEdge, { capture: true, passive: false });
  window.addEventListener("touchend", touch, options);
  window.addEventListener("touchcancel", touch, options);
  window.addEventListener("blur", reset);
  window.addEventListener("pagehide", reset);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reset();
  });
}
