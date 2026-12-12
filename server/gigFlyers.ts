import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { isDemoAuthor } from "../shared/demo";
import { moderateFields } from "../shared/contentModeration";
import { validateGigPostContent } from "../shared/boardModeration";

const WINDOW_MS = 90 * 86400000;
type Candidate = {
  id: number; username: string; displayName: string; name: string;
  title: string; skills: string | null; description: string; imageUrl: string | null;
};
const contact = /@|https?:|www\.|(?:\d[\s.()+-]*){7}/i;
const poster = /^\/uploads\/poster-\d+-[a-z0-9]+\.(jpg|jpeg|png|gif|webp)$/i;

function publicFlyer(row?: Candidate) {
  if (!row || isDemoAuthor(row) || isDemoAuthor({displayName:row.name})) return null;
  const text = {title:row.title, skills:row.skills, description:row.description};
  if (validateGigPostContent(text) || moderateFields(text).verdict === "BLOCK") return null;
  if (!row.title.trim() || contact.test(row.title) || contact.test(row.skills || "")) return null;
  // Only show the upload the member chose for this listing, never a fallback
  // profile picture, arbitrary URL, contact fields, or personal account details.
  return {
    id: row.id, title: row.title, skills: row.skills,
    imageUrl: row.imageUrl && poster.test(row.imageUrl) ? row.imageUrl : null,
  };
}

export function registerGigFlyers(app: Express, db: Database.Database, requireAuth: RequestHandler, now = Date.now) {
  // One clock per member, independent of the listing lifecycle. Removing a
  // flyer or deleting, closing or archiving its source must not reset the clock.
  db.exec('CREATE TABLE IF NOT EXISTS gig_flyers (user_id INTEGER PRIMARY KEY, gig_id INTEGER, posted_at INTEGER NOT NULL)');
  const talent = [
    'SELECT g.id, g.user_id, g.title, g.name, g.skills, g.description, g.image_url AS imageUrl, u.username, u.display_name AS displayName',
    'FROM gig_posts g JOIN users u ON u.id=g.user_id',
    "WHERE g.post_type='LOOKING_FOR_WORK' AND g.status='LIVE' AND u.status='active' AND COALESCE(u.shadow_banned,0)=0",
    "AND NOT EXISTS (SELECT 1 FROM board_post_archives a WHERE a.board='gigz' AND a.post_id=g.id)",
  ].join(' ');
  const own = db.prepare(talent+' AND g.id=? AND g.user_id=?');
  const wall = db.prepare('SELECT p.* FROM ('+talent+
    ') p JOIN gig_flyers f ON f.user_id=p.user_id AND f.gig_id=p.id WHERE f.posted_at>? ORDER BY f.posted_at DESC');
  const latest = db.prepare('SELECT gig_id,posted_at FROM gig_flyers WHERE user_id=?');
  const save = db.prepare('INSERT INTO gig_flyers (user_id,gig_id,posted_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET gig_id=excluded.gig_id, posted_at=excluded.posted_at');
  const remove = db.prepare('UPDATE gig_flyers SET gig_id=NULL WHERE user_id=? AND gig_id=?');

  app.get("/api/gig-flyers", (_req,res) => {
    res.setHeader("Cache-Control","no-store");
    res.json((wall.all(now()-WINDOW_MS) as Candidate[]).map(publicFlyer).filter(Boolean));
  });

  function state(userId: number, gigId: number, time: number) {
    const card = publicFlyer(own.get(gigId,userId) as Candidate | undefined);
    if (!card) return null;
    const last = latest.get(userId) as {gig_id:number|null;posted_at:number}|undefined;
    const until = last ? last.posted_at + WINDOW_MS : 0;
    return { card, published: until > time && last?.gig_id===gigId, nextEligibleAt: until>time ? until : null };
  }
  const change = db.transaction((userId: number, gigId: number, method: string) => {
    const time = now();
    const current = state(userId,gigId,time);
    if (!current) return {status:404,body:{error:"Use a live talent listing you own. Keep contact details out of its title and skills."}};
    if (method === "POST") {
      if (current.nextEligibleAt) return {status:429,body:{error:"One flyer per member every 90 days.",nextEligibleAt:current.nextEligibleAt}};
      save.run(userId,gigId,time);
    } else if (method === "DELETE") {
      remove.run(userId,gigId);
    }
    return {status:200,body:state(userId,gigId,time)};
  });
  const handle: RequestHandler = (req,res) => {
    const id = Number(req.params.id);
    res.setHeader("Cache-Control","private, no-store");
    if (!Number.isSafeInteger(id) || id<=0) { res.status(400).json({error:"Choose a valid talent card."}); return; }
    const result = change.immediate(req.session.userId!,id,req.method);
    res.status(result.status).json(result.body);
  };
  app.get("/api/gigs/:id/flyer",requireAuth,handle);
  app.post("/api/gigs/:id/flyer",requireAuth,handle);
  app.delete("/api/gigs/:id/flyer",requireAuth,handle);
}
