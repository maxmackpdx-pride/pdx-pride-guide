import { mapBrowseHref } from "@/lib/mapBrowseHref";
import type { DiscoveryRoom } from "@shared/discoveryRooms";

export type MapRoom = Exclude<DiscoveryRoom, "hub">;
const destinations: Record<MapRoom, string> = {
  afterz: "/map?mode=afterz", zaydark: "/map?mode=zaydark", outzide: "/outzide",
  ridez: "/placez/map?mode=mapz&drawer=ridez", boardz: "/map?mode=boardz",
  gigz: "/map?mode=boardz&layer=gigz", houz: "/map?mode=boardz&layer=housing",
  mizzed: "/map?mode=boardz&layer=mizzed", scenez: "/placez/map?mode=mapz",
  eventz: "/placez/map?mode=mapz&layer=events", placez: mapBrowseHref("places"), needz: mapBrowseHref("rezources"),
};

export function fullMapHref(room: MapRoom, destination = destinations[room]) {
  const url = new URL(destination, "https://www.zaylist.com");
  url.searchParams.set("mapRoom", room);
  return url.pathname + url.search + url.hash;
}
