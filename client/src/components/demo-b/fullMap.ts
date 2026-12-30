import { mapBrowseHref } from "@/lib/mapBrowseHref";
import { readRoom, type DiscoveryRoom } from "@shared/discoveryRooms";
import { mapBookmark, canonicalBoardBookmark, type MapMode } from "@/lib/mapBookmarks";

export type MapRoom = Exclude<DiscoveryRoom, "hub">;
export type MainMapRoom = Exclude<MapRoom, "mizzed">;

// A drawer URL belongs to the drawer, even when it contains a detail, a
// legacy mode or a shared pin. Only explicit map URLs use mapBookmark().
export function mainMapEntry(room: MainMapRoom) {
  const mode: MapMode = room === "outzide" || room === "zaydark" || room === "afterz" ? room
    : room === "gigz" || room === "houz" || room === "boardz" ? "boardz" : "mapz";
  return {room, record: {mode, selectedId: undefined, native: undefined}, normalized: null};
}

const cameraKeys = ["lat", "lng", "zoom", "pitch", "bearing"];
const boardLayers = new Set(["boardz", "gigz", "mizzed", "housing", "houz", "giftz", "sellz", "artitz"]);
const boardForPin = (pin?: string | null) => pin?.match(/^board-([a-z]+)-\d+$/)?.[1];

// A historical map link need not contain the new mapRoom hint. A hint
// cannot override the selected engine or move a gated room to a public one.
function initialMapMode(path: string, params: URLSearchParams): MapMode {
  const mode = params.get("mode");
  // The housing map's public mode is houz (guide maps/map-family: Haüz owns
  // the housing map). The engine still names that scene boardz.
  if (mode === "houz") return "boardz";
  if (mode === "mapz" || mode === "boardz" || mode === "outzide" || mode === "afterz" || mode === "zaydark") return mode;
  if (path === "/outzide" || path.startsWith("/outzide/")) return "outzide";
  if (params.has("gathering")) return "afterz";
  const room = readRoom(params.get("mapRoom")) ?? readRoom(params.get("drawer"));
  if (room === "afterz" || room === "zaydark" || room === "outzide") return room;
  const layer = params.get("board") ?? params.get("layer") ?? boardForPin(params.get("item")) ?? room;
  return boardLayers.has(layer ?? "") ? "boardz" : "mapz";
}

function mapRoomFor(mode: MapMode, params: URLSearchParams, selectedId?: string): MapRoom {
  if (mode === "outzide" || mode === "zaydark" || mode === "afterz") return mode;
  const hint = readRoom(params.get("mapRoom")) ?? readRoom(params.get("drawer"));
  const layer = params.get("layer");
  if (mode === "boardz") {
    if (hint === "boardz" || hint === "gigz" || hint === "houz" || hint === "mizzed") return hint;
    if (params.get("mode") === "houz") return "houz";
    const sourceBoard = params.get("board") ?? layer ?? boardForPin(selectedId);
    if (["giftz", "sellz", "artitz"].includes(sourceBoard ?? "")) return "boardz";
    const board = readRoom(sourceBoard ?? null);
    if (board === "boardz") return "boardz";
    return board === "gigz" || board === "houz" || board === "mizzed" ? board : "houz";
  }
  if (hint === "ridez" || hint === "placez" || hint === "eventz" || hint === "scenez" || hint === "needz") return hint;
  if (layer === "events" || layer === "eventz" || params.has("event")) return "eventz";
  if (layer === "rezources" || layer === "resources" || layer === "needz") return "needz";
  return layer === "ridez" ? "ridez" : "placez";
}

export function resolveMapEntry(path: string, params: URLSearchParams) {
  const mode = initialMapMode(path, params);
  // Directions use bare event IDs, whereas the pinned engine uses dated pins.
  const eventId = mode === "mapz" && params.get("item")?.match(/^event-(-?\d+)$/)?.[1];
  let normalized: URLSearchParams | null = null;
  if (eventId) {
    normalized = new URLSearchParams(params);
    normalized.delete("item");
    normalized.set("event", eventId);
  }
  const source = normalized ?? params;
  const record = mapBookmark(source, mode);
  const room = mapRoomFor(record.mode, source, record.selectedId);
  if (record.mode === "boardz" && room === "houz" && !source.has("layer") && !source.has("board") && !record.selectedId) {
    normalized = new URLSearchParams(source);
    normalized.set("layer", "housing");
    normalized.set("mapRoom", "houz");
  }
  const board = boardForPin(record.selectedId);
  if (record.mode === "boardz" && record.selectedId && board &&
    (!source.has("item") || !(source.has("layer") || source.has("board") || source.has("mapRoom")))) {
    // Closing a shared pin removes item. Keep its underlying board selected.
    normalized = canonicalBoardBookmark(source, record.selectedId);
    normalized.set("layer", board);
    normalized.set("mapRoom", room);
  }
  // Old mode=boardz housing links redirect to the Haüz map's own mode.
  const publicMode = record.mode === "boardz" && room === "houz" ? "houz" : record.mode;
  if (record.mode !== "outzide" && source.get("mode") !== publicMode) {
    normalized ??= new URLSearchParams(source);
    normalized.set("mode", publicMode);
  }
  return {room, record, normalized};
}

// The engine writes its camera and active marker into the URL. Neither
// operation should key a new drawer, or lose its current filters and scroll.
export function mapContentQuery(query: string) {
  const params = new URLSearchParams(query);
  for (const key of [...cameraKeys, "mode", "mapRoom", "item", "event", "rideEvent", "rideDate", "place", "guestPlace", "wall", "wallPost"]) params.delete(key);
  return params.toString();
}

const destinations: Record<MapRoom, string> = {
  afterz: "/map?mode=afterz", zaydark: "/map?mode=zaydark", outzide: "/outzide",
  ridez: "/placez/map?mode=mapz&drawer=ridez", boardz: "/placez/map?mode=boardz",
  gigz: "/map?mode=boardz&layer=gigz", houz: "/map?mode=houz&layer=housing",
  mizzed: "/map?mode=boardz&layer=mizzed", scenez: "/placez/map?mode=mapz",
  eventz: "/placez/map?mode=mapz&layer=events", placez: mapBrowseHref("places"), needz: mapBrowseHref("rezources"),
};

export function fullMapHref(room: MapRoom, destination = destinations[room]) {
  const url = new URL(destination, "https://www.zaylist.com");
  url.searchParams.set("mapRoom", room);
  return url.pathname + url.search + url.hash;
}

/** Transfer only the numeric public camera already serialized by the map. */
export function retainPublicMapCamera(href: string, location: Pick<Location, "origin" | "search"> = window.location) {
  const target = new URL(href, location.origin);
  const source = new URLSearchParams(location.search);
  for (const key of cameraKeys) {
    const value = source.get(key);
    if (value?.trim() && Number.isFinite(Number(value))) target.searchParams.set(key,value);
  }
  return target.pathname + target.search + target.hash;
}

// A room swipe drops room-specific filters and keeps the map camera.
export function adjacentMapHref(room: MapRoom, location: Pick<Location, "origin" | "search"> = window.location) {
  return retainPublicMapCamera(fullMapHref(room), location);
}

/** Shared rooms switch on the current route so the live canvas keeps its owner. */
export function sharedMapRoomHref(room: MapRoom, location: Pick<Location, "origin" | "search" | "pathname"> = window.location) {
  const url = new URL(adjacentMapHref(room, location), location.origin);
  if (room !== "outzide" && ["/placez/map", "/map"].includes(location.pathname)) {
    url.pathname = location.pathname;
  }
  return url.pathname + url.search;
}
