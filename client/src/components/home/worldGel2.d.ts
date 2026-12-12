export interface GelState {
  band?: HTMLElement | null;
  target: number;
  disp: number;
  vel: number;
  lag: number;
  press: number;
  pulseAt: number;
}

export function createWorldGel(reduced: boolean): (
  canvas: HTMLCanvasElement,
  now: number,
  state: GelState,
  moving: boolean,
  sound: (frequency: number, duration: number, gain: number) => void,
) => void;
