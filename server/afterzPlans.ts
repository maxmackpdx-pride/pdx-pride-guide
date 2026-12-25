import { findLocationArea } from "@shared/locationDisclosure";
import type Database from "better-sqlite3";
import { moderateFields } from "@shared/contentModeration";
import {
  AFTERZ_THEMES, maxBringItems, maxBringLength,
  type AfterzPlan, type PrivateGuestCard,
} from "@shared/afterzPlans";

export function readPlan(input: Record<string, unknown>): AfterzPlan | null {
  const { theme, guestProfile, bring = [] } = input;
  if (theme !== undefined && !AFTERZ_THEMES.some(t => t === theme)) return null;
  if (!Array.isArray(bring) || bring.length > maxBringItems ||
    bring.some(item => typeof item !== "string" || !item.trim() ||
      item.length > maxBringLength || /[\r\n]/.test(item))) return null;
  const items = bring.map(item => (item as string).trim());
  if (new Set(items.map(item => item.toLowerCase())).size !== items.length ||
      moderateFields({ bring: items.join(", ") }).verdict === "BLOCK") return null;
  const sexPositive = input.sexPositive === true || theme === "sex party";
  if (theme === "sex party" && guestProfile === undefined) return null;
  if (guestProfile !== undefined && (!sexPositive ||
      (guestProfile !== "zaydark" && guestProfile !== "zaylist"))) return null;
  return {
    theme: AFTERZ_THEMES.find(t => t === theme),
    bring: items,
    guestProfile,
    sexPositive,
    nudityOk: input.nudityOk === true,
  };
}

export function readGuestCard(card: Partial<PrivateGuestCard> | undefined): PrivateGuestCard | null {
  const { alias, interests = "", bio = "" } = card ?? {};
  if (typeof alias !== "string" || !alias.trim() || alias.length > 40 || /[\r\n]/.test(alias) ||
      typeof interests !== "string" || interests.length > 120 ||
      typeof bio !== "string" || bio.length > 320 ||
      moderateFields({ alias, interests, bio }).verdict !== "ALLOW") return null;
  return { alias: alias.trim(), interests: interests.trim(), bio: bio.trim() };
}

export function readPublishedAfterzPlan(value: string): AfterzPlan {
  const plan = JSON.parse(value) as AfterzPlan;
  if (!plan.door) return plan;
  return {
    ...plan,
    door: { ...plan.door, neighborhood: findLocationArea(plan.door.neighborhood)?.label ?? "" },
  };
}

// A private invite is never an event. Keep it out of discovery, maps and
// event reminders. Linked nights keep afterz_nights as their sole cap.
export function prepareAfterzPlans(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS afterz_plans (
      gathering_id TEXT PRIMARY KEY REFERENCES afterz_gatherings(id) ON DELETE CASCADE,
      private_capacity INTEGER CHECK(private_capacity BETWEEN 1 AND 500),
      plan TEXT NOT NULL
    );
    -- Ridez displays public handles and photos. A private guest card does
    -- not grant permission to connect a public ride with this room.
    CREATE VIEW IF NOT EXISTS afterz_ride_gatherings AS
      SELECT g.id, g.host_id, g.closes_at FROM afterz_gatherings g
      LEFT JOIN afterz_plans p ON p.gathering_id=g.id
      WHERE json_extract(p.plan,'$.guestProfile') IS NOT 'zaydark';
    CREATE TABLE IF NOT EXISTS afterz_guest_cards (
      gathering_id TEXT NOT NULL REFERENCES afterz_gatherings(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      guest_key TEXT NOT NULL UNIQUE, alias TEXT NOT NULL, interests TEXT NOT NULL, bio TEXT NOT NULL,
      after_message INTEGER NOT NULL, PRIMARY KEY(gathering_id,user_id)
    );
    -- An alias in a mixed room must never revert to an account name when a
    -- guest leaves, is revoked, or later rejoins with a different identity.
    CREATE TABLE IF NOT EXISTS afterz_chat_aliases (
      message_id INTEGER PRIMARY KEY REFERENCES afterz_chat(id) ON DELETE CASCADE,
      guest_key TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS afterz_record_chat_alias AFTER INSERT ON afterz_chat BEGIN
      INSERT INTO afterz_chat_aliases(message_id,guest_key)
        SELECT NEW.id,guest_key FROM afterz_guest_cards
        WHERE user_id=NEW.sender_id AND gathering_id=NEW.gathering_id;
    END;
    CREATE TRIGGER IF NOT EXISTS afterz_clear_chat_alias AFTER DELETE ON afterz_chat BEGIN
      DELETE FROM afterz_chat_aliases WHERE message_id=OLD.id;
    END;
    -- Earlier guests agreed to show a name only. Require a new explicit
    -- grant before giving the host a link to their profile.
    CREATE TABLE IF NOT EXISTS afterz_shared_profiles (
      gathering_id TEXT NOT NULL, user_id INTEGER NOT NULL,
      PRIMARY KEY(gathering_id,user_id),
      FOREIGN KEY(gathering_id,user_id) REFERENCES afterz_guests(gathering_id,user_id) ON DELETE CASCADE
    );
    CREATE TRIGGER IF NOT EXISTS afterz_clear_profile AFTER DELETE ON afterz_guests BEGIN
      DELETE FROM afterz_shared_profiles WHERE gathering_id=OLD.gathering_id AND user_id=OLD.user_id;
    END;
    CREATE TRIGGER IF NOT EXISTS afterz_revoke_profile AFTER UPDATE OF status ON afterz_guests
      WHEN NEW.status IN ('declined','passed','revoked') BEGIN
      DELETE FROM afterz_shared_profiles WHERE gathering_id=NEW.gathering_id AND user_id=NEW.user_id;
    END;
    CREATE TRIGGER IF NOT EXISTS afterz_forget_card AFTER DELETE ON afterz_guests BEGIN
      DELETE FROM afterz_guest_cards WHERE gathering_id=OLD.gathering_id AND user_id=OLD.user_id;
      DELETE FROM afterz_seconds WHERE gathering_id=OLD.gathering_id AND user_id=OLD.user_id;
    END;
    CREATE TRIGGER IF NOT EXISTS afterz_revoke_card AFTER UPDATE OF status ON afterz_guests
      WHEN NEW.status IN ('declined','passed','revoked') BEGIN
      DELETE FROM afterz_guest_cards WHERE gathering_id=NEW.gathering_id AND user_id=NEW.user_id;
      DELETE FROM afterz_seconds WHERE gathering_id=NEW.gathering_id AND user_id=NEW.user_id;
    END;
  `);
  const read = db.prepare("SELECT plan,private_capacity FROM afterz_plans WHERE gathering_id=?");
  return (id: string) => {
    const row = read.get(id) as { plan: string; private_capacity: number | null } | undefined;
    return {
      plan: row ? readPublishedAfterzPlan(row.plan) : undefined,
      privateCapacity: row?.private_capacity ?? undefined,
    };
  };
}
