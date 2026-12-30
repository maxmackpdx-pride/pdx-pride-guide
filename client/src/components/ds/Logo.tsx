// @ts-nocheck
import React from "react";

/* Rebuilt Dec 30 2026 (audit C123): a thin wrapper over the shipped logo
   files on live master. It never types the word out; the brand guide lists
   rebuilding the mark from live type as misuse. */
const CSS = `
.pdxLogo{ display:inline-flex; align-items:center; gap:.6em; text-decoration:none; }
.pdxLogo__img{ display:block; width:var(--_sz,56px); height:var(--_sz,56px);
  border-radius:22.6%; flex:none; }
.pdxLogo__wm{ display:inline-flex; align-items:flex-start; flex:none; }
.pdxLogo__wmImg{ display:block; height:var(--_wh,24px); width:auto; }
.pdxLogo__full{ display:block; height:var(--_fh,72px); width:auto; flex:none; }
.pdxLogo__tm{ font-family:var(--font-display); font-weight:700; font-size:calc(var(--_wh,24px) * .34);
  line-height:1; margin-left:.12em; color:var(--text-hi); }
.pdxLogo--dark .pdxLogo__tm{ color:var(--ink-1000); }
.pdxLogo--full{ gap:0; }
.pdxLogo--stacked{ flex-direction:column; gap:.5em; text-align:center; }
`;
if (typeof document !== "undefined" && !document.getElementById("pdx-logo-css")) {
  const s = document.createElement("style");
  s.id = "pdx-logo-css";
  s.textContent = CSS;
  document.head.appendChild(s);
}

/**
 * Logo, the official lockup: the app face tile + the shipped ZAYLIST
 * wordmark file. Per brand rule the mark always appears with the wordmark
 * unless `variant="icon"`. Files come from live master's client/public:
 *   src         app face   /icons/zaylist-512.png
 *   wordmarkSrc wordmark   /brand/family/zaylist-primary.svg (the header's file)
 *   fullSrc     baked full lockup /logo-wordmark.png
 */
export function Logo({
  variant = "lockup",      // full | lockup | stacked | icon | wordmark
  size = 56,               // icon px; drives wordmark height in lockup/stacked
  tone = "light",          // light (on dark) | dark (on paper)
  tm = true,               // append the ™ beside the wordmark file
  src = "/icons/zaylist-512.png",
  wordmarkSrc = "/brand/family/zaylist-primary.svg",
  fullSrc = "/logo-wordmark.png",
  alt = "Zaylist",
  className = "",
  href,
  ...rest
}) {
  const showIcon = variant !== "wordmark" && variant !== "full";
  const showText = variant !== "icon" && variant !== "full";
  // Wordmark height: about 42% of the tile in a lockup, `size` standalone.
  const wmHeight = variant === "wordmark" ? size : Math.round(size * 0.42);

  const cls = ["pdxLogo", `pdxLogo--${variant}`, `pdxLogo--${tone}`, className]
    .filter(Boolean).join(" ");

  const inner = variant === "full" ? (
    <img className="pdxLogo__full" src={fullSrc} alt="" aria-hidden="true"
      style={{ "--_fh": `${size}px` }} />
  ) : (
    <>
      {showIcon && (
        <img className="pdxLogo__img" src={src} alt="" aria-hidden="true"
          style={{ "--_sz": `${size}px` }} />
      )}
      {showText && (
        <span className="pdxLogo__wm" style={{ "--_wh": `${wmHeight}px` }}>
          <img className="pdxLogo__wmImg" src={wordmarkSrc} alt="" aria-hidden="true" />
          {tm && <sup className="pdxLogo__tm" aria-hidden="true">™</sup>}
        </span>
      )}
    </>
  );

  if (href) {
    return <a className={cls} href={href} aria-label={alt} {...rest}>{inner}</a>;
  }
  return <span className={cls} role="img" aria-label={alt} {...rest}>{inner}</span>;
}
