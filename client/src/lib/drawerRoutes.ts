import { readBuilder, roomPath, type BuilderName, type DiscoveryRoom } from "@shared/discoveryRooms";
import { boardRoom, boardListHref, selectedBoardPost, needsBoardPage } from "./boardRoom";

export type DrawerRoute = { room: DiscoveryRoom; builder?: BuilderName | null; embedded?: boolean };

// A direct URL can select a room without rewriting the address. In particular,
// keep post IDs, search terms and venue context out of the auth return allowlist.
export function drawerRoute(path: string, params: URLSearchParams): DrawerRoute | null {
  switch (path) {
    case "/needz": case "/resources": case "/rezources": return { room: "needz" };
    case "/scenez": return { room: "scenez" };
    case "/outzide/places": return { room: "outzide" };
    case "/directory/new": return { room: "placez", builder: "placez" };
    case "/directory":
      if (params.get("add") === "1") return { room: "placez", builder: "placez" };
      return { room: params.get("type") === "outzide" && !params.has("place") ? "outzide" : "placez" };
    case "/boardz": {
      const room = boardRoom(params);
      if (needsBoardPage(params)) return { room, embedded: true };
      if (params.get("compose") === "1" && !params.has("post")) {
        const board = room === "houz" ? "housing" : params.get("board");
        const builder = readBuilder(room, board);
        return builder ? { room, builder } : { room, embedded: true };
      }
      return { room };
    }
    case "/submit":
      return params.get("mode") === "submit" && params.size === 1
        ? { room: "eventz", builder: "eventz" } : { room: "eventz", embedded: true };
    case "/flyer-wall": case "/hub": case "/events": case "/inbox": case "/b": case "/":
      return null;
  }
  if (/^\/directory\/\d+(?:\/[^/]+)?$/.test(path)) return { room: "placez" };
  if (path.startsWith("/events/")) return { room: "eventz" };
  if (path.startsWith("/submit/")) return { room: "eventz", embedded: true };
  if (path.startsWith("/directory/")) return { room: "placez", embedded: true };
  if (path.startsWith("/outzide/")) return { room: "outzide", embedded: true };
  if (path === "/z" || path.startsWith("/z/")) return { room: "scenez", embedded: true };
  return null;
}

export function drawerFallback(path: string, room: DiscoveryRoom, params: URLSearchParams) {
  const post = selectedBoardPost(params);
  if (path === "/boardz" && post) return boardListHref(params, post.category);
  if (room === "needz" && params.has("door")) {
    const next = new URLSearchParams(params);
    next.delete("door");
    return path + (next.size ? "?" + next : "");
  }
  if (path.startsWith("/directory/") || path.startsWith("/events/") || params.has("place") || params.has("event"))
    return roomPath(room, params);
  return "/b";
}

export function closeDrawerDestination(navigate: (url: string, options: {replace: boolean; state: {drawerShell: true}}) => void, fallback: string) {
  const state = window.history.state;
  if (window.history.length > 1 && (state?.fromDrawer || state?.eventFromBrowse || state?.builderFromBrowse || state?.flyerFromZaylist)) {
    window.history.back();
  } else {
    // Cold links have no source visit to pop. Keep the shell without inventing one.
    navigate(fallback, { replace: true, state: { drawerShell: true } });
  }
}
