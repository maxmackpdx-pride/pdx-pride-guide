export type HubFeedKind =
  | "event"
  | "event_update"
  | "rsvp"
  | "checkin"
  | "gifting"
  | "sellz"
  | "spotted"
  | "gig"
  | "housing"
  | "beach"
  | "outz"
  | "feedback"
  | "feed_text"
  | "feed_photo"
  | "community"
  | "resource_update";

export type HubFeedTab = "all" | "events" | "posts" | "rsvps" | "boards" | "followed_boards" | "people" | "outside";

export type HubFeedAuthor = {
  displayName: string;
  username?: string | null;
  photoUrl?: string | null;
  avatarChoice?: number;
  avatarRing?: string | null;
  anonymous?: boolean;
  /** Directory venue logo - render contained with padding, not cropped. */
  venueLogo?: boolean;
  /** When venueLogo, deep-link the avatar to this directory place. */
  businessId?: number | null;
};

export type HubFeedEventEmbed = {
  id: number;
  title: string;
  venueName: string;
  dayOfWeek?: string | null;
  dateStart: string;
  admission: string;
  goingCount?: number;
  /** Flyer art for the poster-deck view (null → day-aware placeholder). */
  posterImageUrl?: string | null;
  /** Person or venue who posted this event (shown per row in bundled cards). */
  poster?: HubFeedAuthor | null;
  viewerIsGoing?: boolean;
};

export type HubFeedVoteValue = -1 | 0 | 1;

export type HubFeedEngagement = {
  /** Compatibility content identity used by the existing profile engagement API. */
  contentType: "HUB";
  contentId: number;
  /** Net community vote. The chronological feed never sorts by this value. */
  score: number;
  viewerVote: HubFeedVoteValue;
  replies: number;
};

export type HubFeedItem = {
  id: string;
  kind: HubFeedKind;
  badge: string;
  action: string;
  text?: string | null;
  createdAt: string;
  author: HubFeedAuthor;
  /** Real person behind an event/venue post - shown as a "posted by" sub-line
   *  so co-hosts posting under a shared identity are still attributable. */
  postedBy?: HubFeedAuthor | null;
  event?: HubFeedEventEmbed | null;
  /** Multiple events from the same venue or poster on one Pacific posting day. */
  events?: HubFeedEventEmbed[];
  link?: string | null;
  beachId?: string | null;
  beachLabel?: string | null;
  /** Subject line for missed-connection cards (shown in the display font). */
  title?: string | null;
  /** Place hint for missed-connection cards (venue or "around town"). */
  place?: string | null;
  /** Payload for opening the MIZZED CONNECTION detail card from the feed. */
  spotted?: {
    id: number;
    kindLabel: string;
    kindColor: string;
  } | null;
  /** Numeric board post id for gig/gift cards, used to open the board overlay. */
  boardPostId?: number | null;
  /** The viewer follows this post's board. */
  viewerFollowsBoard?: boolean;
  /** Any authorized followed relationship: person, venue, board, destination, or community. */
  viewerFollowsSource?: boolean;
  source?: { kind: "board" | "place" | "destination" | "community"; id: string; label: string; href: string };
  listing?: { price?: string; location?: string; timing?: string; compensation?: string; status?: string };
  /** Seeded demo content (server-marked; board 18). */
  isDemo?: boolean;
  photoUrl?: string | null;
  mediaUrl?: string | null;
  /** Pinned scene cards sit below live activity; new posts stack above them. */
  pinned?: boolean;
  /** Opens the site feedback modal when set to "feedback". */
  ctaAction?: "feedback" | null;
  ctaLabel?: string | null;
  /**
   * Whether the viewer currently follows the post’s person (soft-launch: true
   * unless they unfollowed). Used for Unfollow / Follow on feed cards.
   */
  viewerFollowsAuthor?: boolean | null;
  /** Voting is intentionally limited to member-authored scene posts for now. */
  engagement?: HubFeedEngagement | null;
  /** Net votes earned across the real person’s live public scene posts. */
  authorKarma?: number | null;
  /**
   * Viewer-scoped “what changed” on a saved post. Null for everyone else.
   * Events / GIFTZ / GIGZ have no generic save table yet.
   */
  changeLabel?: string | null;
};

export type HubFeedResponse = {
  items: HubFeedItem[];
  pinned: HubFeedItem[];
  nextCursor: string | null;
  unavailableSources?: string[];
};

export const HUB_FEED_TABS: Array<{ key: HubFeedTab; label: string }> = [
  { key: "all", label: "All" },
  { key: "events", label: "Events" },
  { key: "posts", label: "Posts" },
  { key: "rsvps", label: "RSVPs" },
  { key: "boards", label: "Boards" },
  { key: "followed_boards", label: "Following" },
  { key: "people", label: "People" },
  { key: "outside", label: "Outside" },
];

export const HUB_PANEL_TABS = [
  { key: "all", label: "View all" },
  { key: "events", label: "Events" },
  { key: "people", label: "People" },
  { key: "outside", label: "Outside" },
] as const;

function isOutsideActivity(item: HubFeedItem): boolean {
  return ["outz", "beach", "checkin"].includes(item.kind) || item.source?.kind === "destination" || !!item.beachId;
}

const TAB_PREDICATES: Record<HubFeedTab, (item: HubFeedItem) => boolean> = {
  all: () => true,
  events: (item) => item.kind === "event" || item.kind === "event_update" || item.kind === "rsvp"
    || (item.kind === "feed_text" || item.kind === "feed_photo") && !!(item.event || item.events?.length),
  people: (item) => !isOutsideActivity(item) && ["feed_text", "feed_photo", "community", "rsvp", "gifting", "sellz", "spotted", "gig", "housing"].includes(item.kind),
  outside: isOutsideActivity,
  posts: (item) =>
    item.kind === "checkin"
    || item.kind === "beach"
    || item.kind === "outz"
    || item.kind === "feed_text"
    || item.kind === "feed_photo"
    || item.kind === "community"
    || item.kind === "resource_update",
  // Section releases use a persisted publication time, never a per-request timestamp.
  rsvps: (item) => item.kind === "rsvp",
  boards: (item) => ["gifting", "sellz", "spotted", "gig", "housing"].includes(item.kind),
  followed_boards: (item) => !!(item.viewerFollowsSource ?? item.viewerFollowsBoard),
};

export function filterHubFeedPinned(items: HubFeedItem[], tab: HubFeedTab): HubFeedItem[] {
  return items.filter((item) => {
    if (item.kind === "feedback") return tab === "all";
    if (tab === "all") return true;
    if (tab === "events" || tab === "people" || tab === "outside") return TAB_PREDICATES[tab](item);
    if (tab === "posts") return item.kind === "beach";
    if (tab === "boards") return item.kind === "gig";
    return false;
  });
}

export function filterHubFeedItems(items: HubFeedItem[], tab: HubFeedTab): HubFeedItem[] {
  const pred = TAB_PREDICATES[tab] ?? TAB_PREDICATES.all;
  return items.filter(pred);
}

export function hubFeedBadgeColor(kind: HubFeedKind): string {
  const map: Record<HubFeedKind, string> = {
    event: "var(--panel-cyan)",
    event_update: "var(--panel-orange)",
    rsvp: "var(--status-good)",
    checkin: "var(--status-good)",
    gifting: "var(--yellow)", // Tucker: Giftz is gold, --yellow #FFDD00
    sellz: "var(--status-good)",
    spotted: "var(--panel-magenta)",
    gig: "var(--panel-purple)",
    housing: "var(--panel-cyan)",
    beach: "var(--panel-orange)",
    outz: "var(--panel-orange)",
    feedback: "var(--panel-lime)",
    feed_text: "var(--panel-cyan)",
    feed_photo: "var(--panel-magenta)",
    community: "var(--panel-cyan)",
    resource_update: "var(--panel-cyan)",
  };
  return map[kind] ?? "var(--panel-cyan)";
}

export function parseHubFeedTab(raw: string | null | undefined): HubFeedTab {
  if (raw === "following") return "followed_boards";
  if (raw && (HUB_FEED_TABS as Array<{ key: string }>).some((t) => t.key === raw)) {
    return raw as HubFeedTab;
  }
  return "all";
}
