import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, ChevronRight, X } from "lucide-react";
import { useModalA11y } from "@/hooks/useModalA11y";
import "./AuthModal.css";

export function AccessCard({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return <button type="button" className="access-card" aria-label={title} onClick={onClick}>
    <span><strong>{title}</strong><span>{detail}</span></span>
    <ChevronRight size={20} aria-hidden />
  </button>;
}

export function AccessFrame({ screen, label, kicker, title, intro, children, onClose, target }: {
  screen: string; label: string; kicker: string; title: string; intro: string; children: ReactNode;
  onClose: () => void; target?: Element;
}) {
  const prism = useId();
  const ref = useModalA11y({ onClose });
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const h = heading.current;
    h?.focus({ preventScroll: true });
    const panel = h?.closest(".pdx-auth-panel");
    if (panel) panel.scrollTop = 0;
  }, [screen]);
  return createPortal(
    <div className="pdx-auth-scrim" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pdx-auth-panel" data-glass-piece="overlay" data-access={screen} ref={ref} role="dialog" aria-modal="true"
        aria-label={label} tabIndex={-1} onClick={e=>e.stopPropagation()}>
        <div className="access-mast">
          <img src="/brand/family/zaylist-primary.svg" alt="Zaylist" width="148" height="51" />
          <button type="button" className="access-close" aria-label="Close" onClick={onClose}><X size={21} aria-hidden /></button>
          <svg viewBox="0 0 400 48" preserveAspectRatio="none" aria-hidden>
            <path className="access-seam" d="M0 46 Q0 22 24 22 H376 Q400 22 400 46" />
          </svg>
          <svg className="access-prism" viewBox="0 0 188 48" aria-hidden>
            <defs>
              <linearGradient id={prism}>
                <stop stopColor="var(--text-hi)"/><stop offset=".2" stopColor="var(--neon-magenta)"/>
                <stop offset=".36" stopColor="var(--neon-orange)"/><stop offset=".51" stopColor="var(--neon-yellow)"/>
                <stop offset=".67" stopColor="var(--neon-cyan)"/><stop offset=".82" stopColor="var(--panel-purple)"/>
                <stop offset="1" stopColor="var(--text-hi)"/>
              </linearGradient>
            </defs>
            <path fill="none" strokeLinecap="round" strokeWidth="6" stroke={"url(#" + prism + ")"}
              d="M4 22 H39 Q48 22 57 14 C69 3 79 5 94 22 S130 44 130 22 S109 5 94 22 S58 44 58 22 S78 5 94 22 S118 41 131 30 Q140 22 149 22 H184"/>
          </svg>
        </div>
        <div className="access-sheet">
          <div className="access-step">
            <div className="access-kicker">{kicker}</div>
            <a href="/needz?door=talk" target="_blank" rel="noopener noreferrer"
              aria-label="Talk to someone in Needz (opens a new tab)">
              Talk to someone <ArrowUpRight size={16} aria-hidden />
            </a>
          </div>
          <h2 ref={heading} tabIndex={-1} data-modal-initial-focus>{title}</h2>
          <p className="access-intro">{intro}</p>
          {children}
        </div>
      </div>
    </div>, target ?? document.body,
  );
}
