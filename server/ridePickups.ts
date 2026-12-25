import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { decisionThreadId } from "@shared/decisionInbox";
import { parsePacificDateTime } from "@shared/missedConnections";
import { pickupReminderLead, pickupsPath, type RidePickup } from "@shared/ridePickups";
import { stageNotice, type DecisionNotice, type NoticeInput } from "./decisionInbox";
import { sameOrigin } from "./mapSocialRoutes";
import { findLocationArea } from "@shared/locationDisclosure";
import { isEventLocationWithheld } from "./venueCoordinates";
import { rideTicket } from "./rideAudience";

type Seat = {
  id: string;
  offerId: number;
  eventId: number;
  day: string;
  driver: number;
  rider: number;
  driverName: string;
  riderName: string;
  version: number;
  pickupAt: number;
  kind: "carpool" | "home";
  area: string;
  meeting?: string;
  pointConfirmed: number;
  proposedAt: number | null;
  decision: RidePickup["decision"];
};
const edit = z
  .object({
    version: z.number().int().nonnegative(),
    action: z.enum(["propose", "keep", "accept", "confirm-point"]),
    proposedAt: z.number().int().safe().optional(),
  })
  .strict();

export function registerRidePickups(
  app: Express,
  db: Database.Database,
  auth: RequestHandler,
  occurrence: (id: number, day: string) => {
    title: string; dateEnd: string; dateStart: string; venueName?: string | null;
    isHouseParty?: boolean; isPrivate?: boolean; address?: string | null; neighborhood?: string | null;
  } | undefined,
  inbox?: DecisionNotice,
  now = Date.now,
) {
  // Each acceptance starts a new lifetime, even if SQLite recycles the offer id.
  // The scheduled departure remains the default for other seats. A change is an
  // agreement between the two people only and never moves safety check-ins.
  const seed = `INSERT OR IGNORE INTO ride_pickups(id,offer,rider,pickup_at)
    SELECT lower(hex(randomblob(16))), r.offer_id,r.rider_id,p.leave_by
    FROM event_ride_requests r JOIN night_ride_plans p ON p.offer_id=r.offer_id
    WHERE r.accepted=1 AND p.leave_by IS NOT NULL AND p.kind!='afterz' AND p.departed IS NULL`;
  db.exec(`
    CREATE TABLE IF NOT EXISTS ride_pickups (
      id TEXT PRIMARY KEY, offer INTEGER NOT NULL, rider INTEGER NOT NULL,
      pickup_at INTEGER NOT NULL, proposed_at INTEGER, version INTEGER NOT NULL DEFAULT 0,
      decision TEXT CHECK(decision IN ('kept','accepted')), reminded INTEGER NOT NULL DEFAULT 0,
      UNIQUE(offer,rider), FOREIGN KEY(offer,rider) REFERENCES event_ride_requests(offer_id,rider_id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS pickup_reminder_due ON ride_pickups(reminded,pickup_at);
    CREATE TRIGGER IF NOT EXISTS pickup_accept AFTER UPDATE OF accepted ON event_ride_requests
      WHEN old.accepted!=new.accepted BEGIN
      DELETE FROM ride_pickups WHERE offer=new.offer_id AND rider=new.rider_id;
      ${seed} AND r.offer_id=new.offer_id AND r.rider_id=new.rider_id;
    END;
    CREATE TRIGGER IF NOT EXISTS pickup_insert AFTER INSERT ON event_ride_requests WHEN new.accepted=1 BEGIN
      ${seed} AND r.offer_id=new.offer_id AND r.rider_id=new.rider_id;
    END;
    CREATE TRIGGER IF NOT EXISTS pickup_delete AFTER DELETE ON event_ride_requests BEGIN
      DELETE FROM ride_pickups WHERE offer=old.offer_id AND rider=old.rider_id;
    END;
    ${seed} AND p.leave_by>unixepoch()*1000;
  `);
  const columns=db.prepare("PRAGMA table_info(ride_pickups)").all() as {name:string}[];
  if(!columns.some(c=>c.name==="point_confirmed"))
    db.exec("ALTER TABLE ride_pickups ADD COLUMN point_confirmed INTEGER NOT NULL DEFAULT 0");
  db.exec(`CREATE TRIGGER IF NOT EXISTS pickup_point_changed AFTER UPDATE OF meeting ON night_ride_plans
    WHEN NEW.meeting IS NOT OLD.meeting BEGIN
      UPDATE ride_pickups SET point_confirmed=0,version=version+1 WHERE offer=NEW.offer_id;
    END;`);
  const base = `SELECT p.*,x.id,x.version,x.offer AS offerId,o.event_id AS eventId,o.occurrence AS day,
    o.area,x.point_confirmed AS pointConfirmed,
    o.driver_id AS driver,x.rider,d.username AS driverName,r.username AS riderName,
    x.pickup_at AS pickupAt,x.proposed_at AS proposedAt,x.decision
    FROM ride_pickups x JOIN event_ride_requests s ON s.offer_id=x.offer AND s.rider_id=x.rider AND s.accepted=1
    JOIN event_ride_offers o ON o.id=x.offer JOIN night_ride_plans p ON p.offer_id=x.offer
    JOIN users d ON d.id=o.driver_id AND d.status='active' JOIN users r ON r.id=x.rider AND r.status='active'
    WHERE p.kind!='afterz' AND p.departed IS NULL AND NOT EXISTS (SELECT 1 FROM member_blocks b
      WHERE (b.blocker_user_id=x.rider AND b.blocked_user_id=o.driver_id)
      OR (b.blocker_user_id=o.driver_id AND b.blocked_user_id=x.rider))`;
  const available = (seat: Seat, time: number) => {
    const event = occurrence(seat.eventId, seat.day);
    const limit = parsePacificDateTime(event?.dateEnd || event?.dateStart);
    const start = parsePacificDateTime(event?.dateStart);
    return event && limit && start && !isEventLocationWithheld(event) &&
      limit + 30 * 60_000 >= Math.max(time,seat.pickupAt)
      ? {
          title: event.title,
          venue:event.venueName || null,
          destination:findLocationArea(event.neighborhood)?.label ?? event.venueName ?? null,
          eventStartsAt: parsePacificDateTime(event.dateStart),
          limit: limit + 30 * 60_000,
        }
      : null;
  };
  if (inbox?.outbox) {
    inbox.outbox.checks.pickup = ({ ref, actor, revision }, to) => {
      const seat = db.prepare(base + " AND x.id=?").get(ref) as Seat | undefined;
      const time = now();
      if (!seat || seat.version !== revision || seat.pickupAt <= time || !available(seat, time)) return;
      const valid = seat.proposedAt
        ? seat.driver === actor && seat.rider === to
        : seat.rider === actor && seat.driver === to;
      return valid ? "Pickup change" : undefined;
    };
  }
  const notice = (s: Seat, to: number, subject: string, body: string): NoticeInput => ({
    to,
    subject,
    body,
    context: "RIDE_SEAT_STATUS",
    thread: decisionThreadId("ride", s.eventId + ":" + s.day, to),
  });
  app.get(pickupsPath, auth, (req, res) => {
    const user = req.session.userId!,
      time = now();
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    const rows = db
      .prepare(base + " AND (x.rider=? OR o.driver_id=?) AND x.pickup_at>? ORDER BY x.pickup_at")
      .all(user, user, time) as Seat[];
    const payload: RidePickup[] = [];
    for (const s of rows) {
      const event = available(s, time);
      if (!event) continue;
      const driver = s.driver === user;
      const area=findLocationArea(s.area)?.label ?? null;
      payload.push({
        ticket:rideTicket(db,s.offerId,s.rider),
        kind:s.kind,
        meeting:s.meeting || null,
        pointConfirmed:!!s.pointConfirmed,
        area,
        venue:event.venue,
        destination:s.kind==="home"?area:event.destination,
        id: s.id,
        offerId: s.offerId,
        eventId: s.eventId,
        day: s.day,
        version: s.version,
        title: event.title,
        eventStartsAt: event.eventStartsAt,
        driver,
        peer: driver ? s.riderName : s.driverName,
        pickupAt: s.pickupAt,
        reminderAt: s.pickupAt - pickupReminderLead,
        proposedAt: s.proposedAt,
        decision: s.decision,
      });
    }
    res.json(payload);
  });
  app.post(pickupsPath + "/:id", auth, (req, res) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    if (!sameOrigin(req) || !req.is("application/json"))
      return res.status(403).json({ error: "Open the pickup in Zaylist." });
    const user = req.session.userId!,
      time = now(),
      input = edit.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "Check the pickup change." });
    const { action, version, proposedAt } = input.data;
    const seat = db
      .prepare(base + " AND x.id=? AND (x.rider=? OR o.driver_id=?)")
      .get(String(req.params.id), user, user) as Seat | undefined;
    const event = seat && available(seat, time);
    if (!seat || !event || seat.pickupAt <= time)
      return res.status(404).json({ error: "This pickup is no longer available." });
    if (user !== (action === "propose" ? seat.driver : seat.rider))
      return res.status(403).json({ error: "This action belongs to the other person." });
    const stale = () =>
      res.status(409).json({ error: "This pickup changed. Check the current time before answering." });
    if (seat.version !== version) return stale();
    if(action!=="propose" && proposedAt!==undefined)
      return res.status(400).json({error:"Check the current pickup before answering."});
    if(action==="confirm-point"){
      // Confirm this existing home pickup. The visual review never grants a seat,
      // edits the location, checks anyone in, or starts a tracking session.
      if(seat.kind!=="home" || !seat.meeting?.trim())return res.status(404).json({error:"No return pickup to confirm."});
      if(seat.proposedAt!==null)return stale();
      const saved=db.prepare("UPDATE ride_pickups SET point_confirmed=1 WHERE id=? AND version=? AND proposed_at IS NULL")
        .run(seat.id,version);
      if(!saved.changes)return stale();
      return res.json({ok:true});
    }
    const save = (update: () => number, message: NoticeInput) => {
      const send = db
        .transaction(() => {
          if (!update()) return;
          return stageNotice(
            inbox,
            { kind: "pickup", actor: user, ref: seat.id, revision: version + 1 },
            message,
          );
        })
        .immediate();
      if (!send) return stale();
      const deliveryPending = !send();
      res.json({ ok: true, ...(deliveryPending ? { deliveryPending } : {}) });
    };
    if (action === "propose") {
      if (seat.proposedAt) return stale();
      if (!proposedAt || proposedAt === seat.pickupAt || proposedAt <= time || proposedAt > event.limit)
        return res.status(400).json({ error: "Choose a different future time within this ride." });
      return save(
        () =>
          db
            .prepare(
              `UPDATE ride_pickups SET proposed_at=?,decision=NULL,version=version+1
        WHERE id=? AND version=? AND proposed_at IS NULL`,
            )
            .run(proposedAt, seat.id, version).changes,
        notice(
          seat,
          seat.rider,
          "Review a pickup change",
          "Your current pickup stays in place until you accept.",
        ),
      );
    } else {
      if (
        !seat.proposedAt ||
        (action === "accept" && (seat.proposedAt <= time || seat.proposedAt > event.limit))
      )
        return stale();
      const accept = action === "accept";
      // The reminder is always derived from pickup_at, so there is no old timer to cancel.
      return save(
        () =>
          db
            .prepare(
              `UPDATE ride_pickups SET pickup_at=?,proposed_at=NULL,decision=?,version=version+1,
        point_confirmed=CASE WHEN ? THEN 0 ELSE point_confirmed END,
        reminded=CASE WHEN ? THEN 0 ELSE reminded END WHERE id=? AND version=? AND proposed_at IS NOT NULL`,
            )
            .run(
              accept ? seat.proposedAt : seat.pickupAt,
              accept ? "accepted" : "kept",
              Number(accept),
              Number(accept),
              seat.id,
              version,
            ).changes,
        notice(
          seat,
          seat.driver,
          accept ? "Pickup change accepted" : "Original pickup kept",
          "Open the ride for your confirmed time.",
        ),
      );
    }
  });

  return {
    remind() {
      if (!inbox) return;
      const time = now();
      const due = db
        .prepare(base + " AND x.reminded=0 AND x.pickup_at>? AND x.pickup_at<=?")
        .all(time, time + pickupReminderLead) as Seat[];
      for (const seat of due) {
        if (!available(seat, time)) continue;
        const sent = db
          .prepare("UPDATE ride_pickups SET reminded=1 WHERE id=? AND version=? AND reminded=0")
          .run(seat.id, seat.version);
        if (sent.changes)
          inbox(
            notice(seat, seat.rider, "Pickup coming up", "Open your ride for the current pickup details."),
          );
      }
    },
  };
}
