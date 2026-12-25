import { useEffect, useRef } from "react";
import { usePageSeo } from "@/hooks/usePageSeo";
import "@/components/ds/tokens/about-redesign.css";
import htmlRaw from "./content.html?raw";
import "./abr.css";
import { mountAboutRedesign } from "./mount";

// The About drawer redesign, ported by copy from the Muse space build
// (~/workspace/ts-spaces/about-zaylist-drawer-redesign): content.html is the
// space page's drawer content verbatim, abr.css is its stylesheet scoped
// under .abr, mount.ts is its content script root-scoped. Only mechanics
// were adapted (asset base, scroll element, unmount teardown).
const BASE = import.meta.env.BASE_URL + "about-redesign/";
const HTML = htmlRaw.replaceAll("@@ABR@@", BASE);

export default function AboutRedesign() {
  usePageSeo(
    "About Zaylist | Queer Portland, connected",
    "From Portland’s first community Pride Guide to what Zaylist is building next.",
  );
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const scroller =
      root.closest<HTMLElement>(".mobile-home__body") ?? root;
    return mountAboutRedesign(root, scroller, BASE);
  }, []);
  return (
    <div
      className="abr"
      ref={ref}
      dangerouslySetInnerHTML={{ __html: HTML }}
    />
  );
}
