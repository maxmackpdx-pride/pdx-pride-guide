import {haversineMeters, type GeoPoint} from "@shared/geo";
import {parsePacificDateTime, pacificTodayDate} from "@shared/missedConnections";
import {weeklyHours, type Listing} from "./discoveryListing";
import {pacificTime, scheduledNow} from "./placezDiscovery";

export type Dinner = {
  /** Local Pacific calendar date and time, independent of the device zone. */
  when: string;
  party: 1 | 2 | 3 | 4 | 5;
  anchorId: number | null;
  radius: number;
};

const metersPerMile = 1609.344;
const dayAndTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "2-digit",
});

export function defaultDinner(clock: number): Dinner {
  const tonight = pacificTodayDate(clock) + "T18:30";
  const at = parsePacificDateTime(tonight)!;
  // Add a day around an evening, not around midnight on a DST transition.
  const when = clock > at ? pacificTodayDate(at + 86_400_000) + "T18:30" : tonight;
  return {when, party: 3, anchorId: null, radius: 1};
}

export function dinnerInstant(when: string) {
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when) ? parsePacificDateTime(when) : null;
}

export function dinnerArea({anchorId}: Dinner, items: Listing[]) {
  if (anchorId === null) return "Current area";
  const anchor = items.find(row => row.place.id === anchorId);
  return anchor && dinnerAnchor(anchor) ? "Near " + anchor.place.name : "Place unavailable";
}

export function dinnerTime(value: Dinner) {
  const instant = dinnerInstant(value.when);
  const time = instant === null ? "Check the time" : dayAndTime.format(instant).replace(",", "");
  return time + " · Table for " + (value.party === 5 ? "5+" : value.party);
}

export function dinnerSummary(value: Dinner, items: Listing[]) {
  return dinnerTime(value) + " · " + dinnerArea(value, items);
}

function coordinate({lat, lng}: {lat?: number | null; lng?: number | null}): GeoPoint | null {
  if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return {lat, lng};
}

export function dinnerAnchor({place, locations}: Listing) {
  // An ambiguous chain name cannot stand in for one of its branches.
  if (locations.length > 1) return null;
  return coordinate(locations[0] || place) ?? coordinate(place);
}

function origin(items: Listing[], value: Dinner) {
  const row = value.anchorId === null ? undefined : items.find(item => item.place.id === value.anchorId);
  return row ? dinnerAnchor(row) : null;
}

// A brand with two storefronts must have a *single* branch that meets both
// conditions. The nearest closed branch never supplies a distance for another.
function available(item: Listing, time: ReturnType<typeof pacificTime>, from: GeoPoint | null) {
  if (!item.moods.includes("eat") || item.place.status === "CLOSED") return null;
  const branches = item.locations.length > 1;
  const locations = branches ? item.locations : [null];
  let nearest: number | null = null;
  for (const loc of locations) {
    const hours = weeklyHours(loc ? loc.hours : item.place.hours || item.locations[0]?.hours);
    if (!hours || !scheduledNow({...item.place, hours, locations: []}, time)) continue;
    if (!from) return 0;
    const point = loc ? coordinate(loc) : dinnerAnchor(item);
    if (point) {
      const distance = haversineMeters(from, point) / metersPerMile;
      if (nearest === null || distance < nearest) nearest = distance;
    }
  }
  return nearest;
}

export function filterDinner(candidates: Listing[], items: Listing[], value: Dinner | null): Listing[] {
  if (!value) return candidates;
  const at = dinnerInstant(value.when);
  const from = origin(items, value);
  if (at === null || (value.anchorId !== null && !from)) return [];
  const time = pacificTime(at);
  // Keep the selected sort and every previous filter. No seating information
  // is exposed by the directory, so party size is only a planning note.
  return candidates.filter(item => {
    const distance = available(item, time, from);
    return distance !== null && (!from || distance <= value.radius);
  });
}

export function dinnerDistance(item: Listing, items: Listing[], value: Dinner): string {
  const from = origin(items, value);
  const at = dinnerInstant(value.when);
  if (!from || at === null) return "";
  const miles = available(item, pacificTime(at), from);
  if (miles === null || miles > value.radius) return "";
  return miles < 0.05 ? "<0.1 mi" : miles.toFixed(1) + " mi";
}
