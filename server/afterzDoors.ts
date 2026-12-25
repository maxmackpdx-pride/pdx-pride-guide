import { findLocationArea } from "@shared/locationDisclosure";
import type Database from "better-sqlite3";
import type { AfterzDoor } from "@shared/afterzPlans";
import { afterzClosesAt } from "@shared/afterzWindow";
import { moderateFields } from "@shared/contentModeration";
import { placeTypes, validArrivalWindow } from "@shared/partyDoor";

type Db = Database.Database;
type Door = {
  gathering_id: string;
  starts_at: number;
  event_starts_at: number | null;
  cutoff_at: number | null;
  cohost_id: number | null;
  invited_id: number | null;
  rules: string;
  instructions: string;
};

export function prepareDoors(db: Db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS afterz_doors(
      gathering_id TEXT PRIMARY KEY REFERENCES afterz_gatherings(id) ON DELETE CASCADE,
      starts_at INTEGER NOT NULL, event_starts_at INTEGER, cutoff_at INTEGER,
      cohost_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      invited_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      rules TEXT NOT NULL, instructions TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS afterz_doors_start ON afterz_doors(starts_at);
    CREATE TABLE IF NOT EXISTS afterz_rules_agreed(
      gathering_id TEXT NOT NULL, user_id INTEGER NOT NULL, agreed_at INTEGER NOT NULL,
      PRIMARY KEY(gathering_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS afterz_confirmations(
      gathering_id TEXT NOT NULL, user_id INTEGER NOT NULL, confirmed_at INTEGER NOT NULL,
      PRIMARY KEY(gathering_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS afterz_admitted(
      gathering_id TEXT NOT NULL, user_id INTEGER NOT NULL, admitted_at INTEGER NOT NULL,
      PRIMARY KEY(gathering_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS afterz_location_members(
      gathering_id TEXT NOT NULL, user_id INTEGER NOT NULL, member_key TEXT NOT NULL UNIQUE,
      PRIMARY KEY(gathering_id,user_id)
    );
    CREATE TRIGGER IF NOT EXISTS afterz_rotate_access AFTER UPDATE OF status ON afterz_guests
    WHEN NEW.status='accepted' AND OLD.status<>'accepted' BEGIN
      INSERT OR REPLACE INTO afterz_location_members VALUES(NEW.gathering_id,NEW.user_id,lower(hex(randomblob(16))));
    END;
    -- A guest share cannot be revived by stepping down and accepting again.
    CREATE TRIGGER IF NOT EXISTS afterz_rotate_greeter AFTER UPDATE OF cohost_id ON afterz_doors
    WHEN NEW.cohost_id IS NOT OLD.cohost_id BEGIN
      UPDATE afterz_location_members SET member_key=lower(hex(randomblob(16)))
        WHERE gathering_id=NEW.gathering_id AND user_id IN (OLD.cohost_id,NEW.cohost_id);
    END;
    CREATE TRIGGER IF NOT EXISTS afterz_clear_door AFTER DELETE ON afterz_gatherings BEGIN
      DELETE FROM afterz_doors WHERE gathering_id=OLD.id;
      DELETE FROM afterz_rules_agreed WHERE gathering_id=OLD.id;
      DELETE FROM afterz_confirmations WHERE gathering_id=OLD.id;
      DELETE FROM afterz_admitted WHERE gathering_id=OLD.id;
      DELETE FROM afterz_location_members WHERE gathering_id=OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS afterz_reset_greeter_on_block AFTER INSERT ON member_blocks BEGIN
      UPDATE afterz_doors SET cohost_id=NULL, invited_id=NULL WHERE gathering_id IN (
        SELECT g.id FROM afterz_gatherings g WHERE
        (g.host_id=NEW.blocked_user_id AND COALESCE(cohost_id,invited_id)=NEW.blocker_user_id)
        OR (g.host_id=NEW.blocker_user_id AND COALESCE(cohost_id,invited_id)=NEW.blocked_user_id)
      );
    END;
  `);
  for (const [event, suffix, condition] of [
    ["DELETE","leave",""],
    ["UPDATE OF status","decline","WHEN NEW.status IN ('passed','revoked','declined')"],
  ]) db.exec(`
    CREATE TRIGGER IF NOT EXISTS afterz_clear_on_${suffix} AFTER ${event} ON afterz_guests
    ${condition} BEGIN
      UPDATE afterz_doors SET cohost_id=NULL,invited_id=NULL
        WHERE gathering_id=OLD.gathering_id AND COALESCE(cohost_id,invited_id)=OLD.user_id;
      DELETE FROM afterz_rules_agreed WHERE gathering_id=OLD.gathering_id AND user_id=OLD.user_id;
      DELETE FROM afterz_confirmations WHERE gathering_id=OLD.gathering_id AND user_id=OLD.user_id;
      DELETE FROM afterz_admitted WHERE gathering_id=OLD.gathering_id AND user_id=OLD.user_id;
      DELETE FROM afterz_location_members WHERE gathering_id=OLD.gathering_id AND user_id=OLD.user_id;
    END;
  `);
}

export function doorFor(db: Db, id: string) {
  return db.prepare("SELECT * FROM afterz_doors WHERE gathering_id=?").get(id) as Door | undefined;
}

export function parseDoor(input: Record<string,unknown>, now: number,
  linked?: { start: number; end: number }) {
  const placeType = placeTypes.find(type => type === (input.placeType ?? "apartment"));
  if (!placeType) return { error: "Choose an apartment, house or hotel." } as const;
  const { neighborhood = "", whoFor = "", houseRules = "", instructions = "" } = input;
  if (typeof neighborhood !== "string" || neighborhood.length > 80 ||
      typeof whoFor !== "string" || whoFor.length > 140 ||
      typeof houseRules !== "string" || houseRules.length > 800 ||
      typeof instructions !== "string" || instructions.length > 500 ||
      moderateFields({ neighborhood, whoFor, houseRules, instructions }).verdict === "BLOCK")
    return { error: "Check the neighborhood, audience, rules and door instructions." } as const;
  // Preserve the historical expiry for old clients that do not specify a party type.
  const legacyLink = linked && input.placeType === undefined;
  const startsAt = input.startsAt === undefined ? Math.max(now, linked?.end ?? now) : input.startsAt;
  if (typeof startsAt !== "number" || !Number.isSafeInteger(startsAt) || startsAt < (linked?.start ?? now - 60_000)
      || startsAt >= Date.UTC(9999, 0, 1)) return { error: "Choose a valid start time." } as const;
  // A private link made in advance closes the morning of the scheduled night.
  const latest = legacyLink ? linked.end + 1_800_000 : afterzClosesAt(linked?.end ?? startsAt);
  const endsAt = input.endsAt === undefined ? latest : input.endsAt;
  const { arriveFrom = startsAt, entryCutoff = null, arriveBy = entryCutoff ?? endsAt } = input;
  if (typeof endsAt !== "number" ||
      typeof arriveFrom !== "number" || typeof arriveBy !== "number" ||
      (entryCutoff !== null && typeof entryCutoff !== "number") ||
      endsAt > latest || endsAt <= now ||
      arriveBy <= now || !validArrivalWindow({ startsAt, endsAt, arriveFrom, arriveBy, entryCutoff }))
    return { error: "Check your Pacific times. Keep arrivals between the start and cutoff, and finish by 6 AM." } as const;
  const area = findLocationArea(neighborhood);
  if (neighborhood.trim() && !area) return { error: "Choose a listed area or leave the location withheld." } as const;
  const door: AfterzDoor = {
    placeType, startsAt, endsAt, arriveFrom, arriveBy, entryCutoff,
    neighborhood: area?.label ?? "", whoFor: whoFor.trim(),
  };
  return { door, rules: houseRules.trim(), instructions: instructions.trim() } as const;
}

export function agreed(db: Db, id: string, user: number) {
  return !!db.prepare("SELECT 1 FROM afterz_rules_agreed WHERE gathering_id=? AND user_id=?").get(id,user);
}

/** A shared plan gets one timestamp. Never give it a room ID, title, URL or position. */
export function afterzPrivateStopTime(db: Db, userId: number, gatheringId: string, now = Date.now()): number | null {
  const row = db.prepare(`
    SELECT d.starts_at AS time
    FROM afterz_gatherings g JOIN afterz_doors d ON d.gathering_id=g.id
    JOIN users h ON h.id=g.host_id AND h.status='active'
    JOIN users u ON u.id=@userId AND u.status='active'
    WHERE g.id=@gatheringId AND g.closes_at>@now
      AND (g.host_id=@userId OR (
        EXISTS(SELECT 1 FROM afterz_guests WHERE gathering_id=g.id AND user_id=@userId AND status='accepted')
        AND (d.rules='' OR EXISTS(SELECT 1 FROM afterz_rules_agreed WHERE gathering_id=g.id AND user_id=@userId))
        AND NOT EXISTS(SELECT 1 FROM member_blocks WHERE
          (blocker_user_id=g.host_id AND blocked_user_id=@userId)
          OR (blocked_user_id=g.host_id AND blocker_user_id=@userId))
      ))
  `).get({userId,gatheringId,now}) as { time: number } | undefined;
  return row?.time ?? null;
}

export function addressReleaseAt(startsAt: number | undefined): number | null {
  return typeof startsAt === "number" && Number.isSafeInteger(startsAt)
    ? startsAt - 24 * 60 * 60 * 1000 : null;
}

function activeDoorMember(db: Db, id: string, user: number, now: number) {
  const row = db.prepare(`
    SELECT g.host_id AS hostId,g.closes_at AS closesAt,d.starts_at AS startsAt,
      d.event_starts_at AS eventStartsAt,d.cutoff_at AS entryCutoff,
      CASE WHEN g.host_id=@user THEN 'host' WHEN d.cohost_id=@user THEN 'cohost' ELSE 'guest' END AS role,
      f.confirmed_at AS confirmedAt, CASE WHEN g.host_id=@user THEN 'host' ELSE m.member_key END AS memberKey,
      CASE WHEN g.host_id<>@user AND (c.alias IS NOT NULL OR json_extract(p.plan,'$.guestProfile')='zaydark')
        THEN c.alias ELSE COALESCE(NULLIF(u.display_name,''),u.username) END AS sharedName
    FROM afterz_doors d JOIN afterz_gatherings g ON g.id=d.gathering_id
    JOIN users h ON h.id=g.host_id AND h.status='active'
    JOIN users u ON u.id=@user AND u.status='active'
    JOIN afterz_plans p ON p.gathering_id=g.id
    LEFT JOIN afterz_guest_cards c ON c.gathering_id=g.id AND c.user_id=@user
    LEFT JOIN afterz_location_members m ON m.gathering_id=g.id AND m.user_id=@user
    LEFT JOIN afterz_confirmations f ON f.gathering_id=g.id AND f.user_id=@user
    WHERE g.id=@id AND g.closes_at>@now AND (d.cutoff_at IS NULL OR d.cutoff_at>@now)
      AND (g.host_id=@user OR (
        EXISTS(SELECT 1 FROM afterz_guests WHERE gathering_id=g.id AND user_id=@user AND status='accepted')
        AND (d.rules='' OR EXISTS(SELECT 1 FROM afterz_rules_agreed WHERE gathering_id=g.id AND user_id=@user))
        AND (d.cohost_id=@user OR NOT EXISTS(SELECT 1 FROM afterz_admitted WHERE gathering_id=g.id AND user_id=@user))
      ))
      AND NOT EXISTS(SELECT 1 FROM member_blocks WHERE
        (blocker_user_id=g.host_id AND blocked_user_id=@user)
        OR (blocked_user_id=g.host_id AND blocker_user_id=@user))
  `).get({id,user,now}) as {
    hostId:number; role:"host"|"guest"|"cohost"; startsAt:number; closesAt:number;
    eventStartsAt:number|null; entryCutoff:number|null; confirmedAt:number|null; sharedName:string; memberKey:string;
  } | undefined;
  if (!row?.sharedName || !row.memberKey) return;
  return row;
}

// The two check-in prompts are available before confirmation. Do not return
// access credentials or any location data to the reminder job.
export function afterzReminderHost(db: Db, id: string, user: number, now: number) {
  const row = activeDoorMember(db,id,user,now);
  return row?.role === "guest" ? row.hostId : undefined;
}

export function afterzLocationAccess(db: Db, id: string, user: number, now: number) {
  const row = activeDoorMember(db,id,user,now);
  if (!row || (row.role !== "host" && row.confirmedAt == null)) return;
  const release = addressReleaseAt(row.startsAt);
  if (row.role !== "host" && (release === null || now < release)) return;
  return row;
}

// Reports are copied at submission, not when the private room expires. Only the
// owner desk receives the selected message, never the rest of the conversation.
export function afterzPartyEvidence(db: Db, id: string, message: number, user: number, now=Date.now()) {
  const record = db.prepare(`SELECT m.id, m.body,m.created_at AS createdAt,m.sender_id AS senderId
    FROM afterz_chat m JOIN afterz_gatherings g ON g.id=m.gathering_id
    JOIN users h ON h.id=g.host_id AND h.status='active'
    JOIN users u ON u.id=@user AND u.status='active'
    WHERE g.id=@id AND m.id=@message AND g.closes_at>@now
      AND (g.host_id=@user OR EXISTS(
        SELECT 1 FROM afterz_guests WHERE gathering_id=g.id AND user_id=@user AND status='accepted'))
      AND NOT EXISTS(SELECT 1 FROM member_blocks WHERE
        (blocker_user_id IN (g.host_id,m.sender_id) AND blocked_user_id=@user)
        OR (blocked_user_id IN (g.host_id,m.sender_id) AND blocker_user_id=@user))
  `).get({ id,message,user,now });
  return record && JSON.stringify(record);
}
