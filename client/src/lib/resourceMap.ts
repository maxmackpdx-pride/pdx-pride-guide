import { RESOURCE_CATEGORIES, type ResourceOrg, type ResourceCategory } from './resourcesData';
import { FOOD_RESOURCE } from './foodPantries';
import { mapCoordinates } from './mapCoordinates';

export type ResourceMapEntry = {
  org: ResourceOrg;
  communitySlug?: string;
  categories: ResourceCategory[];
  locations: { name: string; address: string; lat: number; lng: number }[];
};

export function resourceMapLocations(org: ResourceOrg): ResourceMapEntry["locations"] {
  if (org.locationDisclosure === "withheld") return [];
  const source = org.locations?.length ? org.locations : [{ name: org.name, address: org.addr || '', lat: org.lat, lng: org.lng }];
  return source.flatMap(location => {
    const point = mapCoordinates(location.lat, location.lng);
    return point ? [{ name: location.name || org.name, address: location.address || '', ...point }] : [];
  });
}

/** Only provider-supplied coordinates become pins. Address-only resources stay in the drawer. */
export const RESOURCE_MAP_ENTRIES: ResourceMapEntry[] = (() => {
  const byName = new Map<string, { org: ResourceOrg; categories: ResourceCategory[] }>();
  for (const category of RESOURCE_CATEGORIES) {
    for (const org of [...category.orgs, ...(category.id === 'food' ? [FOOD_RESOURCE] : [])]) {
      const current = byName.get(org.name);
      if (current) current.categories.push(category);
      else byName.set(org.name, { org, categories: [category] });
    }
  }
  return [...byName.values()].map(({ org, categories }) => {
    const allCategories = RESOURCE_CATEGORIES.filter(category => categories.some(item => item.id === category.id) || org.categoryIds?.includes(category.id));
    return { org, categories: allCategories, locations: resourceMapLocations(org) };
  });
})();

export function resourceMapHref(name: string, communitySlug?: string): string {
  if (communitySlug) return `/needz?cat=community&community=${encodeURIComponent(communitySlug)}`;
  return `/needz?resource=${encodeURIComponent(name)}`;
}

export function resourceMapKey(name: string, locationIndex: number, communitySlug?: string): string {
  if (communitySlug) return `r-community-${encodeURIComponent(communitySlug)}-${locationIndex}`;
  return `r-${encodeURIComponent(name)}-${locationIndex}`;
}
