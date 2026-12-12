import { useCallback } from "react";
import { useLocation, useSearch } from "wouter";
import { readRoom, roomPath, type DiscoveryRoom } from "@shared/discoveryRooms";

export function useHomeDrawer() {
  const [path, navigate] = useLocation();
  const discovery = path === "/b" || path === "/b/";
  const query = useSearch();
  const params = new URLSearchParams(query);
  const name = params.get("drawer");
  const drawer = discovery ? readRoom(name) : name === "eventz" ? "eventz" : null;
  const initialType = drawer === "placez" ? params.get("type") ?? undefined : undefined;
  const closeDrawer = useCallback(() => {
    if (!drawer) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("drawer");
    if (discovery) for (const key of ["type", "tab", "q", "cat", "intent", "board", "sub"]) {
      url.searchParams.delete(key);
    }
    navigate(url.pathname + url.search + url.hash, { replace: true });
  }, [drawer, discovery, navigate]);
  const openRoom = useCallback((room: DiscoveryRoom) => {
    if (discovery && room !== drawer) navigate(roomPath(room), { replace: !!drawer });
  }, [discovery, drawer, navigate]);
  return { drawer, discovery, initialType, closeDrawer, openRoom, query };
}

export function useHomeEventz() {
  const { drawer, closeDrawer } = useHomeDrawer();
  return { eventz: drawer === "eventz", closeEventz: closeDrawer };
}
