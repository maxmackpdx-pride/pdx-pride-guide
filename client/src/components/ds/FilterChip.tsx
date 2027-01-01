// @ts-nocheck
import React from "react";

/* FilterChip = Anton uppercase, outlined rectangle, near-square corners.
   Default: gray outline. Selected: fills (or outlines) in the accent color.
   Matches the events-page filter row and the places category row. */
const CSS = `
.pdxChip{
  display:inline-flex; align-items:center; gap:8px; min-height:44px;
  padding:9px 15px 7px;
  font-family:var(--font-display); font-weight:700; font-size:var(--chrome-sm);
  letter-spacing:.05em; text-transform:uppercase; white-space:nowrap;
  background:transparent; color:var(--text-mid);
  border:2px solid var(--border-strong); border-radius:4px; cursor:pointer;
  transition:transform var(--dur-fast) var(--ease-spring),
             border-color var(--dur-base) var(--ease-out),
             background var(--dur-base) var(--ease-out),
             color var(--dur-base) var(--ease-out),
             box-shadow var(--dur-base) var(--ease-out);
}
.pdxChip:focus-visible{
  outline:3px solid var(--chrome-focus, rgba(0,255,255,.72));
  outline-offset:3px;
}
.pdxChip:hover{ border-color:var(--_c,var(--lime)); color:var(--text-hi); }
.pdxChip:active{ transform:scale(var(--press-scale)); }

/* selected, outline look (like "ALL") */
.pdxChip[aria-pressed="true"].pdx-glass-rebind{
  --c:var(--_c,var(--lime));
  color:var(--_c,var(--lime)); border-color:var(--_c,var(--lime));
  box-shadow:var(--chrome-keyline), var(--chrome-bevel-dark), var(--neon-bloom);
}
/* selected, fill look (opt-in) */
.pdxChip--fill[aria-pressed="true"]{
  color:var(--text-inverse); background:var(--_c,var(--lime)); border-color:var(--_c,var(--lime));
}
.pdxChip--fill[aria-pressed="true"] .pdxChip__count{ color:var(--text-inverse); opacity:.75; }

.pdxChip__count{ font-family:var(--font-body); font-weight:var(--fw-bold);
  font-size:.6875rem; color:var(--text-faint); }
.pdxChip[aria-pressed="true"] .pdxChip__count{ color:var(--_c,var(--lime)); opacity:.9; }
.pdxChip__dot{ width:9px; height:9px; border-radius:var(--radius-pill); background:var(--_c,var(--lime)); flex:none; }

/* size="compact": the 2.0 drawer pill as the one FilterChip's small size
   (audit C047, Dec 30 2026). 36px pill with a 44px tap area, 1px accent
   edge, Barlow 700 12px, 7px dot; picked = accent 28% fill + inset ring. */
.pdxChip--compact{
  position:relative; flex:none; min-height:36px; gap:5px; padding:5px 9px;
  border:1px solid var(--_c,var(--lime)); border-radius:var(--radius-pill);
  background:var(--z-black); color:var(--text-hi);
  font:700 12px/1 var(--font-body); letter-spacing:normal; text-transform:none;
}
.pdxChip--compact::after{ content:""; position:absolute; inset:-4px 0; }
.pdxChip--compact:hover{ border-color:var(--_c,var(--lime)); }
.pdxChip--compact .pdxChip__dot{ width:7px; height:7px; }
.pdxChip--compact[aria-pressed="true"]{
  color:var(--text-hi); border-color:var(--_c,var(--lime));
  background:color-mix(in srgb, var(--_c,var(--lime)) 28%, var(--z-black));
  box-shadow:inset 0 0 0 1px var(--_c,var(--lime));
}
.pdxChip--compact:focus-visible{ outline:2px solid var(--_c,var(--lime)); outline-offset:1px; }
`;
if (typeof document !== "undefined" && !document.getElementById("pdx-chip-css")) {
  const s = document.createElement("style");
  s.id = "pdx-chip-css";
  s.textContent = CSS;
  document.head.appendChild(s);
}

const ACCENTS = { lime:"var(--lime)", pink:"var(--pink)", cyan:"var(--cyan)", green:"var(--green)",
  orange:"var(--orange)", purple:"var(--purple)", amber:"var(--amber)" };

/* With no accent, a chip takes its room's own accent (the board shell's
   --page-accent, e.g. Giftz gold #FFDD00), not a fixed lime or pink
   (audit C125, Dec 30 2026). Lime stays the fallback outside a room. */
const ROOM_ACCENT = "var(--page-accent, var(--lime))";

/** FilterChip, toggleable Anton filter pill for events + places filters. */
export function FilterChip({
  children,
  selected = false,
  onToggle,
  accent,
  fill = false,
  count,
  showDot = false,
  size = "default",
  className = "",
  ...rest
}: {
  children?: React.ReactNode;
  selected?: boolean;
  onToggle?: () => void;
  accent?: string;
  fill?: boolean;
  count?: number | string | null;
  showDot?: boolean;
  /** "default" (44px square chip) or "compact" (the 2.0 drawer pill). */
  size?: "default" | "compact";
  className?: string;
  [key: string]: unknown;
}) {
  const cls = ["pdxChip", size === "compact" ? "pdxChip--compact" : "", fill ? "pdxChip--fill" : "", className].filter(Boolean).join(" ");
  return (
    <button type="button" className={cls} aria-pressed={selected} onClick={onToggle}
      style={{ "--_c": (accent && (ACCENTS[accent] || accent)) || ROOM_ACCENT }} {...rest}>
      {showDot && <span className="pdxChip__dot" />}
      {children}
      {count != null && <span className="pdxChip__count">{count}</span>}
    </button>
  );
}
