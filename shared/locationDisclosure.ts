/** Each point represents a public geographic area, never a member's position. */
export type LocationArea = Readonly<{
  id: string;
  label: string;
  latitude: number;
  longitude: number;
}>;

export const locationAreas: readonly LocationArea[] = [
  { id: "alberta", label: "Alberta Arts", latitude: 45.559, longitude: -122.644 },
  { id: "beaverton", label: "Beaverton", latitude: 45.487, longitude: -122.804 },
  { id: "belmont", label: "Belmont", latitude: 45.516, longitude: -122.629 },
  { id: "buckman", label: "Buckman", latitude: 45.519, longitude: -122.646 },
  { id: "central-eastside", label: "Central Eastside", latitude: 45.516, longitude: -122.660 },
  { id: "division", label: "Division", latitude: 45.504, longitude: -122.626 },
  { id: "downtown", label: "Downtown Portland", latitude: 45.518, longitude: -122.679 },
  { id: "gresham", label: "Gresham", latitude: 45.500, longitude: -122.431 },
  { id: "hawthorne", label: "Hawthorne", latitude: 45.512, longitude: -122.625 },
  { id: "hillsboro", label: "Hillsboro", latitude: 45.523, longitude: -122.989 },
  { id: "hollywood", label: "Hollywood", latitude: 45.536, longitude: -122.620 },
  { id: "inner-east", label: "Inner East", latitude: 45.522, longitude: -122.644 },
  { id: "kenton", label: "Kenton", latitude: 45.583, longitude: -122.687 },
  { id: "kerns", label: "Kerns", latitude: 45.528, longitude: -122.641 },
  { id: "lents", label: "Lents", latitude: 45.479, longitude: -122.563 },
  { id: "lloyd", label: "Lloyd District", latitude: 45.532, longitude: -122.654 },
  { id: "mississippi", label: "Mississippi", latitude: 45.551, longitude: -122.675 },
  { id: "montavilla", label: "Montavilla", latitude: 45.520, longitude: -122.575 },
  { id: "multnomah-village", label: "Multnomah Village", latitude: 45.467, longitude: -122.711 },
  { id: "north-portland", label: "North Portland", latitude: 45.579, longitude: -122.710 },
  { id: "northeast-portland", label: "Northeast Portland", latitude: 45.550, longitude: -122.605 },
  { id: "northwest-portland", label: "Northwest Portland", latitude: 45.536, longitude: -122.706 },
  { id: "old-town", label: "Old Town Chinatown", latitude: 45.526, longitude: -122.672 },
  { id: "pearl", label: "Pearl District", latitude: 45.531, longitude: -122.684 },
  { id: "portland", label: "Portland", latitude: 45.523, longitude: -122.665 },
  { id: "salem", label: "Salem", latitude: 44.939, longitude: -123.039 },
  { id: "sellwood", label: "Sellwood-Moreland", latitude: 45.466, longitude: -122.651 },
  { id: "southeast-portland", label: "Southeast Portland", latitude: 45.495, longitude: -122.610 },
  { id: "southwest-portland", label: "Southwest Portland", latitude: 45.481, longitude: -122.718 },
  { id: "st-johns", label: "St. Johns", latitude: 45.591, longitude: -122.752 },
  { id: "tabor", label: "Tabor", latitude: 45.513, longitude: -122.595 },
  { id: "tigard", label: "Tigard", latitude: 45.429, longitude: -122.772 },
  { id: "vancouver", label: "Vancouver, WA", latitude: 45.638, longitude: -122.661 },
];

const byId = new Map(locationAreas.map(area => [area.id, area]));
const normalize = (label: string) => label.trim().toLowerCase().replace(/\s+/g, " ");
const byLabel = new Map(locationAreas.map(area => [normalize(area.label), area]));
const aliases = new Map([
  ["alberta", "alberta"],
  ["alberta arts district", "alberta"],
  ["downtown", "downtown"],
  ["inner se", "southeast-portland"],
  ["mount tabor", "tabor"],
  ["n", "north-portland"],
  ["n portland", "north-portland"],
  ["ne", "northeast-portland"],
  ["ne portland", "northeast-portland"],
  ["nw", "northwest-portland"],
  ["nw portland", "northwest-portland"],
  ["old town", "old-town"],
  ["pearl", "pearl"],
  ["se", "southeast-portland"],
  ["se portland", "southeast-portland"],
  ["sellwood", "sellwood"],
  ["sw", "southwest-portland"],
  ["sw portland", "southwest-portland"],
  ["st johns", "st-johns"],
  ["vancouver", "vancouver"],
]);

export function getLocationArea(id: unknown): LocationArea | undefined {
  return typeof id === "string" ? byId.get(id) : undefined;
}

/** Accept only known labels or explicit aliases when interpreting older data. */
export function findLocationArea(label: unknown): LocationArea | undefined {
  if (typeof label !== "string") return undefined;
  const key = normalize(label);
  return byLabel.get(key) ?? getLocationArea(aliases.get(key));
}

export type LocationDisclosureKind = "public-exact" | "area-only" | "authorized-exact" | "withheld";

export const locationDisclosureLabel = {
  "public-exact": "Public venue",
  "area-only": "Area only",
  "authorized-exact": "Shared with approved guests",
  withheld: "Location withheld",
} satisfies Record<LocationDisclosureKind, string>;
