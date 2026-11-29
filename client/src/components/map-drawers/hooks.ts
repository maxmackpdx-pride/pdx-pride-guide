/**
 * Five Map Drawers — data layer.
 *
 * Every hook in this file reads an endpoint that already exists in
 * production. No new backend routes were added for the drawers. Where the
 * demo showed data with no production source, the room renders an honest
 * empty state and the gap is listed in docs/drawers-handoff.md — the
 * drawers never fabricate records.
 */
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { fetchOutzideFeatured } from "@/lib/outzideDrawerApi";
import type { DrawerTopEvent } from "@shared/drawerTop";
import type { Business } from "@/pages/Directory";

/** All events, shared react-query cache entry with the rest of the site. */
export function useDrawerEvents() {
  return useQuery<DrawerTopEvent[]>({ queryKey: ["/api/events"] });
}

export type DrawerPlan = {
  event: DrawerTopEvent;
  kind?: string | null;
  role?: string | null;
};

/** The signed-in member's own plans (RSVPs, gigs, carpools, Afterz nights). */
export function useDrawerPlans() {
  const { user } = useAuth();
  return useQuery<{ upcoming: DrawerPlan[]; past: DrawerPlan[] }>({
    queryKey: ["/api/events/mine/drawer-plans", user?.id],
    queryFn: () => apiRequest("GET", "/api/events/mine/drawer-plans").then(r => r.json()),
    enabled: !!user,
  });
}

/** Directory businesses and resources (Placez pages, Needz page). */
export function useDrawerDirectory() {
  return useQuery<Business[]>({
    queryKey: ["/api/directory"],
    queryFn: () => apiRequest("GET", "/api/directory").then(r => r.json()),
  });
}

export type OutzDestination = {
  id: string;
  name: string;
  lat?: number | null;
  lng?: number | null;
  imageUrl?: string | null;
  area?: string | null;
};

/** Outzide destination catalog, the same static payload the map serves. */
export function useOutzideCatalog() {
  return useQuery<{ places: OutzDestination[] }>({
    queryKey: ["/outzide-map/places.json"],
    queryFn: () => apiRequest("GET", "/outzide-map/places.json").then(r => r.json()),
  });
}

/** Buddies and carpools, via the exact fetcher the live Outzide drawer uses. */
export function useOutzideFeatured() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["/api/outz/buddies", "map-drawers-featured", user?.id ?? null],
    queryFn: fetchOutzideFeatured,
  });
}

export type RoomBoardPost = {
  id: string;
  kind: string;
  title: string;
  body: string;
  authorName: string | null;
  placeName: string | null;
  placeId?: string;
  tripDate: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  /** People posts sort before ride posts on every board (Tucker's rule). */
  people: boolean;
  ride: boolean;
};

const PEOPLE_KINDS = new Set(["LOOKING_FOR_COMPANY", "HIKE_BUDDY", "CAMP_BUDDY", "PEOPLE"]);
const RIDE_KINDS = new Set(["CARPOOL", "CARPOOL_OFFER", "CARPOOL_REQUEST"]);

function normalizeOutzPost(raw: any): RoomBoardPost {
  const kind = String(raw?.postKind ?? raw?.kind ?? "");
  return {
    id: String(raw?.id ?? ""),
    kind,
    title: String(raw?.title ?? raw?.placeName ?? kind.replaceAll("_", " ")),
    body: String(raw?.body ?? ""),
    authorName: raw?.author?.displayName ?? raw?.authorName ?? raw?.displayName ?? raw?.username ?? null,
    placeId: raw?.placeId,
    placeName: raw?.placeName ?? null,
    tripDate: raw?.tripDate ?? null,
    createdAt: raw?.createdAt ?? null,
    expiresAt: raw?.expiresAt ?? null,
    people: PEOPLE_KINDS.has(kind),
    ride: RIDE_KINDS.has(kind),
  };
}

/**
 * Board posts for a room, from the one production board feed whose kinds
 * cover rides and people: /api/outz/board. Placez takes rides + people
 * only (no events on the Placez board, by law). Afterz has no production
 * board feed — its hook resolves empty and the room says so; see the
 * handoff gap list.
 */
export function useRoomBoardPosts(room: "placez" | "outzide" | "afterz") {
  const {user}=useAuth();
  return useQuery<RoomBoardPost[]>({
    queryKey: ["/api/outz/board", "map-drawers", room,user?.id??null],
    enabled: room !== "afterz",
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/outz/board");
      const body = await res.json();
      const rows: any[] = Array.isArray(body) ? body : body?.posts ?? body?.items ?? [];
      const source = room==='outzide'?rows.filter(row=>!row.isDemo):rows;
      const posts = source.map(normalizeOutzPost).filter(p => p.id);
      const sorted = [...posts].sort((a, b) => Number(b.people) - Number(a.people));
      return room === "placez" ? sorted.filter(p => p.people || p.ride) : sorted;
    },
  });
}

export type AfterzNight = {
  id: number | string;
  title?: string | null;
  dateStart?: string | null;
  status?: string | null;
  hostName?: string | null;
  [key: string]: unknown;
};

/** Afterz nights, the same endpoint the live Afterz drawer reads. */
export function useAfterzNights() {
  const { user } = useAuth();
  return useQuery<AfterzNight[]>({
    queryKey: ["/api/afterz/nights", user?.id ?? null],
    queryFn: () => apiRequest("GET", "/api/afterz/nights").then(r => r.json()),
    enabled: !!user,
  });
}

/** Afterz gatherings (invitations + host requests), per AfterzInvitations. */
export function useAfterzGatherings() {
  const { user } = useAuth();
  return useQuery<any[]>({
    queryKey: ["/api/afterz/gatherings", user?.id ?? null],
    queryFn: () => apiRequest("GET", "/api/afterz/gatherings").then(r => r.json()),
    enabled: !!user,
  });
}

/** The signed-in member's chat list (ZayDark room: chats page + city chat entry). */
export function useMyChats() {
  const { user } = useAuth();
  return useQuery<any[]>({
    queryKey: ["/api/chats/mine", user?.id ?? null],
    queryFn: () => apiRequest("GET", "/api/chats/mine").then(r => r.json()),
    enabled: !!user,
  });
}
