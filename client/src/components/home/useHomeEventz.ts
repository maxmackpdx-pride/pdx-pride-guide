import { useLayoutEffect, useRef } from "react";
import { useLocation, useSearch } from "wouter";
import { readBuilder, readRoom, roomPath, type DiscoveryRoom } from "@shared/discoveryRooms";

export function useHomeDrawer() {
  const [path, navigate] = useLocation();
  const eventLink = path.startsWith("/events/");
  const discovery = eventLink || path === "/" || path === "/b" || path === "/b/" || path === "/inbox";
  const destination = (room: DiscoveryRoom, values?: URLSearchParams) => {
    const url = roomPath(room, values);
    return path === "/" ? url.replace(/^\/b\?/, "/?") : url;
  };
  const query = useSearch();
  const params = new URLSearchParams(query);
  const name = params.get("drawer");
  const drawer = eventLink ? "eventz" : discovery ? readRoom(name) : name === "eventz" ? "eventz" : null;
  const builder = discovery && !eventLink ? readBuilder(drawer, params.get("builder")) : null;
  const previous = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!discovery) previous.current = null;
    else if (!builder) previous.current = roomPath(drawer ?? "hub", new URLSearchParams(query));
  }, [discovery, drawer, builder, query]);
  function closeBuilder() {
    if (!builder || !drawer) return;
    const selection = new URLSearchParams(query);
    selection.delete("builder");
    navigate(previous.current ?? roomPath(drawer, selection), {replace:true});
  }
  const initialType = drawer === "placez" ? params.get("type") ?? undefined : undefined;
  function closeDrawer() {
    if (!drawer) return;
    if (eventLink) return navigate("/b", {replace:true});
    const url = new URL(window.location.href);
    url.searchParams.delete("drawer");
    if (discovery) for (const key of ["builder", "view", "event", "type", "tab", "q", "cat", "intent", "board", "sub", "date", "day", "night", "chat", "rate", "period", "window", "sort", "tags", "past"]) {
      url.searchParams.delete(key);
    }
    navigate(url.pathname + url.search + url.hash, { replace: true });
  }
  function openRoom(room: DiscoveryRoom, values?: URLSearchParams) {
    if (!discovery) return;
    const url = destination(room, values);
    if (url !== path + "?" + query) navigate(url, { replace: !!drawer });
  }
  return { drawer, discovery, builder, closeBuilder, initialType, closeDrawer, openRoom, query };
}

export function useHomeEventz() {
  const { drawer, closeDrawer } = useHomeDrawer();
  return { eventz: drawer === "eventz", closeEventz: closeDrawer };
}
