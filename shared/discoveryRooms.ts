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
  placez: { type: ["cafe", "restaurant", "bar"] },
  outzide: { sub: ["trail", "beach", "spring"], tab: ["mates", "saved"] },
  houz: { intent: ["looking", "forming", "offering", "managed"] },
  gigz: { intent: ["hiring", "available"] },
  boardz: { board: ["giftz", "sellz", "artitz"], intent: ["giving", "iso", "grab"] },
  scenez: { tab: ["news", "chats"] },
  needz: { q: ["groceries", "rent", "utilities"] },
};

export function roomPath(room: DiscoveryRoom, source?: URLSearchParams) {
  const params = new URLSearchParams({ drawer: room });
  const allowed = selectors[room];
  if (source && allowed) {
    for (const [key, values] of Object.entries(allowed)) {
      const value = source.get(key);
      if (value && values.includes(value)) params.set(key, value);
    }
  }
  return "/b?" + params.toString();
}
