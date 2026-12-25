/** Group only public directory records. A neighborhood, job's free text,
 * approximate map coordinate or private event address never supplies a building. */
export interface DirectoryResult {
  id: string;
  type: string;
  name: string;
  summary?: string | null;
  address?: string | null;
  venueName?: string | null;
  location?: string | null;
}

function fold(value?: string | null) {
  return (value ?? "").normalize("NFKC").toLowerCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
}

export function searchBuildings<T extends DirectoryResult>(items: T[]) {
  const buildings = new Map<string, { address: string; rooms: T[]; related: T[] }>();
  const names = new Map<string, string | null>();
  for (const item of items) {
    if (item.type !== "place") continue;
    const address = item.address?.trim() ?? "";
    const key = fold(address);
    const name = fold(item.name);
    // Ambiguous room names (including branches with no address) cannot identify an event.
    if (name) names.set(name, names.has(name) ? null : key);
    if (!/^\d+\s+\S+\s+\S+/.test(key)) continue;
    if (!buildings.has(key)) buildings.set(key, {address, rooms: [], related: []});
    buildings.get(key)!.rooms.push(item);
  }
  for (const [key, group] of buildings) {
    if (new Set(group.rooms.map(room => fold(room.name))).size < 2) buildings.delete(key);
  }
  for (const item of items) {
    const name = item.type === "event" ? item.venueName : item.type === "gig" ? item.location : null;
    const key = names.get(fold(name));
    if (key) buildings.get(key)?.related.push(item);
  }
  return [...buildings.values()];
}

/** Preserve direct matches and their order. Additional rooms are drawn from
 * already-authorized objects of requested types before cursor pagination. */
export function matchSearchBuckets<T extends DirectoryResult>(buckets: T[][], q: string) {
  const needle = fold(q);
  if (!needle) return buckets.map(() => []);
  const matches = new Set<T>();
  const all = buckets.flat();
  for (const item of all) {
    const field = item.type === "place" ? item.address :
      item.type === "event" ? item.venueName : item.type === "gig" ? item.location : "";
    if (fold([item.name, item.summary, field].filter(Boolean).join(" ")).includes(needle)) matches.add(item);
  }
  const related = new Set<T>();
  for (const group of searchBuildings(all)) {
    const family = [...group.rooms, ...group.related];
    if (family.some(item => matches.has(item))) for (const item of family) related.add(item);
  }
  return buckets.map(bucket => [
    ...bucket.filter(item => matches.has(item)),
    ...bucket.filter(item => !matches.has(item) && related.has(item)),
  ]);
}
