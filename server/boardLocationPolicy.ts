import type Database from "better-sqlite3";
import { canSharePublicEvent } from "../shared/publicEventVisibility";
import { findLocationArea, getLocationArea } from "../shared/locationDisclosure";
import { projectLocation } from "./locationProjection";

export const BOARD_POST_TABLES = {
  gigz: "gig_posts",
  giftz: "gifting_posts",
  sellz: "sellz_posts",
  mizzed: "missed_connections",
  houz: "housing_posts",
} as const;

export type Board = keyof typeof BOARD_POST_TABLES;
export type VenuePoint = { venueId: number; lat: number; lng: number; name: string };
export type StoredPlacement = {
  lat: number;
  lng: number;
  firstPlacedAt: string;
  expiresAt: string;
  venueId: number | null;
  areaId: string | null;
};

export function canonicalBoardArea(value: unknown): string | null {
  return (getLocationArea(value) ?? findLocationArea(value))?.label ?? null;
}

const pickupPreferences = new Map([
  "Message to coordinate", "Porch pickup", "Public meetup", "Open Grab",
  "Event handoff", "Flexible pickup", "Delivery available",
].map(label => [label.toLowerCase(), label]));

export function canonicalPickupPreference(value: unknown): string {
  const label = typeof value === "string" ? value.trim().toLowerCase() : "";
  return pickupPreferences.get(label) ?? "Message to coordinate";
}

export function publicGigLocation(area: unknown, isRemote: unknown, venueName?: string | null): string | null {
  if (isRemote) return "Remote";
  return venueName || canonicalBoardArea(area);
}

export function publicDirectoryVenueName(db: Database.Database, id: unknown): string | null {
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return null;
  const row = db.prepare("SELECT name FROM businesses WHERE id=? AND active=1").get(id) as { name: string } | undefined;
  return row?.name ?? null;
}

export function canSharePublicBoardEvent(event: Parameters<typeof canSharePublicEvent>[0] & { isHouseParty?: boolean | number | null }): boolean {
  return canSharePublicEvent(event) && !event.isHouseParty;
}

export function boardPlacementArea(board: Board, labels: string | null): string | null {
  if (typeof labels !== "string" || !labels) return null;
  if (board !== "houz") return (getLocationArea(labels) ?? findLocationArea(labels))?.id ?? null;
  try {
    const areas: unknown = JSON.parse(labels);
    // A multi-area listing does not identify which area the author meant for the pin.
    if (Array.isArray(areas) && areas.length === 1) return boardPlacementArea("giftz", areas[0]);
  } catch {
    // Older or unrecognized values are withheld.
  }
  return null;
}

export function projectBoardPlacement(
  stored: StoredPlacement,
  legacyAreaId: string | null,
  venue: VenuePoint | null,
) {
  const projection = venue
    ? projectLocation({ kind: "public-exact", point: { latitude: venue.lat, longitude: venue.lng, label: venue.name } })
    : projectLocation({ kind: "area-only", areaId: stored.areaId ?? legacyAreaId });
  if (projection.kind !== "area-only" && projection.kind !== "public-exact") return null;

  return {
    lat: projection.latitude,
    lng: projection.longitude,
    venueId: projection.kind === "public-exact" ? venue!.venueId : null,
    areaId: projection.areaId ?? null,
    disclosure: projection.kind,
    label: projection.label ?? "",
    firstPlacedAt: stored.firstPlacedAt,
    expiresAt: stored.expiresAt,
  };
}
