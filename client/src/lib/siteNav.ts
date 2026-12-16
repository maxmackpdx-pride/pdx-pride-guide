/**
 * Nav accent names. Each maps to an existing token pair in index.css, so calm
 * mode desaturates the nav for free rather than needing its own overrides.
 */
export type NavAccent =
  | "lime" | "magenta" | "cyan" | "blue" | "orange" | "violet" | "green"
  /* Room accents resolve to --room-* in ds/tokens/rooms.css. */
  | "gigz" | "giftz" | "sellz" | "hauz" | "mizzed";

export type NavLinkItem = { href: string; label: string; accent?: NavAccent };

export type NavDropdownGroup = {
  id: string;
  label: string;
  items: NavLinkItem[];
};

export type NavEntry =
  | { type: "link"; href: string; label: string; accent?: NavAccent }
  | {
      type: "dropdown";
      id: string;
      label: string;
      accent?: NavAccent;
      items: NavLinkItem[];
      /** Mono label above the items, e.g. "Most Visited". */
      eyebrow?: string;
    };

/** Board rooms available from the Boards landing page. */
export const BOARD_NAV: NavLinkItem[] = [
  { href: "/mizzed", label: "Mizzed", accent: "mizzed" },
  { href: "/giftz", label: "Giftz", accent: "giftz" },
  { href: "/sellz", label: "Sellz", accent: "sellz" },
  { href: "/gigz", label: "Gigz", accent: "gigz" },
];

/** Every board room, including My Hoüz. */
export const BOARDS_MENU: NavLinkItem[] = [...BOARD_NAV, { href: "/boardz?board=housing", label: "My Hoüz", accent: "hauz" }];

/** Shared destinations for the dock fan, desktop dropdown and page switcher. */
export const PLACES_NAV: NavLinkItem[] = [
  { href: "/directory", label: "PlaceZ", accent: "cyan" },
  { href: "/scenez", label: "SceneZ", accent: "violet" },
  { href: "/outzide/places", label: "OutZide", accent: "orange" },
];

export const MAPS_NAV: NavLinkItem[] = [
  { href: "/placez/map?mode=mapz", label: "PlaceZ", accent: "magenta" },
  { href: "/map?mode=outzide", label: "OutZide", accent: "orange" },
  { href: "/map?mode=boardz&layer=housing&mapRoom=houz", label: "My Hoüz", accent: "cyan" },
  { href: "/map?mode=afterz", label: "Afterz", accent: "lime" },
  { href: "/map?mode=zaydark", label: "ZayDark", accent: "violet" },
];

/** Only map routes need a remount for a world query change. Browse stays SPA. */
export function mapWorldNeedsReload(currentPath: string, destination: string) {
  const path = currentPath.split("?")[0].replace(/\/$/, "");
  return ["/placez/map", "/map", "/map-demo", "/outzide"].includes(path) && /^(?:\/placez\/map|\/map)\?mode=/.test(destination);
}

/**
 * Primary nav - labels match on-page titles where possible.
 *
 * Every entry carries its own accent: current destinations use an accent rim,
 * with text-only buttons on desktop and icon captions in the mobile dock.
 */
export const PRIMARY_NAV: NavEntry[] = [
  { type: "link", href: "/", label: "Home", accent: "lime" },
  { type: "link", href: "/b?drawer=eventz", label: "Eventz", accent: "cyan" },
  { type: "dropdown", id: "places", label: "Placez", accent: "cyan", items: PLACES_NAV },
  { type: "dropdown", id: "maps", label: "PlaceZ map", accent: "blue", items: MAPS_NAV },
  { type: "link", href: "/boardz", label: "Boardz", accent: "magenta" },
  /* Nonprofits, hotlines, and LGBTQ+ groups (moved off Placez 2026-09-30). */
  { type: "link", href: "/needz", label: "NEEDZ", accent: "green" },
];

/** Phone header keeps Home and About separate; discovery destinations live in the dock. */
export const MOBILE_TOP_NAV: NavEntry[] = [
  { type: "link", href: "/", label: "Home", accent: "lime" },
  { type: "link", href: "/about", label: "About", accent: "magenta" },
];

export type PageHeaderMeta = {
  section: string;
  title: string;
};

/** Breadcrumb section + H1 title for interior pages. */
export const PAGE_HEADERS: Record<string, PageHeaderMeta> = {
  "/boardz": { section: "Our BoardZ", title: "OUR BOARDZ" },
  "/flyer-wall": { section: "EVENTZ", title: "Flyer Wall" },
  "/events": { section: "EVENTZ", title: "EVENTZ" },
  "/schedule": { section: "EVENTZ", title: "My Schedule" },
  "/gigz": { section: "Our BoardZ", title: "GIGZ" },
  "/giftz": { section: "Our BoardZ", title: "GIFTZ" },
  "/sellz": { section: "Our BoardZ", title: "SELLZ" },
  "/the-hauz": { section: "Our BoardZ", title: "My Hoüz" },
  "/mizzed": { section: "Our BoardZ", title: "MIZZED CONNECTION" },
  "/directory": { section: "PLACEZ", title: "OUR PLACEZ" },
  "/outzide": { section: "OutZide", title: "OutZide" },
  "/outzide/rooster-rock": { section: "OutZide", title: "Rooster Rock" },
  "/outzide/sauvie-island": { section: "OutZide", title: "Sauvie Island" },
  "/about": { section: "About", title: "About" },
  "/aboutz": { section: "About", title: "About" },
  "/resume": { section: "About", title: "Resume" },
  "/contact": { section: "About", title: "Contact" },
  "/sponsors": { section: "About", title: "Sponsors" },
  "/access": { section: "About", title: "Access & Safety" },
  "/submit": { section: "Eventz", title: "Submit an Event" },
  "/dashboard": { section: "Account", title: "Your Hub" },
  "/settings/notifications": { section: "Account", title: "Notification settings" },
  "/z": { section: "Zaylist", title: "Z/ List" },
  "/needz": { section: "NEEDZ", title: "NEEDZ" },
};

/**
 * OUTZ destinations for the mobile most-visited drawer, in list order.
 *
 * The handoff mock numbered three beaches, two of which are the same place
 * (the Sauvie Island page's beach is Collins Beach) and one of which has no
 * page at all. These are the OUTZ addresses that exist; the drawer numbers
 * them and closes with a link to the index.
 */
export const OUTZ_NAV: NavLinkItem[] = [
  { href: "/outzide/rooster-rock", label: "Rooster Rock", accent: "orange" },
  { href: "/outzide/sauvie-island", label: "Sauvie Island", accent: "orange" },
];

/** Where the drawer's "View All Outz" footer goes. */
export const OUTZ_INDEX = "/outzide";

/** Destinations behind the mobile footer "Events" tab sheet. */
export const EVENTS_NAV: NavLinkItem[] = [
  { href: "/b?drawer=eventz", label: "Eventz" },
  { href: "/schedule", label: "My Schedule" },
  { href: "/submit", label: "Submit an Event" },
];

export function navLinkActive(location: string, href: string) {
  // Map worlds share a pathname, so match the requested mode, not every map item.
  if (/^(?:\/placez\/map|\/map)\?mode=/.test(href)) {
    const [path, query = ""] = location.split("?");
    if (!["/placez/map", "/map", "/map-demo", "/outzide"].includes(path)) return false;
    const mode = new URLSearchParams(query).get("mode") || (path === "/outzide" ? "outzide" : "mapz");
    return mode === new URLSearchParams(href.split("?")[1]).get("mode");
  }
  // Home must not match every path (everything starts with "/").
  if (href === "/") {
    return location === "/" || location.startsWith("/?");
  }
  return location === href || location.startsWith(`${href}?`) || location.startsWith(`${href}/`);
}

export function pageHeaderForPath(path: string): PageHeaderMeta | null {
  const base = path.split("?")[0].replace(/\/$/, "") || "/";
  if (PAGE_HEADERS[base]) return PAGE_HEADERS[base];
  if (base.startsWith("/submit/")) return { section: "Submit", title: "Submit" };
  if (base.startsWith("/u/")) return { section: "Account", title: "Profile" };
  return null;
}
