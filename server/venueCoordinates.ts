import { hasRegistrationOnlyLocation, REGISTRATION_ADDRESS, registrationOnlyVenueKey } from "@shared/registrationOnlyVenue";
import type { Business } from "@shared/schema";
import { findLocationArea } from "@shared/locationDisclosure";

export type MapCoordinateFields = {
  isHouseParty?: boolean | null;
  isPrivate?: boolean | null;
  neighborhood?: string | null;
  venueName?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
};

export type MapCoordinates = { lat: number; lng: number };

/**
 * Venue name key for directory ↔ event matching.
 * Collapses known Pride aliases first (compound tokens resist strip noise),
 * so "Darcell XV Showplace" attaches to "Darcelle XV Showplace".
 */
const venueKeyCache = new Map<string, string>();
const addressKeyCache = new Map<string, string>();

export function normalizeVenueKey(value: string): string {
  const cached = venueKeyCache.get(value);
  if (cached !== undefined) return cached;
  const key = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^the\s+/, "")
    .replace(/[''`]/g, "")
    // Compound aliases BEFORE stripping bar/club/pdx (keeps "campbar" ≠ "camp")
    .replace(/\bdarcells?\b/g, "darcelle")
    .replace(/\bdarcelle\s*x+v?\b/g, "darcelle")
    .replace(/\bcc\s*slaughters?\b/g, "ccslaughters")
    .replace(/\bsanctuary\s*(club|pdx)?\b/g, "sanctuary")
    .replace(/\beagle\s*(portland|pdx|bar)?\b/g, "eagleportland")
    .replace(/\bcamp\s*bar(\s*pdx)?\b/g, "campbar")
    .replace(/\bstag(\s*pdx|\s*portland)?\b/g, "stagpdx")
    .replace(/\bhawks(\s*pdx|\s*portland)?\b/g, "hawkspdx")
    .replace(/\bbadlands(\s*portland|\s*pdx)?\b/g, "badlands")
    .replace(/\bsports\s*bra\b/g, "sportsbra")
    .replace(/\bq\s*center\b/g, "qcenter")
    // Drop location fluff that often differs between ingest and directory
    .replace(/\b(club|bar|theatre|theater|lounge|showplace|pdx|portland|oregon|llc|inc)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (venueKeyCache.size > 8000) venueKeyCache.clear();
  venueKeyCache.set(value, key);
  return key;
}

export function normalizeAddressKey(value: string): string {
  const cached = addressKeyCache.get(value);
  if (cached !== undefined) return cached;
  const key = value
    .toLowerCase()
    .replace(/,?\s*portland,?\s*(or|oregon)?\s*\d{0,5}(-\d{4})?/gi, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (addressKeyCache.size > 8000) addressKeyCache.clear();
  addressKeyCache.set(value, key);
  return key;
}

export function hasMapCoordinates(fields: MapCoordinateFields): boolean {
  return (
    typeof fields.lat === "number" &&
    Number.isFinite(fields.lat) &&
    typeof fields.lng === "number" &&
    Number.isFinite(fields.lng)
  );
}

/**
 * Greater Portland metro bounding box (includes Gresham / Beaverton / Vancouver-ish edge).
 * Used to reject bad third-party pins (e.g. Squarespace defaulting Hawks PDX to NYC).
 */
export function isInPortlandMetro(lat: number, lng: number): boolean {
  return lat >= 45.0 && lat <= 46.1 && lng >= -123.8 && lng <= -121.5;
}

/** Finite coords that land in PDX metro — safe to show on the map without geocoding again. */
export function hasUsableMapCoordinates(fields: MapCoordinateFields): boolean {
  return hasMapCoordinates(fields) && isInPortlandMetro(fields.lat!, fields.lng!);
}

export function eventMatchesBusiness(
  event: MapCoordinateFields & { venueName: string },
  business: MapCoordinateFields & { name?: string; venueName?: string },
): boolean {
  const eventVenueKey = normalizeVenueKey(event.venueName);
  const businessKey = normalizeVenueKey(business.name || business.venueName || "");
  const eventAddressKey = event.address ? normalizeAddressKey(event.address) : "";
  const businessAddressKey = business.address ? normalizeAddressKey(business.address) : "";

  // A known address conflict wins over a similar venue name. This also keeps
  // relocated venues from attaching their old directory identity to an event.
  if (eventAddressKey && businessAddressKey && eventAddressKey !== businessAddressKey) {
    return false;
  }

  if (eventVenueKey && businessKey) {
    // Organizer and venue names are different identities. A partial word or a
    // shared street address cannot turn one named place into another.
    return eventVenueKey === businessKey;
  }

  if (eventAddressKey && businessAddressKey) return eventAddressKey === businessAddressKey;

  // Coords only when one side is missing a usable name (address already checked).
  if (hasMapCoordinates(event) && hasMapCoordinates(business)) {
    const latDiff = Math.abs(event.lat! - business.lat!);
    const lngDiff = Math.abs(event.lng! - business.lng!);
    if (latDiff < 0.0003 && lngDiff < 0.0003) return true;
  }

  return false;
}

export function resolveCoordinatesFromDirectory(
  venueName?: string | null,
  address?: string | null,
  businesses: Business[] = [],
): MapCoordinates | null {
  const venueKey = venueName ? normalizeVenueKey(venueName) : "";
  const addressKey = address ? normalizeAddressKey(address) : "";

  if (addressKey) {
    for (const biz of businesses) {
      if (!biz.address || biz.lat == null || biz.lng == null) continue;
      if (normalizeAddressKey(biz.address) === addressKey) {
        return { lat: biz.lat, lng: biz.lng };
      }
    }
  }

  if (venueKey) {
    for (const biz of businesses) {
      if (biz.lat == null || biz.lng == null) continue;
      const bizKey = normalizeVenueKey(biz.name);
      if (!bizKey) continue;
      if (bizKey === venueKey) return { lat: biz.lat, lng: biz.lng };
    }

    for (const biz of businesses) {
      if (biz.lat == null || biz.lng == null) continue;
      const bizKey = normalizeVenueKey(biz.name);
      if (!bizKey || bizKey.length < 4 || venueKey.length < 4) continue;
      if (venueKey.includes(bizKey) || bizKey.includes(venueKey)) {
        return { lat: biz.lat, lng: biz.lng };
      }
    }
  }

  return null;
}

export function isEventLocationWithheld(fields: MapCoordinateFields): boolean {
  return fields.isHouseParty === true || fields.isPrivate === true || hasRegistrationOnlyLocation(fields);
}

export function mergeMapCoordinates<T extends MapCoordinateFields>(
  fields: T,
  businesses: Business[] = [],
): T {
  if (isEventLocationWithheld(fields)) return {
    ...fields,
    ...("roomName" in fields ? {roomName:null} : {}),
    venueName: fields.isHouseParty || fields.isPrivate || !registrationOnlyVenueKey(fields.venueName)
      ? "Private venue" : fields.venueName,
    ...("neighborhood" in fields ? { neighborhood: findLocationArea(fields.neighborhood)?.label ?? null } : {}),
    address: REGISTRATION_ADDRESS,
    lat: null,
    lng: null,
  };
  if (hasUsableMapCoordinates(fields)) return fields;
  const coords = resolveCoordinatesFromDirectory(fields.venueName, fields.address, businesses);
  if (!coords) {
    // Drop unusable pins so callers don't keep painting NYC / etc.
    if (hasMapCoordinates(fields) && !isInPortlandMetro(fields.lat!, fields.lng!)) {
      return { ...fields, lat: null, lng: null };
    }
    return fields;
  }
  return { ...fields, lat: coords.lat, lng: coords.lng };
}

function portlandQuery(parts: string[]): string {
  const joined = parts.join(", ");
  if (/portland|,\s*or\b/i.test(joined)) return joined;
  return `${joined}, Portland, OR`;
}

/**
 * Nominatim finds "Name, street" but returns nothing for "street, Name", and a
 * name it does not know sinks an otherwise good address. Try the venue name
 * first, then the bare address, then the bare name.
 */
export function buildGeocodeQueries(address?: string | null, venueName?: string | null): string[] {
  if (hasRegistrationOnlyLocation({ address, venueName })) return [];
  const street = String(address || "").trim();
  const name = String(venueName || "").trim();
  const queries = [
    street && name && !street.toLowerCase().includes(name.toLowerCase()) ? portlandQuery([name, street]) : "",
    street ? portlandQuery([street]) : "",
    name && !street ? portlandQuery([name]) : "",
  ].filter(Boolean);
  return Array.from(new Set(queries));
}

// Nominatim's usage policy allows one request per second.
const NOMINATIM_GAP_MS = 1100;

export async function geocodePortlandLocation(
  address?: string | null,
  venueName?: string | null,
  deps: { fetchImpl?: typeof fetch; wait?: (ms: number) => Promise<void> } = {},
): Promise<MapCoordinates | null> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const queries = buildGeocodeQueries(address, venueName);
  for (let i = 0; i < queries.length; i++) {
    if (i > 0) await wait(NOMINATIM_GAP_MS);
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("q", queries[i]);
      url.searchParams.set("format", "json");
      url.searchParams.set("limit", "1");

      const response = await fetchImpl(url, {
        headers: { "User-Agent": "Zaylist/1.0 (map-sync)" },
      });
      if (!response.ok) return null;

      const results = await response.json() as Array<{ lat?: string; lon?: string }>;
      const hit = results[0];
      if (!hit?.lat || !hit.lon) continue;

      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      // Never accept a "Portland" geocode that lands outside the metro
      if (!isInPortlandMetro(lat, lng)) continue;
      return { lat, lng };
    } catch {
      return null;
    }
  }
  return null;
}

export async function resolvePersistedMapCoordinates(
  fields: MapCoordinateFields,
  businesses: Business[] = [],
): Promise<MapCoordinates | null> {
  if (hasRegistrationOnlyLocation(fields)) return null;
  if (hasUsableMapCoordinates(fields)) {
    return { lat: fields.lat!, lng: fields.lng! };
  }

  const fromDirectory = resolveCoordinatesFromDirectory(fields.venueName, fields.address, businesses);
  if (fromDirectory && isInPortlandMetro(fromDirectory.lat, fromDirectory.lng)) {
    return fromDirectory;
  }

  return geocodePortlandLocation(fields.address, fields.venueName);
}
