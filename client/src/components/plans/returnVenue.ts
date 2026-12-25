import { isMultiLocationBusiness } from "@shared/businessLocations";
import { placePath } from "@shared/placeSlug";
import { resolveMapEntry } from "@/components/demo-b/fullMap";
import { directorySelection } from "@/components/placez/directoryEntry";
import { visiblePlace } from "@/components/placez/discoveryListing";
import type { Business } from "@/pages/Directory";

const clean = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

// The public show projection joins a venue and optional room with " · ".
// Reject collisions between a building and a listing named for that room.
// A shared word, neighborhood, website or nearby coordinate is never a match.
export function publishedPlanVenue(venue: string, places: Business[]) {
  const name = clean(venue);
  if (!name || name === "private venue") return null;
  const candidates = places.filter(place => {
    if (!visiblePlace(place) || (place.status != null && place.status !== "OPEN")) return false;
    const key = clean(place.name);
    return key === name || name.startsWith(key + " · ");
  });
  if (candidates.length !== 1 || isMultiLocationBusiness(candidates[0])) return null;
  const { id, name: label } = candidates[0];
  return { id, name: label, href: placePath(id, label) };
}

// Friend plans open above the existing drawer. If it is already showing this
// building, dismissing the plan is enough. No URL, history or camera write.
export function showingPlanVenue(path: string, params: URLSearchParams, id: number) {
  if (directorySelection(path, params) === id) return true;
  if (path !== "/placez/map") return false;
  const { room, record } = resolveMapEntry(path, params);
  if (room !== "placez" || record.mode !== "mapz") return false;
  return record.selectedId === "venue-" + id ||
    (record.native?.kind === "place" && record.native.id === String(id));
}
