import { ActiveDrawer, VisitHost } from '../home/DrawerHistory';
import { createContext, useContext, useState, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BoardCardInline } from '../board/BoardCardContinuity';
import './CardStage.css';

export const InDrawer = createContext(false);

/** The top bar and dock can change height with viewport, safe area and navigation. */
export function CardStage({ children, front = false, onClose, className = '', suspended = false }: {
  children: ReactNode;
  front?: boolean;
  onClose: () => void;
  className?: string;
  suspended?: boolean;
}) {
  const active = useContext(ActiveDrawer);
  const visit = useContext(VisitHost);
  const drawer = useContext(InDrawer);
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!active || suspended) return;
    const selector = '.site-header, .site-hub-mtop, .z-mobile-dock, .mobile-world-dock';
    const bars = () => document.querySelectorAll<HTMLElement>(selector);
    const measure = () => {
      const viewport = document.documentElement.clientHeight;
      if (frame.current?.classList.contains('placez-stage')) {
        frame.current.style.setProperty('--placez-viewport', window.innerWidth + 'px');
      }
      let top = parseFloat(document.documentElement.style.getPropertyValue('--site-header-sticky-edge')) || 0;
      let bottom = 0;
      for (const bar of bars()) {
        const rect = bar.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= viewport) continue;
        if (bar.matches('.z-mobile-dock, .mobile-world-dock')) bottom = Math.max(bottom, viewport - rect.top);
        else if (rect.top < viewport / 3) top = Math.max(top, rect.bottom);
      }
      frame.current?.style.setProperty('--card-stage-top', top + 'px');
      frame.current?.style.setProperty('--card-stage-bottom', bottom + 'px');
      if (drawer) frame.current?.style.setProperty('--card-viewport-height', Math.max(0, viewport - bottom - top) + 'px');
    };
    const observer = new ResizeObserver(measure);
    const observeBars = () => {
      observer.disconnect();
      bars().forEach(bar => observer.observe(bar));
    };
    observeBars();
    // The map package attaches its dock in a separate, asynchronous React root.
    const chrome = drawer || !!frame.current?.querySelector(':scope > .evz-x') || className === 'outz-family-stage' ? new MutationObserver(records => {
      if (!records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
        node instanceof Element && (node.matches(selector) || node.querySelector(selector))))) return;
      observeBars();
      measure();
    }) : null;
    chrome?.observe(document.body, {childList: true, subtree: true});
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      chrome?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [className, active, drawer, suspended]);
  return createPortal(
    <div ref={frame} inert={suspended} style={suspended ? {visibility: "hidden"} : undefined}
      data-active={active && !suspended || undefined} data-drawer-card={drawer || className === "outz-family-stage" || undefined} data-local-gesture=""
      className={`zay-card-stage ${front ? 'zay-card-stage--front' : 'zay-card-stage--expanded'} ${className}`}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="zay-card-stage__scrim" data-glass-piece="scrim" aria-hidden="true" />
      <BoardCardInline.Provider value={false}>{children}</BoardCardInline.Provider>
    </div>, drawer && visit ? visit : document.body);
}

/** Reuse the family content and its own Back/Close handlers. Only the drawer
 * presentation changes. Standalone pages keep their original layout. */
export function DrawerCard({ children, label, onClose, profile = false, market, className, style, dismiss, suspended }: {
  children: ReactNode;
  label: string;
  onClose?: () => void;
  profile?: boolean;
  dismiss?: () => void;
  suspended?: boolean;
  market?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const drawer = useContext(InDrawer);
  const [trigger] = useState(() => drawer && document.activeElement instanceof HTMLElement
    ? document.activeElement : null);
  const panel = useRef<HTMLDivElement>(null);
  const lastAction = useRef<HTMLButtonElement | null>(null);
  // Hiding the profile makes the browser drop focus before a lazy dialog
  // can remember its opener. Restore only if the dialog left focus on body.
  useLayoutEffect(() => {
    if (!drawer || !profile || suspended || !lastAction.current) return;
    const opener = lastAction.current;
    // A nested modal can release its focus lock after React has removed
    // inert. Retry only while focus is unclaimed, for at most 350 ms.
    const until = performance.now() + 350;
    let frame = requestAnimationFrame(restore);
    function restore() {
      if (!opener.isConnected || !panel.current?.contains(opener)) return;
      if (document.activeElement !== document.body &&
          document.activeElement !== panel.current.querySelector(".drawer-card-close")) return;
      opener.focus({preventScroll:true});
      if (document.activeElement !== opener && performance.now() < until) frame = requestAnimationFrame(restore);
    }
    return () => cancelAnimationFrame(frame);
  }, [drawer, profile, suspended]);
  useLayoutEffect(() => {
    if (!drawer) return;
    const target = trigger;
    if (profile) panel.current?.querySelector('button')?.focus({preventScroll: true});
    return () => {
      if (target?.isConnected) target.focus({preventScroll: true});
    };
  }, [drawer, profile, trigger]);
  if (!drawer) return <>{children}</>;
  // Radix dialogs without onClose keep their own outside dismissal and Escape.
  return <CardStage className="drawer-stage" suspended={suspended} onClose={dismiss ?? onClose ?? (() => {})}>
    <div ref={panel} className="drawer-card-scroll"
      onClickCapture={profile ? event => {
        const button = event.target instanceof Element ? event.target.closest('button') : null;
        if (button && event.currentTarget.contains(button)) lastAction.current = button;
      } : undefined}
      role={onClose ? 'dialog' : undefined} aria-label={onClose ? label : undefined}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented && onClose &&
            event.currentTarget.contains(event.target as Node)) {
          event.preventDefault();
          onClose();
        }
      }}>
      {profile && <button type="button" className="drawer-card-close" onClick={onClose}>Back</button>}
      {profile ? <div className={className} style={style}>{children}</div>
        : market ? <div className="mbm" data-market={market}>{children}</div> : children}
    </div>
  </CardStage>;
}
