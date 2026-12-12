/**
 * Room registry: one name, accent and route per room. Tab titles, nav labels
 * and kickers read from here so a room is spelled one way everywhere.
 * Accents resolve to --room-* tokens in components/ds/tokens/rooms.css.
 */
export type RoomKey =
  | "eventz" | "placez" | "hauz" | "giftz" | "gigz" | "sellz" | "mizzed" | "outz" | "mapz" | "zlists";

export type Room = {
  /** Display name, used in titles, plates and kickers. */
  name: string;
  /** Sentence-case label for nav menus. */
  nav: string;
  accent: string;
  route: string;
};

export const ROOMS: Record<RoomKey, Room> = {
  eventz: { name: "EVENTZ", nav: "Eventz", accent: "var(--room-eventz)", route: "/b?drawer=eventz" },
  placez: { name: "OUR PLACEZ", nav: "Placez", accent: "var(--room-placez)", route: "/directory" },
  hauz: { name: "My Hoüz", nav: "My Hoüz", accent: "var(--room-hauz)", route: "/my-houz" },
  giftz: { name: "GIFTZ", nav: "Giftz", accent: "var(--room-giftz)", route: "/giftz" },
  gigz: { name: "GIGZ", nav: "Gigz", accent: "var(--room-gigz)", route: "/gigz" },
  sellz: { name: "SELLZ", nav: "Sellz", accent: "var(--room-sellz)", route: "/sellz" },
  mizzed: { name: "MIZZED CONNECTION", nav: "Mizzed", accent: "var(--room-mizzed)", route: "/mizzed" },
  outz: { name: "OUTZIDE", nav: "OutZide", accent: "var(--room-outz)", route: "/outzide" },
  mapz: { name: "PlaceZ", nav: "PlaceZ", accent: "var(--neon-blue)", route: "/placez/map" },
  zlists: { name: "Z/LISTS", nav: "Z/Lists", accent: "var(--neon-violet)", route: "/z" },
};

/** Inbox thread categories that belong to a room. */
const INBOX_ROOM: Record<string, RoomKey> = { spotted: "mizzed", gigs: "gigz", gifting: "giftz", sellz: "sellz", housing: "hauz" };
/** Short room tag for thread rows, notifications and badges. */
const ROOM_TAG: Partial<Record<RoomKey, string>> = { mizzed: "MIZZED", gigz: "GIGZ", giftz: "GIFTZ", sellz: "SELLZ", hauz: "My Hoüz" };

/**
 * One lookup for the tag a thread wears: the room's short name in the room's
 * accent. Threads that don't come from a room keep their plain label.
 */
export function inboxRoomTag(category: string, fallback: { label: string; color: string }): { label: string; color: string } {
  const key = INBOX_ROOM[category];
  if (!key) return fallback;
  return { label: ROOM_TAG[key] ?? ROOMS[key].name, color: key === "gigz" ? "var(--room-gigz-ink)" : ROOMS[key].accent };
}

/** Tab title pattern: "ROOM | Zaylist", or "Item | ROOM | Zaylist" on a detail view. */
export function roomTitle(key: RoomKey, item?: string | null): string {
  const room = ROOMS[key].name;
  return item ? `${item} | ${room} | Zaylist` : `${room} | Zaylist`;
}
