import { useLayoutEffect, useRef } from "react";
import { useLocation, useSearch } from "wouter";
import type { Stop } from "../demo-b/sheetMotion";
import { readBuilder, readRoom, roomPath, type DiscoveryRoom } from "@shared/discoveryRooms";

import { closeDrawerDestination, drawerFallback, drawerRoute } from "@/lib/drawerRoutes";

export function useHomeDrawer(pageRoom?: DiscoveryRoom) {
  const [path, navigate] = useLocation();
  const query = useSearch();
  const params = new URLSearchParams(query);
  const bare = path.replace(/\/+$/, "") || "/";
  const route = drawerRoute(bare, params);
  const discovery = !!(pageRoom || route) || bare === "/" || bare === "/b" || bare === "/inbox";
  const destination = (room: DiscoveryRoom, values?: URLSearchParams) => {
    const url = roomPath(room, values);
    return path === "/" ? url.replace(/^\/b\?/, "/?") : url;
  };
  const drawer = pageRoom ?? route?.room ?? readRoom(params.get("drawer"));
  const builder = pageRoom || route ? route?.builder : readBuilder(drawer, params.get("builder"));
  const previous = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!discovery) previous.current = null;
    else if (!builder) previous.current = roomPath(drawer ?? "hub", new URLSearchParams(query));
  }, [discovery, drawer, builder, query]);
  function closeBuilder() {
    if (!builder || !drawer) return;
    const selection = new URLSearchParams(query);
    selection.delete("builder");
    closeDrawerDestination(navigate, previous.current ?? roomPath(drawer, selection));
  }
  const initialType = drawer === "placez" ? params.get("type") ?? undefined : undefined;
  function closeDrawer() {
    if (!drawer) return;
    if (pageRoom || route || window.history.state?.fromDrawer) {
      return closeDrawerDestination(navigate, drawerFallback(bare, drawer, params));
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("drawer");
    if (discovery) for (const key of ["builder", "door", "resource", "community", "meetup", "editMeetup", "scenePost", "find", "post", "place", "saved", "mine", "view", "event", "type", "tab", "q", "cat", "intent", "board", "sub", "date", "day", "night", "chat", "rate", "period", "window", "sort", "tags", "past"]) {
      url.searchParams.delete(key);
    }
    navigate(url.pathname + url.search + url.hash, { replace: true, state: { drawerShell: true } });
  }
  function openRoom(room: DiscoveryRoom, values?: URLSearchParams, history: "push" | "replace" = drawer ? "replace" : "push", swipeStop?: Stop) {
    if (!discovery) return;
    const url = destination(room, values);
    if (url === path + "?" + query) return;
    const swipe = swipeStop ? { worldSwipe: { url, stop: swipeStop } } : undefined;
    if (history === "replace") navigate(url, { replace: true, state: swipe });
    else navigate(url, { state: { fromDrawer: true, ...swipe } });
  }
  return { drawer, discovery, builder, closeBuilder, initialType, closeDrawer, openRoom, query };
}

export function useHomeEventz() {
  const { drawer, closeDrawer } = useHomeDrawer();
  return { eventz: drawer === "eventz", closeEventz: closeDrawer };
}
