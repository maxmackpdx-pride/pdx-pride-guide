export type Stop = "full" | "half" | "header" | "peek";
export interface Travel {
  id: number;
  top: number;
  y: number;
  min: number;
  half: number;
  max: number;
  moved: boolean;
  lastTime: number;
  lastY: number;
  speed: number;
}

// Read the same responsive limits CSS uses, once at the start of a drag.
export function sheetBounds(stops: HTMLElement) {
  const min = parseFloat(getComputedStyle(stops).getPropertyValue("--rim-clearance"));
  const half = stops.offsetTop;
  return { min, half, max: half + stops.offsetHeight };
}

export function visibleHeader(body: HTMLElement | null): number {
  const art = body?.querySelector<HTMLImageElement>('img[src^="/brand/tour/"]');
  if (!body || !art || !art.offsetHeight) return 0;
  const bottom = art.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop;
  return Math.ceil(bottom) + 8;
}

export function releaseTop(travel: Travel, y: number) {
  return Math.max(travel.min, Math.min(travel.max, travel.top + y - travel.y));
}

export function settle(travel: Travel, top: number, header: number, time: number, homeStop?: Stop): Stop {
  const { min, half, max } = travel;
  const distance = top - travel.top;
  const velocity = time - travel.lastTime > 90 ? 0 : travel.speed;
  const fling = Math.abs(distance) >= 24 && Math.abs(velocity) >= .65 && distance * velocity > 0;
  const stops: [Stop, number][] = [["full", min], ["half", half], ["peek", max]];
  if (header > 0 && max - header > half + 32) stops.push(["header", max - header]);
  function nearest(y: number) {
    return stops.reduce((a, b) => Math.abs(a[1] - y) <= Math.abs(b[1] - y) ? a : b)[0];
  }
  const landing = nearest(top);
  // A pull that reaches half should stay there even at speed. A flick
  // starting at half can still leave it. Never steal a closer header stop.
  const flickFromHalf = fling && Math.abs(travel.top - half) <= 1;
  if (landing === "half" && Math.abs(top - half) <= 48 && !flickFromHalf) return "half";

  // Home and Hub move one stop per short directional pull.
  if (homeStop) {
    if (landing !== homeStop || Math.abs(distance) <= 35) return landing;
    return homeStop === "half" ? (distance < 0 ? "full" : "peek") : "half";
  }
  if (fling) return velocity < 0 ? "full" : "peek";
  return nearest(top + velocity * 100);
}
