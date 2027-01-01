// @ts-nocheck
import React from "react";

const CSS = `
/* M3 slogan label, level, matching the guide's StickerBadge (audit C124,
   Dec 30 2026). The old base rule was scoped to .pdxSticker.pdx-glass-rebind,
   a class this component never set, so no fill or font ever applied. */
.pdxSticker{
  --_bg:var(--lime); --_fg:var(--text-inverse); --_rot:0deg;
  display:inline-flex; min-height:40px; align-items:center; transform:none;
  font-family:var(--font-display); font-weight:900; text-transform:uppercase;
  letter-spacing:.04em; line-height:1;
  padding:0 18px; border-radius:12px;
  background:var(--_bg); color:var(--_fg);
  border:0;
  box-shadow:0 1px 2px rgba(0,0,0,.5),0 2px 6px 2px rgba(0,0,0,.3);
}
.pdxSticker:hover{ transform:none; }
.pdxSticker--sm{ min-height:32px; font-size:.9rem; padding:0 14px; }
.pdxSticker--md{ font-size:1.4rem; }
.pdxSticker--lg{ min-height:48px; font-size:2.2rem; padding:0 24px; border-radius:16px; }

/* fills */
.pdxSticker--lime{ --_bg:var(--lime); --_fg:var(--text-inverse); }
.pdxSticker--pink{ --_bg:var(--pink); --_fg:var(--text-inverse); }
.pdxSticker--cyan{ --_bg:var(--cyan); --_fg:var(--text-inverse); }
.pdxSticker--purple{ --_bg:var(--purple); --_fg:#fff; }
.pdxSticker--yellow{ --_bg:var(--yellow); --_fg:var(--text-inverse); }
.pdxSticker--rainbow{ --_fg:var(--text-inverse); background:var(--grad-rainbow); }
/* paper/outline treatment */
.pdxSticker--paper{ --_bg:var(--paper); --_fg:var(--ink-1000); }
.pdxSticker--outline{ background:transparent; color:var(--_oc,var(--lime));
  border:2px solid var(--_oc,var(--lime)); box-shadow:none; }
`;
if (typeof document !== "undefined" && !document.getElementById("pdx-sticker-css")) {
  const s = document.createElement("style");
  s.id = "pdx-sticker-css";
  s.textContent = CSS;
  document.head.appendChild(s);
}

/**
 * StickerBadge, the elevated Material 3 slogan label. Chunky Zaylist display
 * type on a fluorescent container. `rotate` is a compatibility prop: labels
 * stay level and ignore it.
 */
export function StickerBadge({
  children,
  color = "lime",
  size = "md",
  rotate = -4,
  className = "",
  style = {},
  ...rest
}) {
  const cls = ["pdxSticker", `pdxSticker--${color}`, `pdxSticker--${size}`, className]
    .filter(Boolean).join(" ");
  return (
    <span className={cls} style={style} {...rest}>
      {children}
    </span>
  );
}
