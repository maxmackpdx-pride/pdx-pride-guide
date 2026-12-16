import { isBoardArchived } from "./boardArchive";
import { getLocationArea } from "../shared/locationDisclosure";
import { BOARD_POST_TABLES, boardPlacementArea, canSharePublicBoardEvent, projectBoardPlacement, type Board, type StoredPlacement, type VenuePoint } from "./boardLocationPolicy";
import { getAuthorizedManagedPublicVenue } from "./housing/publicVenue";
import { publicBoardMapLocations, type BoardLocationAssociation } from "./boardMapLocations";
import { RESOURCE_MAP_ENTRIES } from "../client/src/lib/resourceMap";
import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { resolveBusinessLocations } from "../shared/businessLocations";
import { needzAccent, type NeedzCategoryId } from "../client/src/lib/needzAccent";

const DAY = 86400000;
export type Placement = { lat: number; lng: number; days: number; venueId?: number | null; areaId?: string | null; keepUntil?: string };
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
  org: { name: string; hours?: string; desc?: string; locationDisclosure?: "withheld"; locations?: { name?: string; address?: string; hours?: string }[] };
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
  const venues = active.flatMap(business => resolveBusinessLocations(business as any).flatMap(point =>
    typeof point.lat === "number" && typeof point.lng === "number"
      ? [{ ...point, lat: point.lat, lng: point.lng, name: business.name, venueId: business.id, kind: "venue" as const, ...(venueClosed(business) ? { closed: true as const } : {}) }]
      : [],
  ));
  return [
    ...input.resources.flatMap(entry => {
      if (entry.org.locationDisclosure === "withheld") return [];
      // First category in catalog order, the same one the map already colors by.
      const category = entry.categories[0]?.id;
      const secondary = category ? needzAccent(category) : undefined;
      return entry.locations.map(p => ({
        ...p, name: entry.org.name, kind: "resource" as const,
        ...(secondary ? { category: category as NeedzCategoryId, secondary } : {}),
        ...(resourceClosed(entry, p) ? { closed: true as const } : {}),
      }));
    }),
    ...venues,
    ...input.events.flatMap(event => {
      if (!event.isPublic || event.isPrivate !== false || event.isHouseParty
        || typeof event.lat !== "number" || typeof event.lng !== "number") return [];
      const { lat, lng } = event;
      const key = venueKey(event.venueName);
      const venue = key && venues.find(point => venueKey(point.name) === key && distanceMetres(point, { lat, lng }) < 18);
      return venue ? [{ lat: venue.lat, lng: venue.lng, name: venue.name, kind: "event" as const, venueId: venue.venueId }] : [];
    }),
  ].filter(p => typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng)) as Waypoint[];
}

export function initializeBoardMapPlacement(db: Database.Database, now = new Date()) {
  db.exec(`CREATE TABLE IF NOT EXISTS board_map_locations (board TEXT NOT NULL, post_id INTEGER NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, PRIMARY KEY(board,post_id))`);
  const columns = new Set((db.prepare("PRAGMA table_info(board_map_locations)").all() as {name:string}[]).map(c => c.name));
  db.transaction(() => {
    for (const [name, type] of [["first_placed_at", "TEXT"], ["expires_at", "TEXT"], ["venue_id", "INTEGER"], ["area_id", "TEXT"]]) {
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
export function readPlacement(db: Database.Database, board: string, id: number): StoredPlacement | undefined {
  return db.prepare("SELECT lat,lng,first_placed_at AS firstPlacedAt,expires_at AS expiresAt,venue_id AS venueId,area_id AS areaId FROM board_map_locations WHERE board=? AND post_id=?").get(board,id) as StoredPlacement | undefined;
}

export function validatePlacement(value: unknown, waypoints: Waypoint[] = [], allowedVenueId?: number | null): Placement | null {
  if (value == null) return null;
  if (typeof value !== "object" || Array.isArray(value)) throw new Error("Choose an area, a linked public venue, or no map location.");
  const { areaId, venueId, lat, lng, days = 7, keepUntil } = value as Record<string, unknown>;
  if (areaId == null && venueId == null && (lat != null || lng != null)) return null; // Older coordinate-only clients fail closed.
  if (keepUntil != null && typeof keepUntil !== "string") throw new Error("Choose a valid expiry.");
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 14) throw new Error("Choose between 1 and 14 days.");
  const timing = { days, ...(typeof keepUntil === "string" ? { keepUntil } : {}) };

  if (areaId != null) {
    const area = getLocationArea(areaId);
    if (!area || venueId != null) throw new Error("Choose one recognized area.");
    return { lat: 0, lng: 0, areaId: area.id, ...timing };
  }
  if (typeof venueId !== "number" || !Number.isSafeInteger(venueId) || venueId !== allowedVenueId) {
    throw new Error("That public venue is not linked to this post.");
  }
  const hasLegacyCoordinates = lat != null || lng != null;
  const venue = waypoints.find(point => point.kind === "venue" && point.venueId === venueId
    && (!hasLegacyCoordinates || (typeof lat === "number" && typeof lng === "number" && distanceMetres(point, { lat, lng }) < 2)));
  if (!venue) throw new Error("Choose the linked venue’s map point.");
  return { lat: venue.lat, lng: venue.lng, venueId, ...timing };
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
    if (!p.keepUntil && p.days > window.maxDays) throw new Error(`Choose up to ${window.maxDays} days${window.renewal ? " for this replacement" : " in your original 14-day window"}.`);
    if (p.keepUntil && (p.keepUntil!==previous?.expiresAt || Date.parse(p.keepUntil)<=+now)) throw new Error("The placement changed. Reload it before editing.");
    const expires = p.keepUntil ? Date.parse(p.keepUntil) : window.renewal ? +now+p.days*DAY : Math.min(+now+p.days*DAY,window.initialEnd);
    db.prepare(`INSERT INTO board_map_locations(board,post_id,lat,lng,first_placed_at,expires_at,venue_id,area_id) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(board,post_id) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,expires_at=excluded.expires_at,venue_id=excluded.venue_id,area_id=excluded.area_id,first_placed_at=CASE WHEN board_map_locations.first_placed_at IS NULL OR board_map_locations.first_placed_at='' THEN excluded.first_placed_at ELSE board_map_locations.first_placed_at END`)
      .run(board,id,p.lat,p.lng,previous?.firstPlacedAt || now.toISOString(),new Date(expires).toISOString(),p.venueId ?? null,p.areaId ?? null);
  })();
}
export function registerBoardPlacement(app: Express, db: Database.Database, requireAuth: RequestHandler, storage: any) {
  initializeBoardMapPlacement(db);
  const waypoints = (): Waypoint[] => buildWaypoints({
    resources: RESOURCE_MAP_ENTRIES,
    businesses: storage.getBusinesses(),
    events: storage.getEvents({status:"LIVE"}),
  });
  const publicVenues = () => buildWaypoints({ resources: [], businesses: storage.getBusinesses(), events: [] });
  const associationWaypoints = ({ businessId, placeId, eventId }: BoardLocationAssociation, venues: Waypoint[]) => {
    const venueId = businessId ?? placeId;
    if (venueId) return venues.filter(point => point.kind === "venue" && point.venueId === venueId);
    if (!eventId) return [];
    const event = storage.getEvent?.(eventId);
    if (!event || !canSharePublicBoardEvent(event)) return [];
    const name = venueKey(event.venueName);
    if (!name) return [];
    const matches = venues.filter(point => point.kind === "venue" && venueKey(point.name) === name);
    if (typeof event.lat === "number" && Number.isFinite(event.lat) && typeof event.lng === "number" && Number.isFinite(event.lng)) {
      return matches.filter(point => distanceMetres(point, { lat: event.lat, lng: event.lng }) < 18);
    }
    return matches.length === 1 ? matches : [];
  };
  const postAssociation = (board: string, post: Record<string, any>): BoardLocationAssociation => {
    if (board === "gigz" && !post.is_remote) return { businessId: post.business_id };
    if (board === "mizzed") return { placeId: post.place_id, eventId: post.event_id };
    return {};
  };
  const postArea = (board: Board, post: Record<string, any>) => boardPlacementArea(
    board, post.neighborhood ?? post.areas ?? post.location ?? post.venue_hint,
  );
  const venueFor = (association: BoardLocationAssociation, venues: Waypoint[], placement?: StoredPlacement): VenuePoint | null => {
    const venue = associationWaypoints(association, venues).find(point =>
      (!placement?.venueId || placement.venueId === point.venueId) && (!placement || distanceMetres(point, placement) < 2));
    return venue?.venueId != null ? { venueId: venue.venueId, name: venue.name, lat: venue.lat, lng: venue.lng } : null;
  };
  // Replace existing venue extensions without extending their original lifetime.
  const legacy = db.prepare(`SELECT * FROM missed_connections p WHERE p.status IN ('ACTIVE','ARCHIVED')
    AND (p.place_id IS NOT NULL OR p.event_id IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM board_map_locations m WHERE m.board='mizzed' AND m.post_id=p.id)`).all() as any[];
  const legacyVenues = legacy.length ? publicVenues() : [];
  for (const post of legacy) {
    const created = new Date(post.created_at);
    if (!Number.isFinite(+created)) continue;
    const point = venueFor(postAssociation("mizzed", post), legacyVenues);
    if (point) savePlacement(db, "mizzed", post.id, { ...point, days: 14 }, created);
  }
  const owner = (board:Board,id:number,userId:number) => {
    if (!Object.hasOwn(BOARD_POST_TABLES,board) || !Number.isSafeInteger(id) || id<1) return null;
    if (board==="mizzed") storage.archiveExpiredMissedConnections?.();
    const post = db.prepare(`SELECT * FROM ${BOARD_POST_TABLES[board]} WHERE id=? AND user_id=?`).get(id,userId) as any;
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
  const managedVenue = (post: Record<string, any>): VenuePoint | null => {
    const point = getAuthorizedManagedPublicVenue(db, {
      type: post.type, name: post.name, userId: post.user_id, propertyManagerId: post.property_manager_id,
    });
    return point ? { name: point.name, venueId: point.venueId, lat: point.latitude, lng: point.longitude } : null;
  };
  const project = (board: Board, post: Record<string, any>, placement?: StoredPlacement) => {
    if (!canPlace(board, post) || post.status === "EXPIRED" || !placement?.firstPlacedAt || !(Date.parse(placement.expiresAt) > Date.now())) return null;
    let venue: VenuePoint | null = null;
    if (placement.areaId == null) {
      if (board === "houz") {
        const managed = placement.venueId != null ? managedVenue(post) : null;
        if (managed?.venueId === placement.venueId) venue = managed;
      } else {
        venue = venueFor(postAssociation(board, post), publicVenues(), placement);
      }
    }
    return projectBoardPlacement(placement, postArea(board, post), venue);
  };

  app.get("/api/boards/:board/posts/:id/map-location", requireAuth, (req,res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const board = String(req.params.board) as Board, id = Number(req.params.id), post = owner(board, id, req.session.userId!);
    if (!post) return res.status(404).json({error:"Your post could not be found."});
    const placement = readPlacement(db, board, id);
    res.json({
      canPlace: canPlace(board, post),
      reopensPost: board === "mizzed" && post.status === "EXPIRED",
      pending: board === "gigz" && post.status === "PENDING",
      placement: project(board, post, placement),
      ...placementWindow(placement?.firstPlacedAt),
      venue: board === "houz" ? managedVenue(post) : venueFor(postAssociation(board, post), publicVenues()),
    });
  });
  app.put("/api/boards/:board/posts/:id/map-location", requireAuth, (req,res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const board = String(req.params.board) as Board, id = Number(req.params.id), post = owner(board, id, req.session.userId!);
    if (!post) return res.status(404).json({error:"Your post could not be found."});
    try {
      const input = req.body?.mapLocation;
      if (input != null && !canPlace(board, post)) return res.status(400).json({error:"This post is closed, unavailable, or remote. Update the post before placing it on Mapz."});
      const managed = board === "houz" ? managedVenue(post) : null;
      const venues = managed ? [{ ...managed, kind: "venue" as const }]
        : associationWaypoints(postAssociation(board, post), publicVenues());
      const point = validatePlacement(input, venues, venues[0]?.venueId);
      if (input != null && point == null) return res.status(400).json({error:"Choose a geographic area or linked public venue."});
      save(board, id, point, req.session.userId!);
      res.json({ placement: project(board, post, readPlacement(db, board, id)) });
    } catch(e:any) {res.status(400).json({error:e.message});}
  });
  const publicVenueResolver = () => {
    const venues = publicVenues();
    return (association: BoardLocationAssociation, placement: StoredPlacement) => venueFor(association, venues, placement);
  };
  app.get("/api/board-map-locations", (req, res) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    const viewer = req.session?.userId;
    res.json(publicBoardMapLocations(db, {
      resolveVenue: publicVenueResolver(),
      isPublicEvent: id => {
        const event = storage.getEvent?.(id);
        return !!event && canSharePublicBoardEvent(event);
      },
      isBlocked: viewer ? author => !!storage.isMemberInteractionBlocked?.(viewer, author) : undefined,
    }));
  });

  return {
    validate: (value: unknown, venue?: number | VenuePoint | null) => {
      const venueId = typeof venue === "number" ? venue : venue?.venueId;
      const waypoints = venue && typeof venue === "object" ? [{ ...venue, kind: "venue" as const }]
        : value && venueId != null ? publicVenues() : [];
      const point = validatePlacement(value, waypoints, venueId);
      if (point) delete point.keepUntil;
      return point;
    },
    save,
    venuePoint: (placeId?: number | null, eventId?: number | null) => {
      const point = venueFor({ placeId, eventId }, publicVenues());
      return point ? { ...point, days: 14 } : null;
    },
    publicVenueResolver,
  };
}
