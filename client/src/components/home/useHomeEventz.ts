import { useCallback } from "react";
import { useLocation, useSearch } from "wouter";

export function useHomeDrawer() {
  const [path, navigate] = useLocation();
  const discovery = path === "/b" || path === "/b/";
  const params = new URLSearchParams(useSearch());
  const name = params.get("drawer");
  const drawer = name === "eventz" || (discovery && name === "placez") ? name : null;
  const initialType = drawer === "placez" ? params.get("type") ?? undefined : undefined;
  const closeDrawer = useCallback(() => {
    if (!drawer) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("drawer");
    if (drawer === "placez") url.searchParams.delete("type");
    navigate(url.pathname + url.search + url.hash, { replace: true });
  }, [drawer, navigate]);
  return { drawer, discovery, initialType, closeDrawer };
}

// The desktop front door has just the calendar. Its ticket still opens the wall.
export function useHomeEventz() {
  const { drawer, closeDrawer } = useHomeDrawer();
  return { eventz: drawer === "eventz", closeEventz: closeDrawer };
}
