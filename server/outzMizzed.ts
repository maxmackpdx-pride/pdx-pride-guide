import type Database from "better-sqlite3";
import { DEMO_USERNAMES } from "../shared/demo";
import outzMapCatalog from "../shared/outzMapCatalog";
import { generalSpottedClosesAt } from "../shared/missedConnections";

// One canonical listing controls reply, expiry and moderation. The original
// wall id remains usable, including when it collides with an unrelated post id.
export function linkOutzMizzed(db: Database.Database, wallId?: number) {
  const rows = db.prepare(`SELECT p.id,p.user_id,p.place_id,p.body,p.created_at,u.username
    FROM outz_wall_posts p JOIN users u ON u.id=p.user_id
    LEFT JOIN mizzed_outz_links l ON l.wall_id=p.id
    WHERE p.post_kind='MISSED_CONNECTION' AND l.wall_id IS NULL AND (? IS NULL OR p.id=?)`)
    .all(wallId ?? null,wallId ?? null) as {
      id:number;user_id:number;place_id:string;body:string;created_at:string;username:string
    }[];
  const insert = db.prepare(`INSERT INTO missed_connections
    (user_id,title,body,venue_hint,created_at,closes_at,status,admin_reviewed) VALUES (?,?,?,?,?,?,?,1)`);
  const link = db.prepare("INSERT INTO mizzed_outz_links(wall_id,place_id,mizzed_id) VALUES(?,?,?)");
  for(const row of rows) {
    if (DEMO_USERNAMES.has(row.username)) continue;
    const place = outzMapCatalog.find(p=>p.id===row.place_id)?.name || "Outzide";
    const when = Date.parse(row.created_at);
    const closes = generalSpottedClosesAt(Number.isFinite(when) ? when : 0);
    const listing = insert.run(row.user_id,"At "+place,row.body,place,row.created_at,closes,
      Date.parse(closes) > Date.now() ? "ACTIVE" : "EXPIRED");
    link.run(row.id,row.place_id,listing.lastInsertRowid);
  }
}

export function initializeOutzMizzed(db: Database.Database) {
  db.transaction(()=>{
    linkOutzMizzed(db);
    // Preserve history and keep edits on either entrance consistent even
    // with recursive triggers enabled. Deletions never erase consent records.
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS mizzed_outz_edit AFTER UPDATE OF body ON outz_wall_posts
      WHEN NEW.post_kind='MISSED_CONNECTION' BEGIN
        UPDATE missed_connections SET body=NEW.body WHERE body!=NEW.body AND
          id=(SELECT mizzed_id FROM mizzed_outz_links WHERE wall_id=NEW.id);
      END;
      CREATE TRIGGER IF NOT EXISTS mizzed_listing_edit AFTER UPDATE OF body ON missed_connections
      BEGIN
        UPDATE outz_wall_posts SET body=NEW.body WHERE body!=NEW.body AND
          id=(SELECT wall_id FROM mizzed_outz_links WHERE mizzed_id=NEW.id);
      END;
      CREATE TRIGGER IF NOT EXISTS mizzed_outz_remove AFTER DELETE ON outz_wall_posts
      WHEN OLD.post_kind='MISSED_CONNECTION' BEGIN
        UPDATE missed_connections SET status='DELETED' WHERE
          id=(SELECT mizzed_id FROM mizzed_outz_links WHERE wall_id=OLD.id);
      END;`);
  })();
}

// Alias p is the source wall post in each query. Unlinked demo rows
// retain the existing presentation, but cannot create private replies.
export const readableOutzMizzed = `(p.post_kind!='MISSED_CONNECTION' OR NOT EXISTS (
  SELECT 1 FROM mizzed_outz_links l LEFT JOIN missed_connections m ON m.id=l.mizzed_id
  WHERE l.wall_id=p.id AND (m.status IS NULL OR m.status NOT IN ('ACTIVE','EXPIRED'))))`;
export const activeOutzWindow = `(CASE WHEN p.post_kind='MISSED_CONNECTION' THEN
  COALESCE((SELECT m.status='ACTIVE' AND julianday(m.closes_at)>julianday('now')
    FROM mizzed_outz_links l JOIN missed_connections m ON m.id=l.mizzed_id WHERE l.wall_id=p.id),
    datetime(p.created_at)>=datetime('now','-30 days'))
  ELSE datetime(p.created_at)>=datetime('now','-30 days') END)`;

export function wallConnection(db: Database.Database, id:number) {
  return db.prepare(`SELECT m.id AS mizzedId,
    CASE WHEN m.status='ACTIVE' AND julianday(m.closes_at)<=julianday('now') THEN 'EXPIRED' ELSE m.status END AS status
    FROM mizzed_outz_links l JOIN missed_connections m ON m.id=l.mizzed_id WHERE l.wall_id=?`)
    .get(id) as {mizzedId:number;status:string}|undefined;
}
