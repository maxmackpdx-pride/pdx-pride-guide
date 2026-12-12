import { canSharePublicEvent } from "@shared/publicEventVisibility";
import { pacificCalendarDate, pacificTodayDate } from "@shared/missedConnections";
import type { EventListing } from "@shared/multiDayEvents";
import { EVENT_FORECAST_DAYS } from "./portlandWeather";

type VenueOccurrence = Pick<EventListing, "dateStart" | "lat" | "lng" | "address" | "isPublic" | "isPrivate" | "isHouseParty" | "status">;

export function eventForecastTarget(event: VenueOccurrence, now = Date.now()) {
  const date = pacificCalendarDate(event.dateStart);
  if (!date) return null;
  // Count calendar days instead of hours, including across daylight savings.
  const days = (Date.parse(date) - Date.parse(pacificTodayDate(now))) / 86400000;
  if (days < 0 || days >= EVENT_FORECAST_DAYS) return null;

  const { lat, lng } = event;
  const located = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0);
  const local = located
    ? Math.abs(lat - 45.52) < 0.13 && Math.abs(lng + 122.68) < 0.20
    : /\bPortland\b|\b972\d{2}\b/i.test(event.address || "");
  if (local) return { date, area: null };
  // Never share private event coordinates. For public listings use a broad
  // regional grid instead of transmitting an address or precise location.
  if (!located || !canSharePublicEvent(event) || event.isHouseParty) return null;
  return { date, area: [Number(lat.toFixed(1)), Number(lng.toFixed(1))] as const };
}
