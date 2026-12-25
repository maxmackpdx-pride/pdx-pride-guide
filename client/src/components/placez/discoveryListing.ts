import type {CSSProperties} from "react";
import type {Business} from "@/pages/Directory";
import {directoryResourceName} from "@/lib/directoryResources";
import {resolveBusinessLocations} from "@shared/businessLocations";
import {resolveDirectoryLogo} from "@shared/directoryLogos";
import {directorySubcategories} from "@shared/directorySubcategories";
import {isPlacezType} from "@shared/directoryTheme";
import {nativePlacezModel} from "./nativeModel";
import {matchesSearch, pacificTime, scheduledNow, searchable} from "./placezDiscovery";

export const categories = {
  all: "Discover", saved: "Saved", bars: "Bars", cafes: "Cafes", food: "Food",
  culture: "Culture", shops: "Shops", services: "Services", community: "Community",
};
export type Category = keyof typeof categories;
const categoryFor: Record<string, Category> = {
  bar: "bars", cafe: "cafes", restaurant: "food", venue: "culture",
  shop: "shops", service: "services", realestate: "services", hotel: "services",
};
const accents: Partial<Record<Category, string>> = {
  bars: "var(--neon-magenta)", cafes: "var(--neon-yellow)", food: "var(--neon-orange)",
  culture: "var(--neon-cyan)", shops: "var(--green-acid)", services: "var(--neon-blue)",
  community: "color-mix(in srgb, var(--neon-violet) 50%, var(--text-hi))",
};

export function accent(category: Category) {
  return {"--c": accents[category] || "var(--neon-cyan)"} as CSSProperties;
}
export function visiblePlace(place: Business & {active?: boolean}) {
  return !!place && Number.isSafeInteger(place.id) && place.id > 0 && typeof place.name === "string"
    && !!place.name.trim() && place.status !== "CLOSED" && place.active !== false
    && isPlacezType(place.type) && place.type !== "campground" && !directoryResourceName(place);
}

export const defaultFilters = {
  query: "", category: "all" as Category, type: "", mood: "", area: "", owned: false, open: false, sort: "discover",
};
export type DiscoveryFilters = typeof defaultFilters;
export function initialFilters(type: string): DiscoveryFilters {
  return {...defaultFilters, category: Object.prototype.hasOwnProperty.call(categoryFor, type) ? categoryFor[type] : "all",
    type: ["hotel","realestate","service"].includes(type) ? type : ""};
}

// The public OPEN flag describes a listing, not its current opening hours.
// Normalize the alternate syntax used by the multi-store registry before
// applying the same Pacific-time, overnight-aware check used by /directory.
export function weeklyHours(value?: string | null) {
  const hours = typeof value === "string" ? value.trim() : "";
  if (!hours) return null;
  if (/^(?:open )?(?:24 hours|24\/7)(?: daily)?$/i.test(hours)) return "24 hours daily";
  return hours.replace(/\s+to\s+/gi, "-").replace(/;\s*/g, ", ");
}

// Use the directory's interval matcher for all state changes. Candidate clock
// times come from the schedule itself. An ambiguous schedule never implies
// that a venue is closed or promises a future opening.
function postedStatus(place: Business, time: ReturnType<typeof pacificTime>, open: boolean) {
  const hours = place.hours || place.locations?.[0]?.hours;
  const multiple = (place.locations?.length || 0) > 1;
  if (multiple && open) return {kind: "is-open", text: "Open at a location"};
  if (!multiple && hours === "24 hours daily") return {kind: "is-open", text: "Open 24 hours"};
  if (!multiple && hours && /^by appointment/i.test(hours)) return {kind: "is-appt", text: "By appointment"};
  if (!multiple && hours) {
    const moments = new Set<number>();
    for (const match of hours.split("(")[0].matchAll(/(\d{1,2})(?::(\d\d))?\s*(am|pm)?|noon|midnight/gi)) {
      const [, hour, minute, suffix] = match;
      if (!hour) moments.add(match[0].toLowerCase() === "noon" ? 720 : 0);
      else {
        const value = Number(hour) % 12 * 60 + Number(minute || 0);
        if (suffix?.toLowerCase() !== "pm") moments.add(value);
        if (suffix?.toLowerCase() !== "am") moments.add(value + 720);
      }
    }
    const times = Array.from(moments).sort((a, b) => a - b);
    for (let offset = 0; offset <= 7; offset++) {
      const day = (time.day + offset) % 7;
      for (const minute of times) {
        if (!offset && minute <= time.minute) continue;
        if (scheduledNow(place, {day, minute}) === open) continue;
        const mins = minute % 60;
        const at = (Math.floor(minute / 60) % 12 || 12) + (mins ? ":" + String(mins).padStart(2, "0") : "") + (minute < 720 ? "am" : "pm");
        if (open) return offset * 1440 + minute - time.minute <= 60
          ? {kind: "is-soon", text: "Closes soon · " + at} : {kind: "is-open", text: "Open · until " + at};
        const when = offset === 0 ? "" : offset === 1 ? "tomorrow " : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day] + " ";
        return {kind: "is-closed", text: "Opens " + when + at};
      }
    }
  }
  if (open) return {kind: "is-open", text: "Open now"};
  return {kind: "is-info", text: hours || place.locations?.some(loc => loc.hours) ? "Check hours" : place.queerOwned ? "Queer-owned" : ""};
}

const neighborhoods: Record<string, string> = {
  N: "North Portland", "N Portland": "North Portland", NE: "NE Portland",
  "Northeast Portland": "NE Portland", SE: "SE Portland", "Southeast Portland": "SE Portland",
};

// Published B storefronts (zaylist-2, 938822f2) keyed by production_id.
// Display only on an exact identity match and only if the live venue has no photo.
const storefronts: Record<number, string> = {
  1: "cc-slaughters", 4: "badlands", 6: "the-nest-lounge", 8: "kann", 14: "either-or",
  36: "nova-pdx", 37: "star-theater", 38: "the-get-down", 52: "hawks-pdx",
  121: "echo-theater", 125: "symbiop", 129: "steam-portland",
};

export function publicStorefront(id: number, name: string) {
  const slug = storefronts[id];
  return slug && searchable(name).replaceAll(" ", "-") === slug ? slug : null;
}

const moodTerms: Record<string, string> = {
  coffee: "coffee and conversation", eat: "food something good to eat",
  night: "night out", different: "explore something different",
};

export function discoveryListing(place: Business, time: ReturnType<typeof pacificTime>) {
  const model = nativePlacezModel(place);
  const locations = resolveBusinessLocations(place);
  const normalized = {...place, hours: weeklyHours(place.hours),
    locations: locations.map(loc => ({...loc, hours: weeklyHours(loc.hours)}))};
  const open = scheduledNow(normalized, time);
  const status = postedStatus(normalized, time, open);
  const area = place.neighborhood && Object.prototype.hasOwnProperty.call(neighborhoods, place.neighborhood)
    ? neighborhoods[place.neighborhood] : place.neighborhood;
  const category = categoryFor[place.type] || "culture";
  const tags = directorySubcategories(place);
  const community = tags.some(tag => tag.id === "community-events");
  const moods = [category === "cafes" ? "coffee" : category === "food" ? "eat"
    : category === "bars" || category === "culture" ? "night" : "different"];
  if (category === "culture" || community) moods.push("different");
  if (tags.some(tag => tag.id === "nightlife" || tag.id === "drag-shows")) moods.push("night");
  if (tags.some(tag => tag.id === "pub-food")) moods.push("eat");
  const searchContext = searchable([area, categories[category], community && "community", model.descriptor,
    ...moods.map(id => moodTerms[id])].filter(Boolean).join(" "));
  const logo = resolveDirectoryLogo(place.name, place.imageUrl) || model.wideLogoUrl || model.logoUrl;
  const image = model.wideImageUrl || model.imageUrl;
  const primary = image && !image.includes("/directory-logos/") && image !== logo ? image : null;
  const storefront = !primary && publicStorefront(place.id, place.name);
  const photo = storefront ? "/placez-photos/" + storefront + ".webp" : primary;
  const thumbnail = storefront ? "/placez-photos/" + storefront + "-thumb.webp" : photo;
  return {place, model, category, area, tags, community, moods, searchContext, status, locations, open, logo, photo, thumbnail};
}
export type Listing = ReturnType<typeof discoveryListing>;

// Compute neighborhood counts from the same candidates as the list, ignoring
// only the selected neighborhood. An empty intersection can still be cleared.
export function matchingListings(items: Listing[], filters: DiscoveryFilters) {
  const terms = searchable(filters.query).split(" ").filter(Boolean);
  const {category, area, owned, open, mood, type} = filters;
  return items.filter(item => {
    const {place} = item;
    const inTab = category === "all" || (category === "saved" && place.isFollowing)
      || (category === "community" && item.community) || category === item.category;
    return inTab && (!type || place.type === type) && (!area || area === item.area)
      && (!owned || place.queerOwned) && (!open || item.open) && (!mood || item.moods.includes(mood))
      && (!terms.length || matchesSearch({...place, locations: item.locations}, terms.filter(term => !item.searchContext.includes(term))));
  });
}

const portlandDay = new Intl.DateTimeFormat("en-US", {timeZone: "America/Los_Angeles", day: "numeric"});
const statusRank: Record<string, number> = {"is-open": 0, "is-soon": 1, "is-closed": 2};

export function findListings(items: Listing[], filters: DiscoveryFilters, clock: number) {
  const matches = matchingListings(items, filters);
  const query = searchable(filters.query);
  const day = Number(portlandDay.format(clock));
  const {sort} = filters;
  const mix = (item: Listing) => (item.photo ? 0 : 100) + (item.logo ? 0 : 100) + (item.place.id * 37 + day * 13) % 97;
  const relevance = (item: Listing) => {
    const name = searchable(item.place.name);
    return name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3;
  };
  return matches.sort((a, b) => {
    if (query) {
      const rank = relevance(a) - relevance(b);
      if (rank) return rank;
    }
    if (sort === "az") return a.place.name.localeCompare(b.place.name);
    if (sort === "open") return (statusRank[a.status.kind] ?? 3) - (statusRank[b.status.kind] ?? 3)
      || a.place.name.localeCompare(b.place.name);
    if (sort === "saved") return (b.place.followerCount || 0) - (a.place.followerCount || 0)
      || a.place.name.localeCompare(b.place.name);
    return mix(a) - mix(b) || a.place.id - b.place.id;
  });
}
