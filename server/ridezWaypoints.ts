import { resolveBusinessLocations } from "@shared/businessLocations";
import { expandMultiDayEvents } from "@shared/multiDayEvents";
import { pacificCalendarDate, parsePacificDateTime } from "@shared/missedConnections";
import { canSharePublicEvent } from "@shared/publicEventVisibility";
import type { Business, Event } from "@shared/schema";
import { projectLocation } from "./locationProjection";
import { eventMatchesBusiness, isEventLocationWithheld, normalizeVenueKey } from "./venueCoordinates";

const landmarkTypes = new Set(["bar", "restaurant", "cafe", "venue", "shop", "hotel", "campground"]);

/** Destination-only Ridez markers. The data source has no members or ride offers. */
export function buildRidezWaypoints(events: Event[], businesses: Business[], now = Date.now()) {
  const venuesByName = new Map<string, { venueId: number; name: string; address: string | null; lat: number; lng: number }[]>();
  for (const business of businesses) {
    if (!business.active || business.status === "CLOSED" || !landmarkTypes.has(business.type)) continue;
    if (isEventLocationWithheld({ venueName: business.name, address: business.address })) continue;
    const key = normalizeVenueKey(business.name);
    if (!key) continue;
    const locations = venuesByName.get(key) ?? [];
    for (const point of resolveBusinessLocations(business)) {
      if (typeof point.lat !== "number" || typeof point.lng !== "number" || !point.address) continue;
      locations.push({ venueId: business.id, name: business.name, address: point.address, lat: point.lat, lng: point.lng });
    }
    venuesByName.set(key, locations);
  }
  const upcoming = expandMultiDayEvents(events.filter(event =>
    canSharePublicEvent(event) && !isEventLocationWithheld(event)
  )).filter(event => {
    const start = parsePacificDateTime(event.dateStart);
    const end = parsePacificDateTime(event.dateEnd) ?? start;
    return start != null && end != null && end > now && start <= now + 14 * 86400000;
  });
  return upcoming.flatMap(event => {
    const occurrence = pacificCalendarDate(event.dateStart);
    if (!occurrence || !event.address?.trim()) return [];
    const venues = venuesByName.get(normalizeVenueKey(event.venueName))?.filter(venue => eventMatchesBusiness(event, venue));
    if (venues?.length !== 1) return [];
    const [venue] = venues;
    const location = projectLocation({ kind: "public-exact", point: { latitude: venue.lat, longitude: venue.lng } });
    if (location.kind !== "public-exact") return [];
    return [{
      id: `event-${event.id}-${occurrence}`,
      eventId: event.id,
      occurrence,
      title: event.title,
      poster: event.posterImageUrl ?? null,
      venue: venue.name,
      venueId: venue.venueId,
      lat: location.latitude,
      lng: location.longitude,
      kind: "carpool" as const,
      locationDisclosure: location.kind,
    }];
  }).slice(0, 150);
}
