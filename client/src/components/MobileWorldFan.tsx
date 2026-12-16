import { useEffect, useLayoutEffect, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Link } from "wouter";
import { Home, Map, Moon, Mountain, Pin, MapPin, UsersRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import "./MobileWorldFan.css";
import { PLACES_NAV, mapWorldNeedsReload } from "@/lib/siteNav";

export type WorldFanMode = "mapz" | "outzide" | "afterz" | "boardz" | "zaydark";

type World = {
  mode: string;
  href?: string;
  label: string;
  descriptor: string;
  accent: string;
  Icon: LucideIcon;
  x: string;
  y: number;
  delay: number;
};

// The fan keeps the Worlds Dial's own arrangement and words: ZayDark and
// Afterz at the low ends of the arc, Haüz and Outzide mid-arc, Mapz at the
// crown above the MAPZ dock button it is anchored to. Descriptors mirror the
// maps app's Dial tags verbatim. Node icons follow Tucker's fan rulings:
// Mapz is the folded map (magenta kept); Haüz is a cyan push pin on the
// standard black glass disc. The open animation is adapted from the
// "Radial Menu" pattern by @kanchanasw on 21st.dev
// (https://21st.dev/@kanchanasw/components/radial-menu) — a semicircular
// arc fan with spring-pop nodes and a centre-out stagger — re-expressed
// in MobileWorldFan.css with Zaylist tokens and iconography.
export const WORLDS: World[] = [
  { mode: "zaydark", label: "ZayDark", descriptor: "ON YOUR TERMS", accent: "var(--room-zaydark)", Icon: Moon, x: "9%", y: 0, delay: 84 },
  { mode: "boardz", href: "/map?mode=boardz&layer=housing&mapRoom=houz", label: "My Hoüz", descriptor: "HOUSING & HOUSEHOLDS", accent: "var(--neon-cyan)", Icon: Pin, x: "29.5%", y: 30, delay: 42 },
  { mode: "mapz", href: "/placez/map?mode=mapz", label: "PlaceZ", descriptor: "THE CITY AFTER DARK", accent: "var(--neon-cyan)", Icon: Map, x: "50%", y: 54, delay: 0 },
  { mode: "outzide", label: "Outzide", descriptor: "TAKE THE LONG WAY", accent: "var(--neon-orange)", Icon: Mountain, x: "70.5%", y: 30, delay: 42 },
  { mode: "afterz", label: "Afterz", descriptor: "A LIGHT LEFT ON", accent: "var(--day-wed)", Icon: Home, x: "91%", y: 0, delay: 84 },
];

const PLACES: World[] = PLACES_NAV.map((item, index) => ({
  mode: item.label, href: item.href, label: item.label,
  descriptor: ["VENUES & BUSINESSES", "CLUBS · COLLECTIVES · ORGS", "GET OUTSIDE"][index],
  accent: ["var(--neon-cyan)", "var(--neon-violet)", "var(--neon-orange)"][index],
  Icon: [MapPin, UsersRound, Mountain][index],
  x: ["50%", "20%", "80%"][index], y: index === 0 ? 54 : 12, delay: index === 0 ? 0 : 42,
})).sort((a, b) => parseFloat(a.x) - parseFloat(b.x));

export default function MobileWorldFan({ open, onClose, onNavigate, kind = "maps" }: {
  kind?: "maps" | "places";
  open: boolean;
  onClose: () => void;
  onNavigate: () => void;
}) {
  // The fan floats directly above the dock. Measure the dock so the arc
  // tracks its real top edge (dock height and safe-area vary) instead of a
  // hardcoded guess; 102px matches the dock's standard 8px inset + 82px
  // height + a 12px gap until the first measurement lands.
  const items = kind === "places" ? PLACES : WORLDS;
  const fanId = kind === "places" ? "places-fan" : "world-fan";
  const [lift, setLift] = useState(102);
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const dock = document.querySelector(".z-mobile-dock");
      if (!dock) return;
      const top = dock.getBoundingClientRect().top;
      if (top > 0) setLift(Math.round(window.innerHeight - top + 12));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onScroll = () => onClose();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const handleNodeClick = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    onNavigate();
    const path = window.location.pathname;
    if (mapWorldNeedsReload(path, event.currentTarget.getAttribute("href") || "")) {
      // The pinned map module reads ?mode= only when it mounts, and the host
      // does not remount it on a query change, so a world switch requested
      // while the map is already up has to load the deep link outright.
      event.preventDefault();
      window.location.assign(event.currentTarget.href);
    }
  };

  return (
    <>
      <div className={`world-fan-scrim${open ? " is-open" : ""}`} aria-hidden="true" onClick={onClose} />
      <div
        id={fanId}
        className={`world-fan${open ? " is-open" : ""}`}
        role="group"
        aria-label={kind === "places" ? "Choose PlaceZ, SceneZ or OutZide" : "Choose a map world"}
        aria-hidden={!open}
        style={{ "--wf-lift": `${lift}px` } as CSSProperties}
      >
        {items.map((world) => {
          const Icon = world.Icon;
          return (
            <Link
              key={world.mode}
              href={world.href || `/map?mode=${world.mode}`}
              className="wf-node"
              style={{
                "--wf-x": world.x,
                "--wf-y": `${world.y}px`,
                "--wf-c": world.accent,
                "--wf-delay": `${world.delay}ms`,
              } as CSSProperties}
              aria-label={`${world.label} · ${world.descriptor.toLowerCase()}`}
              tabIndex={open ? 0 : -1}
              onClick={handleNodeClick}
            >
              <span className="wf-node__disc">
                <Icon size={24} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="wf-node__label">{world.label}</span>
              <span className="wf-node__desc">{world.descriptor}</span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
