import type { DiscoveryRoom } from "./discoveryRooms";
import { isReservedZSlug, zUrl } from "./zNamespace";

// Named rooms and retired ZayDark bookmarks open their production drawer,
// while a shared community goes directly to its existing workspace.
export const worldDoorAliases = new Map<string, DiscoveryRoom>([
  ["/placez", "placez"], ["/afterz", "afterz"], ["/zaydark", "zaydark"],
  ["/ridez", "ridez"], ["/eventz", "eventz"], ["/glitz", "boardz"],
  ["/our-hauz", "houz"],
  ["/darkroom", "zaydark"], ["/z/dark", "zaydark"],
  ["/z/darkroom", "zaydark"], ["/z/zaydark", "zaydark"],
]);

export function worldDoorTarget(pathname: string, search: string, hash = ""): string | null {
  const path = pathname.replace(/\/+$/, "").toLowerCase();
  const room = worldDoorAliases.get(path);
  if (room) {
    const query = new URLSearchParams(search);
    query.set("drawer", room === "boardz" ? "glitz" : room);
    return "/b?" + query + hash;
  }
  const slug = /^\/scenez\/([a-z0-9][a-z0-9-]*)$/.exec(path)?.[1];
  return slug && !isReservedZSlug(slug) ? zUrl(slug) + search + hash : null;
}
