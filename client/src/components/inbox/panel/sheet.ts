// Shared design constants for the Inbox bottom-sheet, ported verbatim from the
// Zaylist "Member / Admin / Owner Inbox" design handoff. Values are the
// final source of truth for this surface.

export const C = {
  // surfaces
  page: "#070708",
  sheet: "#0d0d10",
  nav: "#0a0a0a",
  card: "#0c0c0f",
  list: "#101014",
  inset: "#101014",
  inset2: "#0d0d10",
  hover: "#1c1c22",
  seg: "#24242c",
  // borders / dividers
  border: "#1c1c22",
  border2: "#1c1c22",
  border3: "#24242c",
  borderFaint: "#17171d",
  divider: "#1c1c22",
  // neons
  lime: "#D4FF00",
  limeSoft: "#D4FF00",
  cyan: "#19e3ff",
  cyan2: "#00FFFF",
  magenta: "#ff1fa0",
  magenta2: "#FF1FA0",
  orange: "#ff8c00",
  purple: "#b06bff",
  green: "#2BFF00",
  red: "#FF4D4D",
  blueCyan: "#38d9ff",
  // text
  heading: "#fff",
  body: "#d8d8e0",
  body2: "#e0e5ec",
  muted: "#999999",
  muted2: "#c8c4bb",
  meta: "#8a8a94",
  faint: "#666666",
  faint2: "#5c5c66",
  dim: "#3a3a44",
} as const;

export const MONO = "ui-monospace,Menlo,monospace";
// horizontal bar-chart rows: [label, value, optional display]
export function hbars(
  rows: Array<[string, number, string?]>,
  color: string,
  suffix?: string,
) {
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return rows.map(([label, val, display]) => ({
    label,
    display: display != null ? display : suffix ? `${val}${suffix}` : String(val),
    width: `${Math.max(2, Math.round((val / max) * 100))}%`,
    color,
  }));
}
