import { isBoardArchived } from "./boardArchive";
import { withinHousingBounds } from "../shared/housing";
import { RESOURCE_MAP_ENTRIES } from "../client/src/lib/resourceMap";
import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { resolveBusinessLocations } from "../shared/businessLocations";
import { needzAccent, type NeedzCategoryId } from "../client/src/lib/needzAccent";

const DAY = 86400000;
const TABLES = { gigz: "gig_posts", giftz: "gifting_posts", sellz: "sellz_posts", mizzed: "missed_connections", houz: "housing_posts" } as const;
type Board = keyof typeof TABLES;
export type Placement = { lat: number; lng: number; days: number; venueId?: number | null; keepUntil?: string };
type Stored = { lat: number; lng: number; firstPlacedAt: string; expiresAt: string; venueId: number | null };
/**
 * Map waypoint. The first four fields are the original contract. The rest are additive and optional:
 * `kind` says where the point came from; `category`/`secondary` exist on Needz/Service resources only;
 * `closed` is true only when a real record says so (omitted otherwise); event points carry the
 * venue record id (`venueId`) so the client can pick the hologram design for that venue.
 */
export type Waypoint = {
  lat: number; lng: number; name: string; venueId?: number;
  kind?: "resource" | "venue" | "event";
  /** Needz/Service sub-category id (a NeedzCategoryId). */
  category?: NeedzCategoryId;
  /** Accent token for the category, from needzAccent (e.g. "var(--neon-red)"). */
  secondary?: string;
  /** Closed record (permanent status, seasonal/closed hours, or "has closed" resource note). Omitted when open or unknown. */
  closed?: true;
};
export type ResourceWaypointSource = {
  org: { name: string; hours?: string; desc?: string; locations?: { name?: string; address?: string; hours?: string }[] };
  categories: { id: string }[];
  locations: { name: string; address: string; lat: number; lng: number }[];
};
export type VenueWaypointSource = { id: number; name: string; active?: boolean; status?: string | null; hours?: string | null } & Record<string, any>;
export type EventWaypointSource = { lat: unknown; lng: unknown; title?: string; venueName?: string | null; isPublic?: boolean; isPrivate?: boolean; isHouseParty?: boolean };

// "Closed", "Temporarily closed", "Closed for the season", "Seasonally closed", "Closed until spring", "Closed for winter".
// Day-level closures ("Fri closed", "closed noon-1pm") are not a closed place.
const CLOSED_HOURS = /^\s*(?:(?:temporarily|permanently|seasonally)\s+)?closed(?:\s+(?:for\s+(?:the\s+)?(?:season|winter|summer|spring|fall|autumn|year|now|renovations?)|until\b[^.]*|indefinitely|for\s+the\s+(?:winter|summer)\s+season))?\s*\.?\s*$|^\s*(?:closed|closing)\s+for\s+the\s+season\b|^\s*seasonal(?:ly)?\s+closure\b/i;
const HAS_CLOSED = /\b(?:has|have)\s+(?:permanently\s+)?closed\b/i;
export function hoursSayClosed(hours: unknown): boolean { return typeof hours === "string" && CLOSED_HOURS.test(hours); }
export function venueClosed(venue: { status?: string | null; hours?: string | null }): boolean {
  return String(venue.status || "").toUpperCase() === "CLOSED" || hoursSayClosed(venue.hours);
}
export function resourceClosed(entry: ResourceWaypointSource, location?: { name: string; address: string }): boolean {
  const own = location && entry.org.locations?.find(l => (l.name || entry.org.name) === location.name && (l.address || "") === location.address);
  return hoursSayClosed(own?.hours ?? entry.org.hours) || HAS_CLOSED.test(String(entry.org.desc || ""));
}
const venueKey = (name: unknown) => String(name || "").trim().toLowerCase();

export function buildWaypoints(input: { resources: ResourceWaypointSource[]; businesses: VenueWaypointSource[]; events: EventWaypointSource[] }): Waypoint[] {
  const active = input.businesses.filter(b => b.active);
  const venueByName = new Map<string, number>();
  for (const b of active) if (!venueByName.has(venueKey(b.name))) venueByName.set(venueKey(b.name), b.id);
  return [
    ...input.resources.flatMap(entry => {
      // First category in catalog order, the same one the map already colors by.
      const category = entry.categories[0]?.id;
      const secondary = category ? needzAccent(category) : undefined;
      return entry.locations.map(p => ({
        ...p, name: entry.org.name, kind: "resource" as const,
        ...(secondary ? { category: category as NeedzCategoryId, secondary } : {}),
        ...(resourceClosed(entry, p) ? { closed: true as const } : {}),
      }));
    }),
    ...active.flatMap(b => resolveBusinessLocations(b as any).map(p => ({ ...p, name: b.name, venueId: b.id, kind: "venue" as const, ...(venueClosed(b) ? { closed: true as const } : {}) }))),
    ...input.events.filter(e => e.isPublic && !e.isPrivate && !e.isHouseParty).map(e => {
      const venueId = venueByName.get(venueKey(e.venueName));
      return { lat: e.lat, lng: e.lng, name: e.venueName || e.title || "", kind: "event" as const, ...(venueId != null ? { venueId } : {}) };
    }),
  ].filter(p => typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng)) as Waypoint[];
}

export function initializeBoardMapPlacement(db: Database.Database, now = new Date()) {
  db.exec(`CREATE TABLE IF NOT EXISTS board_map_locations (board TEXT NOT NULL, post_id INTEGER NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, PRIMARY KEY(board,post_id))`);
  const columns = new Set((db.prepare("PRAGMA table_info(board_map_locations)").all() as {name:string}[]).map(c => c.name));
  db.transaction(() => {
    for (const [name, type] of [["first_placed_at", "TEXT"], ["expires_at", "TEXT"], ["venue_id", "INTEGER"]]) {
      if (!columns.has(name)) db.exec(`ALTER TABLE board_map_locations ADD COLUMN ${name} ${type}`);
    }
    // Older explicit shares had no clock; grant one bounded initial window, once.
    if (!columns.has("first_placed_at")) db.prepare("UPDATE board_map_locations SET first_placed_at=?, expires_at=? WHERE first_placed_at IS NULL")
      .run(now.toISOString(), new Date(+now + 14 * DAY).toISOString());
  })();
}
export function placementWindow(firstPlacedAt: string | undefined, now = new Date()) {
  const first = firstPlacedAt ? Date.parse(firstPlacedAt) : +now;
  const initialEnd = first + 14 * DAY;
  const renewal = +now >= initialEnd;
  return { renewal, maxDays: renewal ? 5 : Math.max(1, Math.ceil((initialEnd - +now) / DAY)), initialEnd };
}
export function readPlacement(db: Database.Database, board: string, id: number): Stored | undefined {
  return db.prepare("SELECT lat,lng,first_placed_at AS firstPlacedAt,expires_at AS expiresAt,venue_id AS venueId FROM board_map_locations WHERE board=? AND post_id=?").get(board,id) as Stored | undefined;
}
export function validatePlacement(value: unknown, blockers: Waypoint[] = [], allowedVenueId?: number | null, housing = false): Placement | null {
  if (value == null) return null;
  const p = value as Placement;
  if (typeof p.lat !== "number" || typeof p.lng !== "number" || !Number.isFinite(p.lat) || !Number.isFinite(p.lng) || (housing ? !withinHousingBounds(p.lat,p.lng) : p.lat < 45.2 || p.lat > 45.85 || p.lng < -123.15 || p.lng > -122.15))
    throw new Error(housing ? "Choose a point in the Portland metro through Salem region." : "Choose a point in the Portland metro area.");
  const days = p.days ?? 7;
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new Error("Choose between 1 and 14 days.");
  if (p.venueId != null && (!allowedVenueId || p.venueId !== allowedVenueId)) throw new Error("That venue is not linked to this post.");
  if (p.venueId != null) {
    const venue = blockers.find(w => w.kind !== "event" && w.venueId === p.venueId && distanceMetres(w,p) < 2);
    if (!venue) throw new Error("Choose the linked venue’s map point.");
  } else if (blockers.some(w => distanceMetres(w,p) < 18)) throw new Error("Move the pin away from the existing waypoint. Try a nearby cross street.");
  return {lat:p.lat,lng:p.lng,days,venueId:p.venueId || null, ...(typeof p.keepUntil==="string"?{keepUntil:p.keepUntil}:{})};
}
export function distanceMetres(a: {lat:number;lng:number}, b: {lat:number;lng:number}) {
  return Math.hypot((a.lat-b.lat)*111320,(a.lng-b.lng)*111320*Math.cos(a.lat*Math.PI/180));
}
export function savePlacement(db: Database.Database, board: string, id: number, p: Placement | null, now = new Date()) {
  return db.transaction(() => {
    const previous = readPlacement(db,board,id);
    if (!p) {
      // Keep the first-placement clock even when the pin is removed.
      if (previous) db.prepare("UPDATE board_map_locations SET expires_at=? WHERE board=? AND post_id=?").run(now.toISOString(),board,id);
      else db.prepare("INSERT INTO board_map_locations(board,post_id,lat,lng,first_placed_at,expires_at) VALUES (?,?,0,0,'',?)").run(board,id,now.toISOString());
      return;
    }
    const window = placementWindow(previous?.firstPlacedAt,now);
    if (p.days > window.maxDays) throw new Error(`Choose up to ${window.maxDays} days${window.renewal ? " for this replacement" : " in your original 14-day window"}.`);
    if (p.keepUntil && (p.keepUntil!==previous?.expiresAt || Date.parse(p.keepUntil)<=+now)) throw new Error("The placement changed. Reload it before editing.");
    const expires = p.keepUntil ? Date.parse(p.keepUntil) : window.renewal ? +now+p.days*DAY : Math.min(+now+p.days*DAY,window.initialEnd);
    db.prepare(`INSERT INTO board_map_locations(board,post_id,lat,lng,first_placed_at,expires_at,venue_id) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(board,post_id) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,expires_at=excluded.expires_at,venue_id=excluded.venue_id,first_placed_at=CASE WHEN board_map_locations.first_placed_at IS NULL OR board_map_locations.first_placed_at='' THEN excluded.first_placed_at ELSE board_map_locations.first_placed_at END`)
      .run(board,id,p.lat,p.lng,previous?.firstPlacedAt || now.toISOString(),new Date(expires).toISOString(),p.venueId || null);
  })();
}
export function registerBoardPlacement(app: Express, db: Database.Database, requireAuth: RequestHandler, storage: any) {
  initializeBoardMapPlacement(db);
  const waypoints = (): Waypoint[] => buildWaypoints({
    resources: RESOURCE_MAP_ENTRIES,
    businesses: storage.getBusinesses(),
    events: storage.getEvents({status:"LIVE"}),
  });
  const linkedVenue = (post:any) => post.place_id || (post.event_id ? (() => {
    const event=storage.getEvent(post.event_id);
    return storage.getBusinesses().find((b:any) => b.active && b.name.trim().toLowerCase()===event?.venueName?.trim().toLowerCase())?.id;
  })() : null);
  // Replace existing venue extensions without extending their original lifetime.
  const legacy = db.prepare(`SELECT * FROM missed_connections p WHERE p.status IN ('ACTIVE','ARCHIVED')
    AND (p.place_id IS NOT NULL OR p.event_id IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM board_map_locations m WHERE m.board='mizzed' AND m.post_id=p.id)`).all() as any[];
  for (const post of legacy) {
    const created=new Date(post.created_at),venueId=linkedVenue(post);
    if (!Number.isFinite(+created)) continue;
    const point=waypoints().find(w=>w.kind!=="event"&&w.venueId===venueId);
    if(point) savePlacement(db,"mizzed",post.id,{...point,venueId,days:14},created);
  }
  const owner = (board:string,id:number,userId:number) => {
    if (!Object.hasOwn(TABLES,board) || !Number.isSafeInteger(id) || id<1) return null;
    if (board==="mizzed") storage.archiveExpiredMissedConnections?.();
    const post = db.prepare(`SELECT * FROM ${TABLES[board as Board]} WHERE id=? AND user_id=?`).get(id,userId) as any;
    return post;
  };
  const save = (board:string,id:number,point:Placement|null, viewerId?: number) => db.transaction(()=>{
    // Repinning after expiry is an explicit owner renewal, never permission to
    // resurrect a closed or moderated post. Active pins cannot extend a listing.
    if (board === "mizzed" && point && viewerId) {
      const expired = db.prepare("SELECT 1 FROM missed_connections WHERE id=? AND status='EXPIRED'").get(id);
      if (expired && !storage.renewMissedConnection(id, viewerId)) throw Error("This post cannot be renewed.");
    }
    savePlacement(db,board,id,point);
  })();
  const canPlace = (board:string,post:any) => {
    if(isBoardArchived(db,board==="houz"?"housing":board as any,post.id))return false;
    if(board==="gigz")return ['LIVE','PENDING'].includes(post.status) && !post.is_remote;
    if(board==="houz")return ['ACTIVE','FILLED'].includes(post.status) && !post.hidden && !post.gone;
    if(board==="mizzed")return post.status==="ACTIVE" || post.status==="EXPIRED";
    if(board==="sellz")return ['ACTIVE','RESERVED'].includes(post.status) && (post.status==='RESERVED' || !post.expires_at || Date.parse(post.expires_at)>Date.now());
    return ['OPEN','THREE_INTERESTED','POSTER_CHOOSING','PICKUP_PENDING','REOPENED','LOOKING','OFFER_PENDING'].includes(post.status) && (post.status==='PICKUP_PENDING' || !post.expires_at || Date.parse(post.expires_at)>Date.now());
  };
  app.get("/api/board-map-waypoints", (_req,res) => {res.setHeader("Cache-Control","no-store");res.json(waypoints());});
  app.get("/api/boards/:board/posts/:id/map-location", requireAuth, (req,res) => {
    const board=String(req.params.board),id=Number(req.params.id),post=owner(board,id,req.session.userId!);
    if (!post) return res.status(404).json({error:"Your post could not be found."});
    const placement=readPlacement(db,board,id),window=placementWindow(placement?.firstPlacedAt);
    res.setHeader("Cache-Control","private, no-store");
    const venueId=board==="mizzed"?linkedVenue(post):null;
    res.json({canPlace:canPlace(board,post),reopensPost:board==="mizzed"&&post.status==="EXPIRED",pending:board==="gigz"&&post.status==="PENDING",placement:placement?.firstPlacedAt ? placement : null,...window,venue:venueId?waypoints().find(w=>w.kind!=="event"&&w.venueId===venueId):null});
  });
  app.put("/api/boards/:board/posts/:id/map-location", requireAuth, (req,res) => {
    const board=String(req.params.board),id=Number(req.params.id),post=owner(board,id,req.session.userId!);
    if (!post) return res.status(404).json({error:"Your post could not be found."});
    try {
      if(req.body.mapLocation!=null && !canPlace(board,post)) return res.status(400).json({error:"This post is closed, unavailable, or remote. Update the post before placing it on Mapz."});
      const point=validatePlacement(req.body.mapLocation,waypoints(),board==="mizzed"?linkedVenue(post):null,board==="houz");
      save(board,id,point,req.session.userId!);
      res.setHeader("Cache-Control","private, no-store");res.json({placement:readPlacement(db,board,id) || null});
    } catch(e:any) {res.status(400).json({error:e.message});}
  });
  return {
    validate: (value: unknown, venueId?: number | null, housing = false) => {const point=validatePlacement(value,waypoints(),venueId,housing);if(point)delete point.keepUntil;return point;},
    save,
    venuePoint: (placeId?:number|null,eventId?:number|null) => {
      const venueId=linkedVenue({place_id:placeId,event_id:eventId});
      const point=waypoints().find(w=>w.kind!=="event"&&w.venueId===venueId);
      return point?{lat:point.lat,lng:point.lng,venueId,days:14}:null;
    },
  };
}
