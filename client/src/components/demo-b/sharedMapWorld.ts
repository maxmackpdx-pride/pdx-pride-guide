import { createContext } from "react";
import { directoryResourceName } from "@/lib/directoryResources";
import { isPlacezType } from "@shared/directoryTheme";
import type { NeedzWaypoint } from "@shared/needzMap";

type ResourceMarker = NeedzWaypoint & {
  mode: "mapz";
  events: [];
  tags: string[];
  details: { discoveryKind: "needz" };
};

export type PublicRideWaypoint = {
  eventId: number;
  occurrence: string;
  title: string;
  venue?: string;
  lat: number;
  lng: number;
  locationDisclosure: "public-exact";
};

type RideMarker = {
  id: string;
  eventId: number;
  occurrence: string;
  title: string;
  name: string;
  mode: "mapz";
  coordinates: [longitude: number, latitude: number];
  accent: string;
  category: "venue";
  events: [];
};

type MapLayer = {
  room: "placez" | "needz" | "eventz" | "ridez" | null;
  points: Array<ResourceMarker | RideMarker>;
  selected: string | null;
  venues: Set<string> | null;
  events: Set<string> | null;
  desktopChrome: boolean;
};

export const NeedzMapFilter = createContext<((resources: Set<string> | null) => void) | null>(null);
export const PlacezMapFilter = createContext<((venues: Set<string> | null) => void) | null>(null);
export const EventzMapFilter = createContext<((events: Set<string> | null) => void) | null>(null);
export const RidezMapSelection = createContext<{ selection: RideMarker; onClose: () => void } | null>(null);

export function needzMapMarkers(pins: NeedzWaypoint[], matched: Set<string> | null, selected: string | null): ResourceMarker[] {
  return pins.filter(pin => !matched || matched.has(pin.resource) || pin.id === selected).map(pin => ({
    ...pin,
    mode: "mapz",
    category: pin.category === "health" ? "healthcare" : "needz",
    events: [],
    tags: [pin.category],
    details: { discoveryKind: "needz" },
  }));
}

export function ridezMapMarkers(pins: PublicRideWaypoint[]): RideMarker[] {
  const markers = new Map<number, RideMarker>();
  for (const pin of pins) {
    if (pin.locationDisclosure !== "public-exact" || !Number.isSafeInteger(pin.eventId) || pin.eventId < 1
      || typeof pin.occurrence !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(pin.occurrence)
      || !Number.isFinite(pin.lat) || Math.abs(pin.lat) > 90 || !Number.isFinite(pin.lng) || Math.abs(pin.lng) > 180) continue;
    markers.set(pin.eventId, {
      id: "ridez-event-" + pin.eventId,
      eventId: pin.eventId,
      occurrence: pin.occurrence,
      title: pin.title,
      name: pin.venue || pin.title,
      mode: "mapz",
      coordinates: [pin.lng, pin.lat],
      accent: "var(--neon-orange)",
      category: "venue",
      events: [],
    });
  }
  return [...markers.values()];
}

export function createMapWorldStore(openMarker: (id: string) => void) {
  let layer: MapLayer = { room: null, points: [], selected: null, venues: null, events: null, desktopChrome: false };
  const subscribers = new Set<() => void>();
  return {
    getSnapshot: () => layer,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    update(next: MapLayer) {
      layer = next;
      for (const listener of subscribers) listener();
    },
    isVenue(entity: { category: string; name: string; details?: { venueId?: number; sourceKind?: string; sourceRecord?: { type: string; name: string } } }) {
      const listing = entity.details?.sourceRecord;
      if (listing) return (!layer.venues || layer.venues.has(String(entity.details?.venueId)))
        && isPlacezType(listing.type) && listing.type !== "campground" && !directoryResourceName(listing);
      // Preserve public event associations and the approved venue artwork.
      return entity.details?.sourceKind === "event" || entity.category === "adult";
    },
    openMarker,
  };
}
