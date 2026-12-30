import { registerRidePickups } from "./ridePickups";
import { sameOrigin } from "./mapSocialRoutes";
import { publicDirectoryVenueName, publicGigLocation } from "./boardLocationPolicy";
import { registerRidePreference, rideMatch, rideFriendsOnly, rideTicket } from "./rideAudience";
import type { DecisionNotice } from "./decisionInbox";
import { decisionThreadId } from "@shared/decisionInbox";
import { findLocationArea, locationDisclosureLabel } from "@shared/locationDisclosure";
import { isEventLocationWithheld } from "./venueCoordinates";
import { projectLocation } from "./locationProjection";
import { buildRidezWaypoints } from "./ridezWaypoints";
import type Database from "better-sqlite3";
import type { Express, RequestHandler, Response } from "express";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import type { Event } from "@shared/schema";
import { expandMultiDayEvents } from "@shared/multiDayEvents";
import {
  pacificCalendarDate,
  parsePacificDateTime,
} from "@shared/missedConnections";
import { registerNightRides, type RideNotice } from "./nightRides";
import { createRideNeeds, registerRideNeedRoutes, NEED_EXPIRY_AFTER_END_MS } from "./rideNeeds";
import type { IStorage } from "./storage";

export const RIDE_DRIVER_VISIBLE_TO_VIEWER = `u.status='active' AND NOT EXISTS (SELECT 1 FROM member_blocks b WHERE
    (b.blocker_user_id=@viewer AND b.blocked_user_id=o.driver_id) OR
    (b.blocked_user_id=@viewer AND b.blocker_user_id=o.driver_id))`;

// Lease IDs identify a seat for one uninterrupted membership. Never revive
// sharing when SQLite reuses an offer ID, or a passenger rejoins the same ride.
export function ensureSeatKeys(db: Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS ride_seat_keys (
    offer INTEGER NOT NULL, rider INTEGER NOT NULL, ticket TEXT NOT NULL, PRIMARY KEY(offer,rider)
  );
  CREATE TRIGGER IF NOT EXISTS issue_ride_key AFTER INSERT ON event_ride_offers
    BEGIN INSERT OR REPLACE INTO ride_seat_keys VALUES(new.id,0,hex(randomblob(16))); END;
  CREATE TRIGGER IF NOT EXISTS issue_seat_key AFTER INSERT ON event_ride_requests
    BEGIN INSERT OR REPLACE INTO ride_seat_keys VALUES(new.offer_id,new.rider_id,hex(randomblob(16))); END;
  CREATE TRIGGER IF NOT EXISTS clear_ride_key AFTER DELETE ON event_ride_offers
    BEGIN DELETE FROM ride_seat_keys WHERE offer=old.id; END;
  CREATE TRIGGER IF NOT EXISTS clear_seat_key AFTER DELETE ON event_ride_requests
    BEGIN DELETE FROM ride_seat_keys WHERE offer=old.offer_id AND rider=old.rider_id; END;
  CREATE TRIGGER IF NOT EXISTS reset_seat_key AFTER UPDATE OF accepted ON event_ride_requests
    WHEN new.accepted!=old.accepted
    BEGIN INSERT OR REPLACE INTO ride_seat_keys VALUES(new.offer_id,new.rider_id,hex(randomblob(16))); END;`);
}

export function createPlanningStore(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS event_gig_links (
      gig_id INTEGER PRIMARY KEY REFERENCES gig_posts(id) ON DELETE CASCADE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, occurrence TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS event_gig_occurrence ON event_gig_links(event_id,occurrence);
    CREATE TABLE IF NOT EXISTS event_ride_offers (
      id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      occurrence TEXT NOT NULL, driver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      area TEXT NOT NULL, seats INTEGER NOT NULL CHECK(seats BETWEEN 1 AND 8),
      UNIQUE(event_id,occurrence,driver_id)
    );
    CREATE TABLE IF NOT EXISTS event_ride_needs (
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, occurrence TEXT NOT NULL,
      rider_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK(direction IN ('arriving','departing')), area TEXT NOT NULL,
      PRIMARY KEY(event_id,occurrence,rider_id,direction)
    );
    CREATE TABLE IF NOT EXISTS event_ride_requests (
      offer_id INTEGER NOT NULL REFERENCES event_ride_offers(id) ON DELETE CASCADE,
      rider_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(offer_id,rider_id)
    )
  `);
  ensureSeatKeys(db);
  db.exec(`INSERT OR IGNORE INTO ride_seat_keys SELECT id,0,hex(randomblob(16)) FROM event_ride_offers;
    INSERT OR IGNORE INTO ride_seat_keys SELECT offer_id,rider_id,hex(randomblob(16)) FROM event_ride_requests;`);
  return {
    linkGig(gigId: number, eventId: number, date: string) {
      db.prepare(
        "INSERT INTO event_gig_links(gig_id,event_id,occurrence) VALUES(?,?,?)",
      ).run(gigId, eventId, date);
    },
    gigLink(gigId: number) {
      return db.prepare(
        "SELECT event_id AS eventId, occurrence AS occurrenceDate FROM event_gig_links WHERE gig_id=?",
      ).get(gigId) as { eventId: number; occurrenceDate: string } | undefined;
    },
    relinkGig(gigId: number, eventId: number, occurrenceDate: string) {
      db.prepare(`INSERT INTO event_gig_links(gig_id,event_id,occurrence) VALUES(?,?,?)
        ON CONFLICT(gig_id) DO UPDATE SET event_id=excluded.event_id, occurrence=excluded.occurrence`)
        .run(gigId, eventId, occurrenceDate);
    },
    gigs(eventId: number, date: string) {
      return db
        .prepare(
          `SELECT g.id,g.title,g.post_type AS postType,g.created_at AS createdAt,g.location,
        g.description,g.compensation,g.gig_date AS gigDate,g.gig_time AS gigTime, g.is_remote AS isRemote, g.business_id AS businessId FROM event_gig_links l
        JOIN gig_posts g ON g.id=l.gig_id WHERE l.event_id=? AND l.occurrence=? AND g.status='LIVE'
        AND g.post_type='POSTING_GIG' ORDER BY g.id DESC`,
        )
        .all(eventId, date)
        .map(row => {
          const { isRemote, businessId, ...gig } = row as Record<string, unknown>;
          return { ...gig, location: publicGigLocation(gig.location, isRemote, publicDirectoryVenueName(db, businessId)) };
        });
    },
    rides(eventId: number, date: string, viewer: number) {
      const offers = db
        .prepare(
          `SELECT o.id,o.area,u.username AS driver,o.driver_id=@viewer AS mine,
        o.seats-(SELECT COUNT(*) FROM event_ride_requests WHERE offer_id=o.id AND accepted=1) AS remaining,
        (SELECT accepted FROM event_ride_requests WHERE offer_id=o.id AND rider_id=@viewer) AS myRequest
        FROM event_ride_offers o JOIN users u ON u.id=o.driver_id WHERE o.event_id=@eventId AND o.occurrence=@date
        AND ${RIDE_DRIVER_VISIBLE_TO_VIEWER} ORDER BY o.id DESC`,
        )
        .all({ eventId, date, viewer }) as Array<{
        id: number;
        area: string;
        driver: string;
        mine: number;
        remaining: number;
        myRequest: number | null;
      }>;
      const requests =
        db.prepare(`SELECT r.rider_id AS id,u.username,r.accepted FROM event_ride_requests r
        JOIN users u ON u.id=r.rider_id WHERE offer_id=? AND r.accepted>=0 AND u.status='active' AND NOT EXISTS (
          SELECT 1 FROM member_blocks b WHERE (b.blocker_user_id=? AND b.blocked_user_id=r.rider_id)
          OR (b.blocked_user_id=? AND b.blocker_user_id=r.rider_id)) ORDER BY r.rider_id`);
      return offers.map((o) => ({
        ...o,
        mine: !!o.mine,
        myRequest: o.myRequest === -1 ? null : o.myRequest,
        declined: o.myRequest === -1,
        requests: o.mine ? (requests.all(o.id, viewer, viewer) as {id:number; username:string; accepted:number}[])
          .filter(r => r.accepted === 1 || rideMatch(db,r.id,viewer)) : [],
      }));
    },
    offer(
      eventId: number,
      date: string,
      viewer: number,
      area: string,
      seats: number,
    ) {
      return (
        db
          .prepare(
            "INSERT INTO event_ride_offers(event_id,occurrence,driver_id,area,seats) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
          )
          .run(eventId, date, viewer, area, seats).changes > 0
      );
    },
    cancel(id: number, viewer: number) {
      return db.transaction(() => {
        if (
          !db
            .prepare(
              "SELECT 1 FROM event_ride_offers WHERE id=? AND driver_id=?",
            )
            .get(id, viewer)
        )
          return false;
        db.prepare("DELETE FROM event_ride_requests WHERE offer_id=?").run(id);
        db.prepare("DELETE FROM event_ride_offers WHERE id=?").run(id);
        return true;
      })();
    },
    request(id: number, viewer: number) {
      return (
        db
          .prepare(
            `INSERT INTO event_ride_requests(offer_id,rider_id)
        SELECT o.id,@viewer FROM event_ride_offers o JOIN users u ON u.id=o.driver_id WHERE o.id=@id AND o.driver_id<>@viewer AND ${RIDE_DRIVER_VISIBLE_TO_VIEWER}
        AND o.seats>(SELECT COUNT(*) FROM event_ride_requests WHERE offer_id=o.id AND accepted=1)
        ON CONFLICT DO NOTHING`,
          )
          .run({ id, viewer }).changes > 0
      );
    },
    withdraw(id: number, viewer: number) {
      db.prepare(
        "DELETE FROM event_ride_requests WHERE offer_id=? AND rider_id=?",
      ).run(id, viewer);
    },
    accept(id: number, rider: number, driver: number) {
      return (
        db
          .prepare(
            `UPDATE event_ride_requests SET accepted=1 WHERE offer_id=@id AND rider_id=@rider AND accepted=0 AND EXISTS
        (SELECT 1 FROM event_ride_offers o WHERE o.id=@id AND o.driver_id=@driver AND o.seats>
        (SELECT COUNT(*) FROM event_ride_requests WHERE offer_id=@id AND accepted=1)) AND NOT EXISTS
        (SELECT 1 FROM member_blocks WHERE (blocker_user_id=@driver AND blocked_user_id=@rider)
          OR (blocker_user_id=@rider AND blocked_user_id=@driver))`,
          )
          .run({ id, rider, driver }).changes > 0
      );
    },
    hostedCandidates(viewer: number) {
      return db
        .prepare(
          `SELECT e.id,e.title,e.date_start AS dateStart FROM events e JOIN users u ON u.id=?
        WHERE e.status='LIVE' AND (EXISTS(SELECT 1 FROM event_hosts h WHERE h.event_id=e.id AND h.user_id=u.id)
          OR lower(ltrim(trim(e.claimed_by),'@')) IN (lower(u.email),lower(u.username))
          OR (coalesce(e.source,'') <> 'community_tip' AND e.is_claimable=0
            AND coalesce(trim(e.claimed_by),'')='' AND NOT EXISTS(SELECT 1 FROM event_hosts h WHERE h.event_id=e.id)
            AND lower(ltrim(trim(e.submitted_by),'@')) IN (lower(u.email),lower(u.username))))
        ORDER BY e.date_start DESC,e.id`,
        )
        .all(viewer) as { id: number; title: string; dateStart: string }[];
    },
    going(eventId: number, now: string) {
      return (
        db
          .prepare(
            `SELECT COUNT(*) AS n FROM attendances WHERE event_id=? AND is_active=1
        AND (expires_at IS NULL OR expires_at>?)`,
          )
          .get(eventId, now) as { n: number }
      ).n;
    },
  };
}

export function registerEventPlanning(
  app: Express,
  db: Database.Database,
  storage: IStorage,
  requireAuth: RequestHandler,
  visible: (event: Pick<Event, "dateStart">) => boolean,
  moderate: (
    res: Response,
    board: string,
    fields: Record<string, string>,
  ) => boolean,
  notifyRiders?: RideNotice,
  inbox?: DecisionNotice,
) {
  // Seat asks and answers land in the Inbox (Dec 14), name-free, one thread per ride night.
  const seatThread = (eventId: number, date: string, to: number) => decisionThreadId("ride", eventId + ":" + date, to);
  const store = createPlanningStore(db);
  registerRidePreference(app,db,requireAuth);
  function occurrence(id: number, date: unknown) {
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    )
      return undefined;
    const event = storage.getEvent(id);
    if (
      !event ||
      event.status !== "LIVE" ||
      !hasPublicEventFlags(event) ||
      !visible(event)
    )
      return undefined;
    return expandMultiDayEvents([event]).find(
      (e) => pacificCalendarDate(e.dateStart) === date,
    );
  }
  const path = "/api/events/:id/occurrences/:date/planning";
  const scope: RequestHandler = (req, res, next) => {
    const event = occurrence(Number(req.params.id), req.params.date);
    if (!event) {
      res.status(404).json({ error: "Event occurrence unavailable" });
      return;
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.locals.event = event;
    res.locals.date = req.params.date;
    res.locals.open =
      (parsePacificDateTime(event.dateEnd || event.dateStart) ?? 0) >=
      Date.now();
    next();
  };
  const night = registerNightRides(
    app,
    db,
    storage,
    requireAuth,
    scope,
    path,
    notifyRiders,
    () => pickups.remind(),
  );
  const pickups = registerRidePickups(app, db, requireAuth, occurrence, inbox);
  const destination=(event:Event)=>isEventLocationWithheld(event)?"Private venue":
    findLocationArea(event.neighborhood)?.label ?? (event.venueName || null);
  const expires=(event:Event,kind?:string)=>(parsePacificDateTime(event.dateEnd || event.dateStart)??0)
    + (kind==="home"||kind==="afterz"?NEED_EXPIRY_AFTER_END_MS:0);
  // Keep the show's own cutoff unchanged. Only departure coordination continues
  // for the same half hour as its public venue check-in.
  const homeOpen=(event:Event)=>!!venueAt(event) && expires(event,"home")>Date.now();
  const hasTicket=(value:unknown,offer:number,rider=0)=>value===undefined ||
    (typeof value==="string" && value===rideTicket(db,offer,rider));
  const rideNeedStore = createRideNeeds(db, storage);
  /** Public venue coordinates only (house parties / registration-only stay unlocated). */
  const venueAt = (event: Event) => {
    const point = !isEventLocationWithheld(event) && event.lat != null && event.lng != null
      ? { latitude: event.lat, longitude: event.lng } : null;
    const location = projectLocation({ kind: "public-exact", point });
    return location.kind === "public-exact" ? { lat: location.latitude, lng: location.longitude } : null;
  };
  registerRideNeedRoutes(app, rideNeedStore, storage, requireAuth, moderate, { notify: notifyRiders, startWatch: night.startWatch });
  app.get("/api/ridez/waypoints", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(buildRidezWaypoints(storage.getEvents({ status: "LIVE" }).filter(visible), storage.getBusinesses()));
  });
  app.get("/api/events/mine/ride-requests", requireAuth, (req,res) => {
    res.set("Cache-Control","private, no-store").vary("Cookie");
    const viewer=req.session.userId!;
    if (storage.getUserById(viewer)?.status!=="active") return res.sendStatus(403);
    const rows=db.prepare(`SELECT o.id,o.event_id AS eventId,o.occurrence,r.accepted,u.username AS driver FROM event_ride_requests r
      JOIN event_ride_offers o ON o.id=r.offer_id JOIN users u ON u.id=o.driver_id
      WHERE r.rider_id=@viewer AND r.accepted IN (0,-1) AND ${RIDE_DRIVER_VISIBLE_TO_VIEWER}
      ORDER BY o.occurrence,o.id`).all({viewer}) as {id:number;eventId:number;occurrence:string;accepted:number;driver:string}[];
    res.json(rows.flatMap(row => {
      const event=occurrence(row.eventId,row.occurrence);
      const offer=night.offer(row.id);
      const plan = night.plan(row.id);
      if (!event || !offer || !night.visible(offer,plan,viewer) || plan?.departed ||
          (plan?.leave_by && plan.leave_by<=Date.now()) || expires(event,plan?.kind)<=Date.now()) return [];
      const area=findLocationArea(offer.area)?.label ?? null;
      return [{id:row.id,eventId:row.eventId,occurrence:row.occurrence,title:event.title, poster:event.posterImageUrl ?? null, kind:plan?.kind ?? "carpool",
        ticket:rideTicket(db,row.id,viewer),area,driver:row.driver,leaveBy:plan?.leave_by??null,
        estimatedArrivalAt:plan?.arrival_at??null,
        eventStartsAt:parsePacificDateTime(event.dateStart),destination:plan?.kind==="home"?area:destination(event),
        status:row.accepted===-1 ? "declined" : "pending"}];
    }));
  });
  app.get("/api/night/ride-waypoints", requireAuth, (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    const viewer = req.session.userId!;
    const candidates = db
      .prepare(
        `SELECT o.id,o.driver_id,u.username AS driver,o.event_id,o.occurrence,o.area,
        COALESCE(x.pickup_at,p.leave_by) AS leaveBy,
        o.seats-(SELECT COUNT(*) FROM event_ride_requests r WHERE r.offer_id=o.id AND r.accepted=1) AS remaining
      FROM event_ride_offers o JOIN users u ON u.id=o.driver_id AND u.status='active' JOIN night_ride_plans p ON p.offer_id=o.id
      LEFT JOIN ride_pickups x ON x.offer=o.id AND x.rider=?
      WHERE p.departed IS NULL AND (p.leave_by IS NULL OR COALESCE(x.pickup_at,p.leave_by)>?) AND o.occurrence>=? ORDER BY o.occurrence,o.id LIMIT 1000`,
      )
      .all(
        viewer,Date.now(),
        pacificCalendarDate(new Date(Date.now() - 86400000).toISOString()),
      ) as {
      id: number;
      driver_id: number;
      driver: string;
      leaveBy: number|null;
      event_id: number;
      occurrence: string;
      area: string;
      remaining: number;
    }[];
    res.json(
      candidates.flatMap((o) => {
        const event = occurrence(o.event_id, o.occurrence),
          meta = night.plan(o.id);
        if (
          !meta ||
          !event ||
          !venueAt(event) ||
          expires(event,meta.kind)<=Date.now() ||
          storage.getMemberBlockStatus(viewer, o.driver_id)
            .interactionBlocked ||
          !night.visible(o, meta, viewer)
        )
          return [];
        const seat=db.prepare("SELECT accepted FROM event_ride_requests WHERE offer_id=? AND rider_id=?")
          .get(o.id,viewer) as {accepted:number}|undefined;
        const mine=o.driver_id===viewer,participant=mine||seat?.accepted===1;
        const area=findLocationArea(o.area)?.label ?? null;
        return [
          {
            id: o.id,
            eventId: event.id,
            occurrence: o.occurrence,
            title: event.title,
            poster: event.posterImageUrl ?? null,
            lat: event.lat,
            lng: event.lng,
            kind: meta.kind,
            ticket:rideTicket(db,o.id,seat?viewer:0),mine,driver:o.driver,area,
            friendsOnly:rideFriendsOnly(db,o.id),declined:seat?.accepted===-1,
            myRequest:seat && seat.accepted>=0?seat.accepted:null,
            destination:meta.kind==="home"?area:destination(event),
            eventStartsAt:parsePacificDateTime(event.dateStart),eventEndsAt:parsePacificDateTime(event.dateEnd),
            remaining: o.remaining,
            leaveBy: o.leaveBy,
            estimatedArrivalAt:o.leaveBy===meta.leave_by?meta.arrival_at:null,
            faces: participant ? night.peers(o.id, viewer) : [],
          },
        ];
      }),
    );
  });
  app.get(path, scope, (req, res) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    const { event, date, open } = res.locals;
    const sessionId = req.session?.userId;
    const viewer =
      sessionId && storage.getUserById(sessionId)?.status === "active"
        ? sessionId
        : undefined;
    const rides = viewer
      ? store.rides(event.id, date, viewer).flatMap((ride) => {
          const meta = night.plan(ride.id),
            offer = night.offer(ride.id);
          if (!offer || !night.visible(offer, meta, viewer)) return [];
          const joined = ride.mine || ride.myRequest === 1;
          const personal=ride.myRequest===1?db.prepare("SELECT pickup_at AS pickupAt FROM ride_pickups WHERE offer=? AND rider=?")
            .get(ride.id,viewer) as {pickupAt:number}|undefined:undefined;
          const departure=personal?.pickupAt??meta?.leave_by;
          const active=!!meta && !meta.departed && (!departure || departure>Date.now()) &&
            (expires(event,meta.kind)>Date.now() || !!personal && (parsePacificDateTime(event.dateEnd)??0)+30*60_000>Date.now());
          const authorized=joined && active && !isEventLocationWithheld(event);
          return [
            {
              ...ride,
              area: findLocationArea(ride.area)?.label ?? locationDisclosureLabel.withheld,
              ticket:rideTicket(db,ride.id,ride.myRequest!=null||ride.declined?viewer:0),
              requests: ride.requests.filter(r=>r.accepted===1 || night.visible(offer,meta,r.id))
                .map(r=>({...r,ticket:rideTicket(db,ride.id,r.id)})),
              plan: meta
                ? {
                    kind: meta.kind,
                    friendsOnly:rideFriendsOnly(db,ride.id),
                    meeting: authorized ? meta.meeting : null,
                    meetingDisclosure: authorized && meta.meeting ? "authorized-exact" : "withheld",
                    publicLandmark: meta.kind !== "afterz" && venueAt(event) ? event.venueName : null,
                    leaveBy: departure??null,
                    estimatedArrivalAt:departure===meta.leave_by?meta.arrival_at:null,
                    oneWay: !!meta.one_way,
                    departed: !!meta.departed,
                  }
                : null,
              faces: joined && meta ? night.peers(ride.id, viewer) : [],
            },
          ];
        })
      : null;
    const attending = !!viewer && night.attendance(event.id, viewer);
    const homeArea = attending ? findLocationArea(night.present(event.id, date, viewer)?.area)?.label ?? null : null;
    const needs = viewer ? db.prepare(`SELECT n.rider_id,u.username,n.direction,n.area,n.rider_id=@viewer AS mine
      FROM event_ride_needs n JOIN users u ON u.id=n.rider_id AND u.status='active'
      WHERE n.event_id=@eventId AND n.occurrence=@date
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_user_id=@viewer AND b.blocked_user_id=n.rider_id)
        OR (b.blocked_user_id=@viewer AND b.blocker_user_id=n.rider_id))
      AND (n.rider_id=@viewer OR (@open AND n.direction='arriving') OR
        (@home AND n.direction='departing' AND lower(n.area)=lower(@homeArea) AND EXISTS(SELECT 1 FROM night_matching_presence p JOIN attendances a ON a.event_id=p.event_id AND a.user_id=p.user_id
          WHERE p.event_id=n.event_id AND p.occurrence=n.occurrence AND p.user_id=n.rider_id AND p.valid_until>@now
          AND lower(trim(p.home_area))=lower(n.area) AND a.is_active=1 AND (a.expires_at IS NULL OR a.expires_at>@nowIso))))
      ORDER BY mine DESC,n.rowid DESC`).all({viewer,eventId:event.id,date,open:Number(res.locals.open),home:Number(homeOpen(event)),homeArea:homeArea?.trim() || null,now:Date.now(),nowIso:new Date().toISOString()})
      .flatMap(row => {
        const {rider_id,...card} = row as {rider_id:number; username:string; direction:string; area:string; mine:number};
        return rideMatch(db,rider_id,viewer) ? [{ ...card, area: findLocationArea(card.area)?.label ?? locationDisclosureLabel.withheld }] : [];
      }) : null;
    const allowGps = !!venueAt(event);
    res.json({
      title: event.title,
      poster: event.posterImageUrl,
      venue: isEventLocationWithheld(event) ? "Private venue" : event.venueName,
      destination:destination(event),eventStartsAt:parsePacificDateTime(event.dateStart),
      eventEndsAt:parsePacificDateTime(event.dateEnd),
      gpsAvailable: allowGps,
      attending,
      homeArea,
      needs,
      rideNeeds: viewer ? rideNeedStore.list(viewer, { eventId: event.id, occurrence: date, at: venueAt(event) }) : null,
      checked: viewer && allowGps ? !!night.present(event.id, date, viewer) : false,
      onSiteWindow:
        allowGps && (parsePacificDateTime(event.dateStart) ?? Infinity) - 30 * 60000 <=
          Date.now() &&
        (parsePacificDateTime(event.dateEnd) ?? 0) + 30 * 60000 > Date.now(),
      canPostGig: !!viewer && open && storage.isUserEventHost(event.id, viewer),
      open,
      gigs: store.gigs(event.id, date),
      rides,
    });
  });
  app.post(path + "/needs", requireAuth, scope, (req, res) => {
    const { event, date, open } = res.locals;
    if (!open && !(req.body?.direction==="departing" && homeOpen(event)))
      return res.status(409).json({ error: "This occurrence has passed" });
    const area = findLocationArea(req.body?.area)?.label;
    const direction = req.body?.direction === "departing" ? "departing" : req.body?.direction === "arriving" ? "arriving" : null;
    if (!direction || !area)
      return res.status(400).json({ error: "Choose a ride direction and neighborhood." });
    if (moderate(res, "Ride need", { area })) return;
    const at = venueAt(event);
    const end = parsePacificDateTime(event.dateEnd || event.dateStart) ?? Date.now();
    rideNeedStore.post(req.session.userId!, { eventId: event.id, occurrence: date, direction, area, lat: at?.lat ?? null, lng: at?.lng ?? null, expiresAt: end + NEED_EXPIRY_AFTER_END_MS });
    res.status(201).json({ ok: true });
  });
  app.delete(path + "/needs/me", requireAuth, scope, (req, res) => {
    rideNeedStore.remove(req.session.userId!, res.locals.event.id, res.locals.date);
    res.json({ ok: true });
  });
  app.put(path + "/needs/:direction", requireAuth, scope, (req, res) => {
    const { event, date, open } = res.locals;
    const direction = req.params.direction;
    const viewer = req.session.userId!;
    if (direction !== "arriving" && direction !== "departing") return res.status(400).json({ error: "Choose going or departing." });
    if (!open && !(direction==="departing" && homeOpen(event)))
      return res.status(409).json({ error: "This occurrence has passed." });
    const area = findLocationArea(direction === "departing"
      ? (night.attendance(event.id, viewer) && night.present(event.id,date,viewer)?.area)
      : req.body.area)?.label;
    if (!area)
      return res.status(400).json({ error: direction === "departing" ? "Check in at the venue with your destination neighborhood." : "Choose a pickup neighborhood." });
    if (moderate(res, "Event ride request", { area })) return;
    db.prepare(`INSERT INTO event_ride_needs(event_id,occurrence,rider_id,direction,area) VALUES(?,?,?,?,?)
      ON CONFLICT(event_id,occurrence,rider_id,direction) DO UPDATE SET area=excluded.area`).run(event.id,date,viewer,direction,area);
    res.json({ ok:true });
  });
  app.delete(path + "/needs/:direction", requireAuth, scope, (req, res) => {
    db.prepare("DELETE FROM event_ride_needs WHERE event_id=? AND occurrence=? AND rider_id=? AND direction=?")
      .run(res.locals.event.id,res.locals.date,req.session.userId!,String(req.params.direction));
    res.json({ ok:true });
  });
  app.post(path + "/rides", requireAuth, scope, (req, res) => {
    const { event, date, open } = res.locals;
    if (!open && !(req.body?.kind==="home" && homeOpen(event)) &&
        !(req.body?.kind==="afterz" && expires(event,"afterz")>Date.now())) {
      res.status(409).json({ error: "This occurrence has passed" });
      return;
    }
    const area = findLocationArea(req.body?.area)?.label;
    const seats = req.body?.seats;
    if(req.body?.friendsOnly!==undefined && typeof req.body.friendsOnly!=="boolean")
      return res.status(400).json({error:"Choose who can request a seat."});
    if (
      !area ||
      !Number.isInteger(seats) ||
      seats < 2 ||
      seats > 8
    ) {
      res
        .status(400)
        .json({ error: "Enter a departure neighborhood and 2 to 8 seats" });
      return;
    }
    const user = req.session.userId!,
      meta = night.parse(req.body, event, date, user);
    if (typeof meta === "string") return res.status(400).json({ error: meta });
    if (moderate(res, "Event carpool", { area, meeting: meta?.meeting ?? "" }))
      return;
    const added = db.transaction(() => {
      if (!store.offer(event.id, date, user, area, seats)) return false;
      if (meta || req.body.friendsOnly) {
        const row = db
          .prepare(
            "SELECT id FROM event_ride_offers WHERE event_id=? AND occurrence=? AND driver_id=?",
          )
          .get(event.id, date, user) as { id: number };
        if(meta)night.save(row.id, meta);
        if(req.body.friendsOnly)db.prepare("INSERT INTO ride_friend_offers(offer) VALUES(?)").run(row.id);
      }
      return true;
    })();
    if (!added) {
      res.status(409).json({ error: "You already have a ride offer here" });
      return;
    }
    res.status(201).json({ ok: true });
  });
  const ridePath = path + "/rides/:ride";
  const rideScope: RequestHandler = (req, res, next) => {
    const ride = Number(req.params.ride);
    const row = db
      .prepare(
        `SELECT o.driver_id FROM event_ride_offers o JOIN users u ON o.driver_id=u.id
      WHERE o.id=? AND o.event_id=? AND o.occurrence=? AND u.status='active'`,
      )
      .get(ride, res.locals.event.id, res.locals.date) as
      | { driver_id: number }
      | undefined;
    if (
      !row ||
      storage.getMemberBlockStatus(req.session.userId!, row.driver_id)
        .interactionBlocked
    ) {
      res.status(404).json({ error: "Ride unavailable" });
      return;
    }
    const offer = night.offer(ride),
      meta = night.plan(ride);
    if (!offer || !night.visible(offer, meta, req.session.userId!))
      return res.status(404).json({ error: "Ride unavailable" });
    if (
      meta &&
      (meta.departed!==null || (meta.leave_by!==null && meta.leave_by <= Date.now())) &&
      (req.method === "POST" || req.method === "PUT")
    )
      return res
        .status(409)
        .json({ error: "The ride has left or the leave-by time passed." });
    if(meta?.kind==="home")res.locals.open=homeOpen(res.locals.event);
    if(meta?.kind==="afterz")res.locals.open=expires(res.locals.event,"afterz")>Date.now();
    const rider=req.params.rider===undefined?0:Number(req.params.rider);
    if(!hasTicket(req.query.ticket,ride,rider))
      return res.status(409).json({error:"This ride or request changed. Open it again."});
    res.locals.driver = row.driver_id;
    res.locals.ride = ride;
    next();
  };
  // Read confirmed seats before removal, while the private audience and both
  // sides of the block still apply. Dispatch only after the write commits.
  function confirmedRiders(ride: NonNullable<ReturnType<typeof night.offer>>, rider?: number) {
    if (!inbox) return [];
    const plan = night.plan(ride.id);
    const rows = db.prepare(`SELECT r.rider_id AS id FROM event_ride_requests r
      JOIN users u ON u.id=r.rider_id AND u.status='active'
      JOIN users d ON d.id=@driver AND d.status='active'
      WHERE r.offer_id=@offer AND r.accepted=1 AND r.rider_id<>@driver
        AND (@rider IS NULL OR r.rider_id=@rider)
        AND NOT EXISTS (SELECT 1 FROM member_blocks WHERE
          (blocker_user_id=@driver AND blocked_user_id=u.id)
          OR (blocker_user_id=u.id AND blocked_user_id=@driver))`)
      .all({driver:ride.driver_id,offer:ride.id,rider:rider ?? null}) as {id:number}[];
    return rows.filter(row => night.visible(ride,plan,row.id));
  }
  app.delete(ridePath, requireAuth, scope, rideScope, (req, res) => {
    const recipients = db.transaction(() => {
      const ride = night.offer(res.locals.ride);
      if (!ride || ride.driver_id !== req.session.userId ||
          ride.event_id !== res.locals.event.id || ride.occurrence !== res.locals.date) return null;
      const riders = confirmedRiders(ride);
      if (!store.cancel(ride.id,ride.driver_id)) return null;
      night.erase(ride.id);
      return riders;
    }).immediate();
    if (!recipients) {
      res.status(403).json({ error: "Only the driver can remove this offer" });
      return;
    }
    for (const {id:to} of recipients) inbox?.({
      to, context:"RIDE_SEAT_STATUS", thread:seatThread(res.locals.event.id,res.locals.date,to),
      subject:"Ride cancelled", body:"Your driver cancelled the ride. Open Ridez to find another seat.",
    });
    res.json({ ok: true });
  });
  app.post(
    ridePath + "/requests",
    requireAuth,
    scope,
    rideScope,
    (req, res) => {
      if (
        !res.locals.open ||
        !store.request(res.locals.ride, req.session.userId!)
      ) {
        res.status(409).json({ error: "A seat request could not be added" });
        return;
      }
      const event = res.locals.event as Event, date = String(res.locals.date), driver = Number(res.locals.driver);
      inbox?.({
        to: driver, context: "RIDE_SEAT_REQUEST", thread: seatThread(event.id, date, driver), label: event.title,
        subject: "New seat request", body: `Someone asked for a seat on your ride to ${event.title}. Open your ride to accept or decline.`,
      });
      res.status(201).json({ ok: true });
    },
  );
  app.delete(
    ridePath + "/requests/me",
    requireAuth,
    scope,
    (req, res) => {
      // The rider can always withdraw their own request, even when a new
      // preference or block hides this offer. Do not confirm its existence.
      const id=Number(req.params.ride);
      const to = db.transaction(() => {
        const offer = night.offer(id);
        if (!offer || offer.event_id!==res.locals.event.id || offer.occurrence!==res.locals.date) return;
        const rider = req.session.userId!;
        if(!hasTicket(req.query.ticket,id,rider))return null;
        const confirmed = confirmedRiders(offer,rider).length > 0;
        store.withdraw(id,rider);
        return confirmed ? offer.driver_id : undefined;
      }).immediate();
      if(to===null)return res.status(409).json({error:"Your seat changed. Open it again."});
      if (to) inbox?.({
        to, context:"RIDE_SEAT_STATUS", thread:seatThread(res.locals.event.id,res.locals.date,to),
        subject:"Seat released", body:"A confirmed rider gave up their seat. Open Ridez to check your ride.",
      });
      res.json({ ok: true });
    },
  );
  const driverOnly: RequestHandler = (req, res, next) => {
    if (res.locals.driver !== req.session.userId) {
      res
        .status(403)
        .json({ error: "Only the driver can manage seat requests" });
      return;
    }
    next();
  };
  app.put(ridePath+"/audience",requireAuth,scope,rideScope,driverOnly,(req,res)=>{
    if(!sameOrigin(req))return res.status(403).json({error:"Open the ride in Zaylist."});
    if(typeof req.body?.friendsOnly!=="boolean" || !req.query.ticket)
      return res.status(400).json({error:"Review this ride and choose an audience."});
    if(!res.locals.open)return res.status(409).json({error:"This ride has closed."});
    if(req.body.friendsOnly)db.prepare("INSERT OR IGNORE INTO ride_friend_offers(offer) VALUES(?)").run(res.locals.ride);
    else db.prepare("DELETE FROM ride_friend_offers WHERE offer=?").run(res.locals.ride);
    res.json({ok:true,friendsOnly:req.body.friendsOnly});
  });
  app.delete(
    ridePath + "/requests/:rider",
    requireAuth,
    scope,
    rideScope,
    driverOnly,
    (req, res) => {
      if (!night.visible(night.offer(res.locals.ride)!, night.plan(res.locals.ride), Number(req.params.rider)))
        return res.status(409).json({error:"Pending request unavailable"});
      const result = db
        .prepare(
          "UPDATE event_ride_requests SET accepted=-1 WHERE offer_id=? AND rider_id=? AND accepted=0",
        )
        .run(res.locals.ride, Number(req.params.rider));
      if (!result.changes) {
        res.status(409).json({ error: "Pending request unavailable" });
        return;
      }
      {
        const event = res.locals.event as Event, date = String(res.locals.date), rider = Number(req.params.rider);
        inbox?.({
          to: rider, context: "RIDE_SEAT_STATUS", thread: seatThread(event.id, date, rider), label: event.title,
          subject: "Seat request declined", body: `The driver can't take this one for ${event.title}. Other rides may still have seats.`,
        });
      }
      res.json({ ok: true });
    },
  );
  app.put(
    ridePath + "/requests/:rider",
    requireAuth,
    scope,
    rideScope,
    driverOnly,
    (req, res) => {
      if (
        !res.locals.open ||
        !night.visible(
          night.offer(res.locals.ride)!,
          night.plan(res.locals.ride),
          Number(req.params.rider),
        ) ||
        !store.accept(
          res.locals.ride,
          Number(req.params.rider),
          req.session.userId!,
        )
      ) {
        res.status(409).json({ error: "This request could not be accepted" });
        return;
      }
      {
        const event = res.locals.event as Event, date = String(res.locals.date), rider = Number(req.params.rider);
        inbox?.({
          to: rider, context: "RIDE_SEAT_STATUS", thread: seatThread(event.id, date, rider), label: event.title,
          subject: "Seat confirmed", body: `Your seat on the ride to ${event.title} is confirmed. Open your ride for pickup details.`,
        });
      }
      res.json({ ok: true });
    },
  );
  app.get("/api/organizer/events/metrics", requireAuth, (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const now = new Date().toISOString();
    const viewer = req.session.userId!;
    const events = store
      .hostedCandidates(viewer)
      .filter((e) => visible(e) && storage.isUserEventHost(e.id, viewer));
    res.json({
      events: events.map((e) => ({
        id: e.id,
        title: e.title,
        activeGoing: store.going(e.id, now),
      })),
    });
  });
  return {
    store,
    night,
    pickups,
    occurrence,
    acceptsPlanning: (event: Event) =>
      (parsePacificDateTime(event.dateEnd || event.dateStart) ?? 0) >=
      Date.now(),
  };
}

/** Existing record assignment only. Call from the authenticated admin edit route. */
export function validateAdminGigEventLink(
  input: { eventId: unknown; occurrenceDate: unknown; ownerId: unknown; postType: unknown },
  planning: Pick<ReturnType<typeof registerEventPlanning>, "occurrence" | "acceptsPlanning">,
  storage: Pick<IStorage, "getUserById" | "isUserEventHost">,
): { eventId: number; occurrenceDate: string; ownerId: number } | { error: string } {
  const { eventId, occurrenceDate, ownerId, postType } = input;
  if (typeof eventId !== "number" || !Number.isSafeInteger(eventId) || eventId <= 0 ||
      typeof occurrenceDate !== "string") {
    return { error: "Enter both the event ID and its Pacific occurrence date." };
  }
  const event = planning.occurrence(eventId, occurrenceDate);
  if (!event || !planning.acceptsPlanning(event)) {
    return { error: "Choose an available public event occurrence." };
  }
  if (postType !== "POSTING_GIG") {
    return { error: "Only an offered gig can be linked to an event." };
  }
  if (typeof ownerId !== "number" || !Number.isSafeInteger(ownerId) || ownerId <= 0 ||
      storage.getUserById(ownerId)?.status !== "active" || !storage.isUserEventHost(eventId, ownerId)) {
    return { error: "The gig owner must be an active host of the selected event." };
  }
  return { eventId, occurrenceDate, ownerId };
}
