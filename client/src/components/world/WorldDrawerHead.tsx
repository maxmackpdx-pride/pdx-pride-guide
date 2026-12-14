import { useLayoutEffect, useRef, type ReactNode } from "react";
import { prefersStillMotion } from "@/lib/motion";
import "./WorldDrawerHead.css";

/**
 * The one head every World drawer shares (design library rule DS-021,
 * ruled by Tucker on 14 Dec 2026).
 *
 * Order: a 44px top bar that never scrolls away, with the world's one
 * primary action on the left; the wordmark art full bleed at 115% of the
 * drawer width; then one tab row with its rule. As the drawer scrolls up
 * the art band closes by the scroll distance, and the wordmark shrinks to
 * 46px and slides into the right end of the top bar. Calm mode and
 * reduced motion snap between the two states.
 */
/** Pixel sizes of the rev4 wordmarks in /brand/tour/rev4. */
export const WORLD_ART = {
  afterz: [1120, 515], eventz: [1120, 574], gigz: [1120, 573], glitz: [1120, 552],
  mizzed: [1120, 563], needz: [1120, 520], "our-hauz": [1120, 707], outzide: [1120, 530],
  placez: [1096, 720], ridez: [1120, 457], scenez: [1120, 690], zaydark: [1120, 517],
} as const;
export type WorldArt = keyof typeof WORLD_ART;

type Props = {
  asset: WorldArt;
  name: string;
  action?: ReactNode;
  children?: ReactNode;
};

const BAR = 44;
const ZOOM = 1.15;
const DOCKED = 46;
const EDGE = 16;
// The band crops the art's glow padding top and bottom, as in the mockup
// (237px band for a 272px tall Placez wordmark at a 360px drawer).
const BAND = 0.87;

export default function WorldDrawerHead({ asset, name, action, children }: Props) {
  const [artWidth, artHeight] = WORLD_ART[asset];
  const head = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    const el = head.current;
    const img = image.current;
    const section = el?.parentElement;
    const scroller = el?.closest<HTMLElement>(".mobile-home__body");
    if (!el || !img || !section || !scroller) return;
    const ratio = artWidth / artHeight;
    let width = 0, band = 0, start = 0, frame = 0;

    const place = () => {
      frame = 0;
      let p = band ? Math.min(1, Math.max(0, (scroller.scrollTop - start) / band)) : 0;
      if (prefersStillMotion()) p = p < 0.5 ? 0 : 1;
      const w0 = width * ZOOM, h0 = w0 / ratio;
      const l0 = (width - w0) / 2, t0 = BAR + (band - h0) / 2;
      const w1 = DOCKED * ratio;
      const l1 = width - EDGE - w1 + 4, t1 = band + (BAR - DOCKED) / 2;
      const l = l0 + (l1 - l0) * p, t = t0 + (t1 - t0) * p, scale = (w0 + (w1 - w0) * p) / w0;
      el.style.setProperty("--wdh-shift", (band * p).toFixed(1) + "px");
      el.dataset.docked = p === 1 ? "true" : "false";
      img.style.transform = `translate(${l.toFixed(1)}px, ${t.toFixed(1)}px) scale(${scale.toFixed(4)})`;
    };
    const measure = () => {
      const s = scroller.getBoundingClientRect();
      const box = section.getBoundingClientRect();
      const css = getComputedStyle(section);
      const contentLeft = box.left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft);
      const innerLeft = s.left + scroller.clientLeft;
      width = scroller.clientWidth;
      band = Math.round(width * ZOOM / ratio * BAND);
      start = box.top + parseFloat(css.borderTopWidth) + parseFloat(css.paddingTop) - (s.top + scroller.clientTop) + scroller.scrollTop;
      el.style.marginLeft = -(contentLeft - innerLeft) + "px";
      el.style.width = width + "px";
      el.style.setProperty("--wdh-band", band + "px");
      img.style.width = width * ZOOM + "px";
      place();
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(place); };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(scroller);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      resize.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [artWidth, artHeight]);

  return <div className="wdh" ref={head}>
    <div className="wdh-bar">{action}</div>
    <div className="wdh-band" aria-hidden="true" />
    <img className="wdh-art" ref={image} src={"/brand/tour/rev4/" + asset + ".webp"} alt={name} width={artWidth} height={artHeight}
      decoding="async" draggable={false} />
    {children && <div className="wdh-tabs">{children}</div>}
  </div>;
}
