import type Database from "better-sqlite3";
import { MAX_EVENT_HOSTS } from "@shared/cohostInvite";
import type { Event } from "@shared/schema";
import type { IStorage } from "./storage";

const capacityError = `An event can have ${MAX_EVENT_HOSTS} hosts, pending invites included`;
const pendingError = "This member has a pending cohost invite";

function occupiedSeats(eventId: string) {
  return `(SELECT COUNT(*) FROM event_hosts WHERE event_id = ${eventId})
    + (SELECT COUNT(*) FROM event_cohost_invites WHERE event_id = ${eventId} AND status = 'pending')`;
}

export function eventHostSeatsTaken(db: Database.Database, eventId: number): number {
  return db.prepare(`SELECT ${occupiedSeats("@eventId")}`).pluck().get({ eventId }) as number;
}

/** Preserve a legacy organizer's seat before an authorized host adds to the roster. */
export function ensurePrimaryHostForRoster(db: Database.Database,
  storage: Pick<IStorage, "resolveUserByIdentifier" | "setPrimaryEventHost">, event: Event, hostId: number) {
  const roster = db.prepare("SELECT role FROM event_hosts WHERE event_id=?").pluck().all(event.id);
  if (roster.includes("PRIMARY")) return;
  const claimedHost = event.claimedBy ? storage.resolveUserByIdentifier(event.claimedBy) : undefined;
  if (claimedHost) {
    storage.setPrimaryEventHost(event.id, claimedHost.id, null);
  } else if (!roster.length) {
    // The caller already verified host authority. An empty roster can still
    // have a legacy submitter acting as organizer.
    storage.setPrimaryEventHost(event.id, hostId, null);
  }
}

export function eventHostAssignmentConflict(error: unknown): string | undefined {
  if (error instanceof Error && (error.message === capacityError || error.message === pendingError)) {
    return error.message;
  }
}

export function ensureEventCohostInvitesSchema(db: Database.Database) {
  // Post-write counts cover every assignment path, including imports and
  // upserts. Acceptance releases its reservation before inserting the host
  // within the same transaction.
  const enforceLimit = `SELECT RAISE(ABORT, '${capacityError}') WHERE ${occupiedSeats("NEW.event_id")} > ${MAX_EVENT_HOSTS};`;
  const rejectPendingInvite = `SELECT RAISE(ABORT, '${pendingError}') WHERE EXISTS (
    SELECT 1 FROM event_cohost_invites WHERE event_id = NEW.event_id AND user_id = NEW.user_id AND status = 'pending'
  );`;
  const rejectExistingHost = `SELECT RAISE(ABORT, 'This member already hosts this event') WHERE EXISTS (
    SELECT 1 FROM event_hosts WHERE event_id = NEW.event_id AND user_id = NEW.user_id
  );`;

  db.exec(`
    CREATE TABLE IF NOT EXISTS event_cohost_invites (
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      invited_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      responded_at TEXT,
      PRIMARY KEY (event_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS event_cohost_invites_pending_idx ON event_cohost_invites(event_id) WHERE status = 'pending';
    CREATE INDEX IF NOT EXISTS event_cohost_invites_user_idx ON event_cohost_invites(user_id);
    CREATE INDEX IF NOT EXISTS event_cohost_invites_inviter_idx ON event_cohost_invites(invited_by);

    CREATE TRIGGER IF NOT EXISTS event_host_seat_insert
    AFTER INSERT ON event_hosts BEGIN
      ${rejectPendingInvite}
      ${enforceLimit}
    END;
    CREATE TRIGGER IF NOT EXISTS event_host_seat_update
    AFTER UPDATE OF event_id, user_id ON event_hosts
    WHEN OLD.event_id <> NEW.event_id OR OLD.user_id <> NEW.user_id BEGIN
      ${rejectPendingInvite}
      ${enforceLimit}
    END;
    CREATE TRIGGER IF NOT EXISTS event_cohost_invite_seat_insert
    AFTER INSERT ON event_cohost_invites WHEN NEW.status = 'pending' BEGIN
      ${rejectExistingHost}
      ${enforceLimit}
    END;
    CREATE TRIGGER IF NOT EXISTS event_cohost_invite_seat_update
    AFTER UPDATE OF status, event_id, user_id ON event_cohost_invites
    WHEN NEW.status = 'pending' AND (OLD.status <> 'pending' OR OLD.event_id <> NEW.event_id OR OLD.user_id <> NEW.user_id) BEGIN
      ${rejectExistingHost}
      ${enforceLimit}
    END;
  `);
}
