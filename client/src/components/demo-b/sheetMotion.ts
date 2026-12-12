// Same projected stop selection as the published drawer-motion.js.
// The header stop is measured from the actual header artwork in the drawer.
export type Stop = "full" | "half" | "header" | "peek";
export interface Travel {
  id: number;
  top: number;
  y: number;
  max: number;
  moved: boolean;
  lastTime: number;
  lastY: number;
  speed: number;
}
export function settle(travel: Travel, top: number, height: number, header: number, time: number): Stop {
  const distance = top - travel.top;
  const velocity = time - travel.lastTime > 90 ? 0 : travel.speed;
  if (Math.abs(distance) >= 10) {
    if (Math.abs(velocity) >= .65) return velocity < 0 ? "full" : "peek";
    if (Math.abs(distance) >= Math.min(160, travel.max * .22)) return distance < 0 ? "full" : "peek";
  }
  const projected = top + velocity * 140;
  const stops: [Stop, number][] = [["full", 0], ["half", height / 2], ["peek", travel.max]];
  if (header && travel.max - header > height / 2 + 32) stops.push(["header", travel.max - header]);
  return stops.reduce((a, b) => Math.abs(a[1] - projected) <= Math.abs(b[1] - projected) ? a : b)[0];
}
