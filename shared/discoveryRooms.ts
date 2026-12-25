// Public, shareable drawer selectors only. Free text, private locations,
// invite codes and member-specific selections never enter an auth return.
export const discoveryRooms = [
  "hub", "placez", "afterz", "outzide", "zaydark", "mizzed", "ridez",
  "houz", "needz", "gigz", "boardz", "scenez", "eventz",
] as const;
export type DiscoveryRoom = typeof discoveryRooms[number];

export function readRoom(value: string | null): DiscoveryRoom | null {
  if (value === "glitz") return "boardz";
  if (value === "housing" || value === "hauz") return "houz";
  return discoveryRooms.find(room => room === value) ?? null;
}

const selectors: Partial<Record<DiscoveryRoom, Record<string, string[]>>> = {
  eventz: { view: ["posters", "schedule"] },
  zaydark: { tab: ["nights", "groups", "city"] },
  afterz: { tab: ["invites"] },
  hub: { tab: ["schedule", "mizzed", "deck", "updates", "admin", "work", "manage"], section: ["properties","applications","access","listings","teams","gigz","events","venues","admin"] },
  placez: { type: ["cafe", "restaurant", "bar"] },
  outzide: { sub: ["trail", "beach", "spring"], tab: ["mates", "saved"] },
  houz: { intent: ["looking", "forming", "offering", "managed"] },
  gigz: { intent: ["hiring", "available"] },
  boardz: { board: ["giftz", "sellz", "artitz"], intent: ["giving", "iso", "grab"] },
  scenez: { tab: ["news", "chats"] },
  needz: { q: ["groceries", "rent", "utilities"] },
};

export function roomPath(room: DiscoveryRoom, source?: URLSearchParams) {
  const params = new URLSearchParams({ drawer: room === "boardz" ? "glitz" : room });
  const allowed = selectors[room];
  if (source && allowed) {
    for (const [key, values] of Object.entries(allowed)) {
      const value = source.get(key);
      if (value && values.includes(value)) params.set(key, value);
    }
  }
  const builder = readBuilder(room, source?.get("builder") ?? null);
  if (builder) {
    if (room === "boardz") {
      params.set("board", builder);
      if (builder !== "giftz") params.delete("intent");
    }
    params.set("builder", builder);
    if (builder === "eventz" && source?.get("source") === "zaydark") params.set("source", "zaydark");
  }
  return "/b?" + params.toString();
}

// Only form names and public listing types belong in a shareable /b URL.
// Never record form contents, recipients, locations, or private identifiers.
export const builderRooms = {
  eventz: "eventz", placez: "placez", profile: "hub",
  giftz: "boardz", sellz: "boardz", artitz: "boardz",
  housing: "houz", gigz: "gigz", mizzed: "mizzed",
  scenez: "scenez", outzide: "outzide", needz: "needz",
} as const satisfies Record<string, DiscoveryRoom>;
export type BuilderName = keyof typeof builderRooms;

export function readBuilder(room: DiscoveryRoom | null, form: string | null): BuilderName | null {
  if (!room || !form || !Object.prototype.hasOwnProperty.call(builderRooms, form)) return null;
  const key = form as BuilderName;
  return builderRooms[key] === room ? key : null;
}

export function builderHref(name: BuilderName, intent?: string) {
  const room = builderRooms[name];
  const params = new URLSearchParams({builder:name});
  if (room === "boardz") params.set("board", name);
  if (intent && (name === "giftz" || name === "gigz" || name === "housing")) params.set("intent", intent);
  return roomPath(room, params);
}

// Only replace destinations with a matching in-drawer experience. Public
// profiles, tools without a B editor and account settings keep their URLs.
const menuLinks = new Map([
  ["/hub", roomPath("hub")],
  ["/hub?tab=updates", "/b?drawer=hub&tab=updates"],
  ["/hub?tab=deck", "/b?drawer=hub&tab=deck"],
  ["/hub?tab=work", "/b?drawer=hub&tab=work"],
  ["/hub?tab=admin", "/b?drawer=hub&tab=admin"],
  ["/dashboard?edit=profile", builderHref("profile")],
  ["/mizzed", roomPath("mizzed")],
  ["/gigz", roomPath("gigz")],
  ["/giftz", "/b?drawer=glitz&board=giftz"],
  ["/sellz", "/b?drawer=glitz&board=sellz"],
]);

export function accountMenuHref(path: string, href: string) {
  return path === "/" || path === "/b" || path === "/b/" ? menuLinks.get(href) ?? href : href;
}
