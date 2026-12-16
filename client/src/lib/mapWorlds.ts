import { readCameraParams } from "../../public/map-foundation/camera.js";
import { mapCoordinates } from "./mapCoordinates";
import { getLocationArea } from "../../../shared/locationDisclosure";

export type MapWorld = "places" | "mizzed" | "gigz" | "giftz" | "sellz";
export type WorldRow = Record<string, any> & { id: number | string };
export type MapBounds = { south: number; north: number; west: number; east: number };
export const WORLD_NAMES: Record<MapWorld, string> = {places:"Placez",mizzed:"Mizzed",gigz:"Gigz",giftz:"Giftz",sellz:"Sellz"};
export const WORLD_DETAIL_KEYS: Record<MapWorld, string> = {places:"place",mizzed:"mizzed",gigz:"gig",giftz:"gift",sellz:"sell"};
export const WORLD_COLORS: Record<MapWorld, string> = {places:"#00FFFF",mizzed:"#FF1FA0",gigz:"#7B00FF",giftz:"#D4FF00",sellz:"#2BFF00"};

export function inMapBounds(point: {lat:number;lng:number}, bounds: MapBounds | null): boolean {
  if (!bounds) return true;
  const longitude = bounds.west <= bounds.east ? point.lng >= bounds.west && point.lng <= bounds.east : point.lng >= bounds.west || point.lng <= bounds.east;
  return longitude && point.lat >= bounds.south && point.lat <= bounds.north;
}
export function roughDistanceMiles(from: {lat:number;lng:number}, to: {lat:number;lng:number}): string {
  const radians = (v:number) => v * Math.PI / 180;
  const dLat = radians(to.lat - from.lat), dLng = radians(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLng / 2) ** 2;
  const miles = 3959 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return miles < 1 ? "Under 1 mi away" : `About ${Math.round(miles)} mi away`;
}
/** Consume a map point projected by the location API. Listing and event rows do not supply coordinates. */
export function locateWorldRow(row: WorldRow, world: MapWorld): WorldRow {
  const { lat, lng, mapPoint, address, eventAddress, eventLat, eventLng, ...listing } = row;
  if (world === "places") return row;
  if (world === "gigz" && row.isRemote) return { ...listing, lat: null, lng: null, locationLabel: "Remote" };
  const area = mapPoint?.disclosure === "area-only" ? getLocationArea(mapPoint.areaId) : undefined;
  if (area) return { ...listing, lat: area.latitude, lng: area.longitude, approximate: true, locationLabel: area.label };
  if ((world === "gigz" || world === "mizzed") && mapPoint?.disclosure === "public-exact" && mapPoint.venueId) {
    const verifiedPoint = mapCoordinates(mapPoint.lat, mapPoint.lng);
    if (verifiedPoint) return { ...listing, ...verifiedPoint, approximate: false, locationLabel: mapPoint.label };
  }
  return { ...listing, lat: null, lng: null, locationLabel: "Location withheld" };
}

export function filterWorldRows(rows: WorldRow[], world: MapWorld, params: URLSearchParams, saved: Set<number> = new Set()): WorldRow[] {
  const get = (key:string) => params.get(`${world}.${key}`) || "";
  const query = get("q").trim().toLowerCase(), type=get("type"), category=get("category"), area=get("area").trim().toLowerCase(), view=get("view");
  const ids=get("ids").split(",").filter(Boolean);
  return rows.filter(row=>{
    if(ids.length && !ids.includes(String(row.id)))return false;
    if (query && ![row.title,row.name,row.description,row.body,row.skills,row.compensation,world === "places" ? row.address : undefined,row.location,row.neighborhood,row.venueHint,row.eventVenue,row.category,row.type].some(value=>String(value||"").toLowerCase().includes(query))) return false;
    if (area && !String(row.neighborhood || row.location || row.venueHint || "").toLowerCase().includes(area)) return false;
    if (view === "mine" && !row.isMine) return false;
    if (view === "saved" && !saved.has(Number(row.id))) return false;
    if (category && row.category !== category) return false;
    if (world === "places" && get("owned") === "1" && !row.queerOwned) return false;
    if (world === "gigz" && ((type && row.postType !== type) || (get("remote") === "1" && !row.isRemote))) return false;
    if (world === "giftz") {
      const grab = row.postType === "GIFT" && String(row.pickupPreference).toLowerCase().replace(/[ -]/g,"") === "opengrab";
      if (type === "GRAB" ? !grab : type && row.postType !== type) return false;
    }
    if (world === "mizzed") {
      if (type === "EVENT" && !row.eventId || type === "PLACEZ" && !row.placeId || type === "TOWN" && (row.eventId || row.beachId || row.placeId) || type === "ROOSTER" && row.beachId !== "rooster-rock" || type === "SAUVIE" && row.beachId !== "sauvie-island") return false;
    }
    if (world === "sellz") {
      if (get("condition") && row.condition !== get("condition")) return false;
      const price=get("price"), cents=Number(row.priceCents);
      if (price === "UNDER25" && cents >= 2500 || price === "25TO100" && (cents < 2500 || cents > 10000) || price === "OVER100" && cents <= 10000) return false;
    }
    return true;
  }).sort((a,b)=> {
    const sort=get("sort");
    if (sort === "PRICE_LOW") return Number(a.priceCents)-Number(b.priceCents);
    if (sort === "PRICE_HIGH") return Number(b.priceCents)-Number(a.priceCents);
    if (sort === "CLOSING") return (Date.parse(a.closesAt)||Infinity)-(Date.parse(b.closesAt)||Infinity);
    if (world === "places") return Number(Boolean(b.queerOwned))-Number(Boolean(a.queerOwned)) || String(a.name).localeCompare(String(b.name));
    const diff=(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0);
    return sort === "oldest" ? -diff : diff;
  });
}

/** Preserve incoming world bookmarks while making the map their product surface. */
export function legacyWorldMapHref(world:MapWorld, search:string, recordId?:string, hash=""):string {
  const old=new URLSearchParams(search),next=new URLSearchParams();next.set("layer",world);
  const id=recordId||old.get("post")||old.get("id")||old.get("place");
  if(id && /^[1-9]\d*$/.test(id))next.set(WORLD_DETAIL_KEYS[world],id);
  const keys:Record<string,string>={q:"q",type:"type",category:"category",neighborhood:"area",remote:"remote",sort:"sort",condition:"condition",price:"price",view:"view"};
  for(const [key,target] of Object.entries(keys)) {
    const value=old.get(key);if(!value || value==="ALL")continue;
    if(world==="places"&&key==="type")next.set("placeTypes",value);
    else next.set(`${world}.${target}`,key==="view"?value.toLowerCase():value);
  }
  if(old.get("mine")==="1")next.set(`${world}.view`,"mine");
  if(old.has("new")||old.get("compose")==="1"||old.get("add")==="1"||/form|compose/.test(hash))next.set("compose",world);
  return `${world === "places" ? "/placez/map" : "/map"}?${next}`;
}

export function readMapCamera(params:URLSearchParams):{center:[number,number];zoom:number;pitch:number;bearing:number;bounds:MapBounds}|null {
  const camera=readCameraParams(params);
  if(!camera)return null;
  const [lng,lat]=camera.center;
  return {center:[lat,lng],zoom:camera.zoom,pitch:camera.pitch,bearing:camera.bearing,bounds:{south:lat,north:lat,west:lng,east:lng}};
}

/** Clear only the selected world's filters; retain camera, layer and other worlds. */
export function clearMapWorldFilters(params: URLSearchParams, world: MapWorld): void {
  for (const key of [...params.keys()]) if (key.startsWith(world + '.')) params.delete(key);
  if (world === 'places') params.delete('placeTypes');
}

/** One category-scoped dataset for Places pins and cards; unlocated records remain browseable. */
export function scopeMapPlaceRows<T extends WorldRow>(rows: T[], types: readonly string[], communityPlaceIds: ReadonlySet<number>, kindFor: (row: T) => string): T[] {
  return rows.filter(row => row.type !== 'nonprofit' && (row.type !== 'group' || !communityPlaceIds.has(Number(row.id))) && types.includes(kindFor(row)));
}

export function appliedMapWorldFilters(params: URLSearchParams, world: MapWorld): [string, string][] {
  return [...params.entries()].filter(([key,value]) => Boolean(value) && (key.startsWith(world + ".") || (world === "places" && key === "placeTypes")));
}
