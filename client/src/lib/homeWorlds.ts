/**
 * The home destination rail: ten cards, one shared anatomy.
 *
 * Ported from the "World cards design system redesign" Claude Design project
 * (World Cards.dc.html). The locked order is
 *   OUTZ -> EVENTZ -> OUR PLACEZ -> THE HAUZ -> GIFTZ -> GIGZ -> SELLZ
 *   -> MIZZED CONNECTION -> Z/SPACE -> NEXT
 * and every card carries: rainbow top seam, number ring plus eyebrow, the
 * product wordmark, one full-bleed motif, one slot, one action row. Per-card
 * accent comes from the destination page, as a token so calm mode works.
 *
 * This module is data only. The old homepage world card and its `useHomeWorlds`
 * wiring were removed as dead weight on 2026-12-30; the wordmarks and doorways
 * that import this module still read it. Demo rows below are the fallback that
 * shows when a board has nothing live yet; they always render with a DEMO sticker.
 */

export type WorldKey =
  | "outz"
  | "eventz"
  | "placez"
  | "hauz"
  | "giftz"
  | "gigz"
  | "sellz"
  | "mizzed"
  | "zspace"
  | "next";

/** Which body the card's middle slot renders. One per card, no mixing. */
export type WorldSlotKind =
  | "promo"
  | "rows"
  | "flyer"
  | "marquee"
  | "postings"
  | "items"
  | "communities"
  | "today"
  | "roadmap";

export type WorldSpec = {
  key: WorldKey;
  /** Locked rail position, shown in the number ring. */
  number: string;
  title: string;
  eyebrow: string;
  /** Blurb under the wordmark. Cards whose slot is the whole story omit it. */
  body?: string;
  /** Stands in for the wordmark on a card with no family mark (NEXT). */
  headline?: string;
  action: string;
  href: string;
  accent: string;
  /** Family wordmark, `/brand/family/*`. Null on cards that lead with copy. */
  mark: string | null;
  slot: WorldSlotKind;
  promoLines: [string, string, string];
  mapLayer?: string;
};

/** OUTZ: one address per row, with today's check-in count. */
export type WorldRow = {
  id: string;
  href: string;
  name: string;
  stats: string;
  sub: string;
  /** "24 IN" - today's check-ins. Null while unknown. */
  count: number | null;
  isLive: boolean;
};

/** EVENTZ: one flyer in the rotation. */
export type WorldFlyer = {
  id: string;
  href: string;
  title: string;
  when: string;
  poster: string | null;
  /** Day token, so the TONIGHT chip matches the board. */
  dayColor: string;
  isLive: boolean;
};

/** OUR PLACEZ: one lit marquee panel. */
export type WorldPanel = {
  id: string;
  href: string;
  name: string;
  logo: string;
};

/** THE HAUZ / GIFTZ / GIGZ / MIZZED: one posting inside the slot. */
export type WorldPosting = {
  id: string;
  href: string;
  kicker: string;
  title: string;
  line: string;
  meta: string;
  action: string;
  photo: string | null;
  /** Stretch the title band edge to edge (MIZZED reads as a quote). */
  wide?: boolean;
  isLive: boolean;
};

/** SELLZ: one item tile. */
export type WorldItem = {
  id: string;
  href: string;
  price: string;
  cond: string;
  photo: string | null;
  reserved: boolean;
  isLive: boolean;
};

/**
 * Z/SPACE: one thing still to come today.
 *
 * `label` is the thing and `sub` is where it is, kept apart rather than joined
 * into one string, because the row sets them at two different sizes: the title
 * carries the reading and the venue is the second line under it.
 */
export type WorldTodayItem = {
  id: string;
  href: string;
  label: string;
  sub: string | null;
  time: string;
  accent: string;
  isLive: boolean;
};

/** NEXT: one unbuilt product on the blueprint. */
export type WorldRoadmapMark = {
  name: string;
  src: string;
  glow: string;
  /** Per-mark width: the three logos do not share an aspect ratio. */
  width: string;
  rotate: string;
};

/**
 * Accents are tokens, never raw hexes, so calm mode neutralises them. Each one
 * matches the accent its destination page already declares, so the rail can
 * never disagree with the board it links to.
 */
export const WORLDS: WorldSpec[] = [
  {
    key: "outz",
    number: "01",
    title: "OutZide",
    eyebrow: "Explore outside",
    body: "Oregon outside, mapped for queer people who actually want to go there.",
    action: "Explore OutZide",
    href: "/outzide",
    accent: "var(--room-outz)",
    mark: "/brand/outzide.png",
    slot: "promo",
    promoLines: ["Beaches, trails and campouts", "Live check-ins and group chats", "Built for getting off the feed"],
  },
  {
    key: "eventz",
    number: "02",
    title: "EVENTZ",
    eyebrow: "Flyers · Portland",
    body: "Portland queer nightlife without digging through six different social feeds.",
    action: "Find an event",
    href: "/b?drawer=eventz",
    accent: "var(--room-eventz)",
    mark: "/brand/family/eventz.png",
    slot: "promo",
    promoLines: ["Tonight, this weekend and beyond", "Real flyers from local organizers", "Save it, share it, show up"],
  },
  {
    key: "placez",
    number: "03",
    title: "OUR PLACEZ",
    eyebrow: "The directory for us",
    body: "Find the places that show up for Portland's queer community.",
    action: "See PlaceZ on the map",
    href: "/placez/map?layer=places",
    accent: "var(--room-placez)",
    mark: "/brand/family/placez.svg",
    slot: "promo",
    promoLines: ["Queer-owned and queer-friendly", "Bars, food, shops and services", "Know exactly where to go"],
    mapLayer: "PlaceZ",
  },
  {
    key: "hauz",
    number: "04",
    title: "Haüz",
    eyebrow: "Rooms and people",
    body: "Find the room, roommate, home, or people that fit your actual life.",
    action: "See Haüz on the map",
    href: "/map?layer=houz",
    accent: "var(--room-hauz)",
    mark: "/brand/family/our-hauz.svg",
    slot: "promo",
    promoLines: ["Rooms and homes available", "Roommates looking for people", "New households forming together"],
    mapLayer: "HouZ",
  },
  {
    key: "giftz",
    number: "05",
    title: "GIFTZ",
    eyebrow: "Give and ask",
    body: "Give what you have. Ask for what you need. Keep useful stuff in the community.",
    action: "See GiftZ on the map",
    href: "/map?layer=giftz",
    accent: "var(--room-giftz)",
    mark: "/brand/family/giftz.svg?v=20261013-texture",
    slot: "promo",
    promoLines: ["Always free, never a marketplace", "Offer items or ask for help", "Local handoffs without the weirdness"],
    mapLayer: "GiftZ",
  },
  {
    key: "gigz",
    number: "06",
    title: "GIGZ",
    eyebrow: "Hiring both ways",
    body: "Find paid work or hire queer talent without feeding a corporate job board.",
    action: "See GigZ on the map",
    href: "/map?layer=gigz",
    accent: "var(--room-gigz)",
    mark: "/brand/family/gigz.svg?v=20261230-family",
    slot: "promo",
    promoLines: ["Local gigs and remote work", "Post what you need or what you do", "Talent already connected to the scene"],
    mapLayer: "GigZ",
  },
  {
    key: "sellz",
    number: "07",
    title: "SELLZ",
    eyebrow: "Local marketplace",
    body: "Buy and sell locally with people who are already part of the community.",
    action: "See SellZ on the map",
    href: "/map?layer=sellz",
    accent: "var(--room-sellz)",
    mark: "/brand/family/sellz.svg?v=20261013-texture",
    slot: "promo",
    promoLines: ["Straightforward local listings", "Real people and nearby handoffs", "Less marketplace bullshit"],
    mapLayer: "SellZ",
  },
  {
    key: "mizzed",
    number: "08",
    title: "MIZZED CONNECTION",
    eyebrow: "Say the thing",
    body: "For the person you saw, felt, and cannot stop thinking about.",
    action: "See Mizzed on the map",
    href: "/map?layer=mizzed",
    accent: "var(--room-mizzed)",
    mark: "/brand/family/mizzed-connection.svg?v=20261230-family",
    slot: "promo",
    promoLines: ["Post where the moment happened", "Private replies by default", "Consent before connection"],
    mapLayer: "Mizzed",
  },
  {
    key: "zspace",
    number: "09",
    title: "Z/ COMMUNITIES",
    eyebrow: "Find your people",
    headline: "Z/ Communities",
    body: "Community spaces built for conversation, plans, and people instead of engagement metrics.",
    action: "Find your community",
    href: "/z",
    accent: "var(--panel-cyan, #19e3ff)",
    mark: null,
    slot: "promo",
    promoLines: ["Groups made by local people", "Conversation without the algorithm", "Make plans that leave the screen"],
  },
];

/* ── Demo fallbacks ──────────────────────────────────────────────────────
   Every board keeps its demo material so a card is never empty, and live data
   always wins. Anything rendered from these carries a DEMO sticker. */

export const DEMO_OUTZ_ROWS: WorldRow[] = [
  {
    id: "rooster-rock",
    href: "/outzide/rooster-rock",
    name: "Rooster Rock",
    stats: "EASY · RIVER BEACH · THE GORGE",
    sub: "The River Brats crew. NUDE BEACH. Join today's group chat here.",
    count: 24,
    isLive: false,
  },
  {
    id: "sauvie-island",
    href: "/outzide/sauvie-island",
    name: "Sauvie Island · Collins Beach",
    stats: "EASY · ISLAND BEACH · 0.5 MI WALK-IN",
    sub: "The Sauvie Sirens crew. NUDE BEACH. Join today's group chat here.",
    count: 9,
    isLive: false,
  },
  {
    id: "angels-rest",
    href: "/outzide",
    name: "Angel's Rest Trailhead",
    stats: "MODERATE · 4.8 MI · 1,500 FT GAIN",
    sub: "Columbia Gorge. Views over the river at the top. Join today's group chat here.",
    count: 3,
    isLive: false,
  },
];

/** Fills the 3x3 marquee before the directory has loaded. */
export const DEMO_PLACE_LOGOS = [
  "Alberta_Rose_Theatre",
  "Badlands",
  "CC_Slaughters",
  "Darcelle_XV_Showplace",
  "Eagle_Portland",
  "Holocene",
  "Kann",
  "Nova_PDX",
  "Outside_In",
  "Peacock_PDX",
  "Mis_Tacones",
  "Bearracuda",
  "Camp_Bar_PDX",
  "Gold_Grit_Barber_Co",
  "Pizza_Thief",
  "Jackies",
  "Basic_Rights_Oregon",
  "Coffee_Beer",
];

export const DEMO_POSTINGS: Record<"hauz" | "giftz" | "gigz" | "mizzed", WorldPosting[]> = {
  hauz: [
    {
      id: "demo-hauz-1",
      href: "/boardz?board=housing",
      kicker: "Building a Haüz",
      title: "Wildrose Haüz",
      line: "Southeast. Big kitchen, one very polite beagle.",
      meta: "$850 · FEB 1 · 2 IN 2 TO GO",
      action: "Ask to join",
      photo: "/home/hausing/room-forming.jpg",
      isLive: false,
    },
    {
      id: "demo-hauz-2",
      href: "/boardz?board=housing",
      kicker: "Building a Haüz",
      title: "Cully Room Open",
      line: "Quiet room in a shared craftsman near the Cully Kitchen.",
      meta: "2H AGO · 1 IN 3 TO GO",
      action: "Raise hand",
      photo: "/hausing/demo/room-offering.jpg",
      isLive: false,
    },
  ],
  giftz: [
    {
      id: "demo-giftz-1",
      href: "/giftz",
      kicker: "On the board now",
      title: "Free moving boxes (about 20)",
      line: "SE Portland. Take them all, they are clean and flat.",
      meta: "24M AGO · 0 OF 3 HANDS UP",
      action: "Raise hand",
      photo: "/home/gifting/gift-boxes.jpg",
      isLive: false,
    },
    {
      id: "demo-giftz-2",
      href: "/giftz",
      kicker: "On the board now",
      title: "Kid's bike, age 6",
      line: "Outgrown, good condition, needs a new home before the garage sale.",
      meta: "5H AGO · 0 OF 3 HANDS UP",
      action: "Raise hand",
      photo: "/hausing/demo/gift-fridge.jpg",
      isLive: false,
    },
  ],
  gigz: [
    {
      id: "demo-gigz-1",
      href: "/gigz",
      kicker: "Hiring",
      title: "Coat check, two people, 9:00 PM to 2:00 AM",
      line: "Paid cash at the end of the night. Tips are yours.",
      meta: "SAT · SOUTHEAST · $25/HR",
      action: "Say hi",
      photo: "/home/flyers/certified-freak-block-party.jpg",
      isLive: false,
    },
    {
      id: "demo-gigz-2",
      href: "/gigz",
      kicker: "Looking",
      title: "DJ available weekends",
      line: "Two years spinning house and ballroom sets for queer parties citywide.",
      meta: "POSTED 3D AGO · 1 ASK",
      action: "Ask about it",
      photo: null,
      isLive: false,
    },
  ],
  mizzed: [
    {
      id: "demo-mizzed-1",
      href: "/mizzed",
      kicker: "Mizzed",
      title: "Blue buzzcut, back patio, two waters",
      line: "You gave one to me. I did not get your name.",
      meta: "2H AGO · FRI · PEARL DISTRICT",
      action: "Reply",
      photo: null,
      wide: true,
      isLive: false,
    },
    {
      id: "demo-mizzed-2",
      href: "/mizzed",
      kicker: "Found",
      title: "Left at the bar on 12th",
      line: "You forgot your jacket, I'm holding onto it at the front bar.",
      meta: "4H AGO · 2 REPLIES",
      action: "Reply privately",
      photo: null,
      wide: true,
      isLive: false,
    },
  ],
};

export const DEMO_ITEMS: WorldItem[] = [
  { id: "demo-sellz-1", href: "/sellz", price: "$40", cond: "Good · Alberta", photo: null, reserved: false, isLive: false },
  { id: "demo-sellz-2", href: "/sellz", price: "$120", cond: "Fair · St. Johns", photo: null, reserved: false, isLive: false },
  { id: "demo-sellz-3", href: "/sellz", price: "$60", cond: "Like new · SE", photo: null, reserved: true, isLive: false },
  { id: "demo-sellz-4", href: "/sellz", price: "$8", cond: "Good · N Portland", photo: null, reserved: false, isLive: false },
];

export const AFTERZ_WORDMARK = "/brand/family/afterz.svg";

/**
 * NEXT is the teaser for the three unbuilt products. Haüz, OUTZ and
 * Z/SPACE graduated into the rail above, so they are not restated here.
 * `#next-preview` further down the page stays the detail view.
 */
export const ROADMAP_MARKS: WorldRoadmapMark[] = [
  // Marks are never tilted (logo library: never alter angles). Glows use the
  // nearest exact tokens: --neon-red #FF0000, --amber #FFB23D (audit C166, Dec 30 2026).
  { name: "ZAYDARK", src: "/brand/family/zaydark.svg", glow: "#FF0000", width: "82%", rotate: "0deg" },
  { name: "AFTERZ", src: AFTERZ_WORDMARK, glow: "#FFB23D", width: "82%", rotate: "0deg" },
  { name: "ZENEGADES", src: "/brand/family/zenegades.svg", glow: "#FF0000", width: "94%", rotate: "0deg" },
];

/** How many live records each slot asks its API for. */
export const WORLD_FEED_LIMITS = {
  /** EVENTZ flyer rotation: the next ten events, nothing further out. */
  events: 10,
  /** Z/SPACE: the next ten things still to come today, nothing tomorrow. */
  today: 10,
  /** Two postings read as a board; one blown up reads as an advert. */
  postings: 2,
  /** Three addresses fit the OUTZ slot at the locked card height. */
  outzRows: 3,
  /** The marquee is a 3x3 grid. */
  panels: 9,
  /** The item grid is 2x2. */
  items: 4,
} as const;
