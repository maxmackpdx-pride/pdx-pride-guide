import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./AuthContext";
import { dismissMobileNavOverlays } from "@/lib/mobileNavDismiss";
import type { HubFeedResponse } from "@shared/hubFeed";
import { roomPath } from "@shared/discoveryRooms";
import { useLocation, useSearch } from "wouter";

const updatesPath = roomPath("hub", new URLSearchParams({ tab: "updates" }));
const Context = createContext<{
  isOpen: boolean;
  hasNewActivity: boolean;
  openHub: (trigger?: HTMLElement, replace?: boolean) => void;
  toggleHub: (trigger?: HTMLElement) => void;
  closeHub: () => void;
  markHubSeen: () => void;
  latestActivityKey: string;
} | null>(null);

export function useHubPanel() {
  const context = useContext(Context);
  if (!context) throw new Error("HubPanelProvider is required");
  return context;
}

export function HubPanelProvider({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const { user } = useAuth();
  const isOpen = (location === "/b" || location === "/b/" || location === "/")
    && params.get("drawer") === "hub" && params.get("tab") === "updates";
  const [seen, setSeen] = useState("");
  const seenKey = `zaylist-hub-seen:${user?.id ?? "guest"}`;
  useEffect(() => {
    setSeen("");
    try { setSeen(localStorage.getItem(seenKey) || ""); } catch { /* Storage is optional. */ }
  }, [seenKey]);
  const head = useQuery<HubFeedResponse>({
    queryKey: ["/api/hub/feed/head", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const response = await fetch("/api/hub/feed?tab=all&limit=1", { credentials: "include" });
      if (!response.ok) throw new Error("Could not check Hub activity");
      return response.json();
    },
    staleTime: 60_000,
    refetchInterval: 90_000,
    refetchIntervalInBackground: false,
  });
  const newest = head.data?.items[0];
  const latest = newest ? `${newest.id}|${newest.createdAt}` : "";
  const markHubSeen = useCallback(() => {
    if (!latest) return;
    setSeen(latest);
    try { localStorage.setItem(seenKey, latest); } catch { /* Storage is optional. */ }
  }, [latest, seenKey]);

  // The feed lives in the same drawer as Hub and Deck. Opening it must not
  // mount a second, independent sheet over the world slider.
  const openHub = useCallback((_trigger?: HTMLElement, replace = false) => {
    dismissMobileNavOverlays("hub-panel");
    navigate(updatesPath, { replace });
  }, [navigate]);
  const closeHub = useCallback(() => {
    if (isOpen) navigate(roomPath("hub"), { replace: true });
  }, [isOpen, navigate]);
  const toggleHub = useCallback((element?: HTMLElement) => {
    if (isOpen) closeHub();
    else openHub(element);
  }, [isOpen, closeHub, openHub]);
  return <Context.Provider value={{ isOpen, openHub, toggleHub, closeHub, markHubSeen, latestActivityKey: latest, hasNewActivity: !!latest && latest !== seen }}>
    {children}
  </Context.Provider>;
}
