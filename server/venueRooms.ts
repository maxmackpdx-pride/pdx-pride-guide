import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { isPlacezType } from "@shared/directoryTheme";
import { sameOrigin } from "./mapSocialRoutes";

type DB = Database.Database;
type Venue = { id: number; owner: number | null; type: string };
type Room = {
  id: number; name: string; type: string; entrance: string; revision: number;
  editor: number | null; grantedBy: number | null; editorUsername: string | null;
};
const label = (limit: number) => z.string().trim().min(1).max(limit).regex(/^[^<>\p{Cc}]+$/u);
const editorUsername = z.string().trim().max(50).optional();
const create = z.object({ name: label(90), type: label(50), entrance: label(200), editorUsername }).strict();
const edit = z.object({ revision: z.number().int().positive(), entrance: label(200), editorUsername }).strict();
const validVenue = (v: Venue | undefined): v is Venue =>
  !!v && isPlacezType(v.type) && v.type !== "campground";

export function roomEditorVenues(db: DB, userId: number) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='venue_rooms'").get()) return [];
  const rows = db.prepare(`
    SELECT DISTINCT b.id,b.name,b.type,b.owner_id AS owner
    FROM venue_rooms r JOIN businesses b ON b.id=r.business_id
    JOIN users u ON u.id=b.owner_id AND u.status='active'
    JOIN users e ON e.id=r.editor_id AND e.status='active'
    WHERE b.active=1 AND b.status='OPEN' AND r.granted_by=b.owner_id AND r.editor_id=? AND b.owner_id<>?
  `).all(userId,userId) as (Venue & {name:string})[];
  return rows.filter(validVenue).map(({id,name})=>({id,name,roomOnly:true as const}));
}

export function registerVenueRooms(app: Express, db: DB, auth: RequestHandler,
  visibleShow: (venueId:number,eventId:number,actor?:number)=>boolean) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS venue_rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE, type TEXT NOT NULL, entrance TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      editor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      granted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(business_id,name)
    );
    CREATE TABLE IF NOT EXISTS venue_show_rooms (
      business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES venue_rooms(id) ON DELETE CASCADE,
      PRIMARY KEY(business_id,event_id)
    );
    CREATE INDEX IF NOT EXISTS venue_rooms_editor ON venue_rooms(editor_id);
    CREATE TRIGGER IF NOT EXISTS venue_rooms_end_grants
    AFTER UPDATE OF owner_id ON businesses WHEN NEW.owner_id IS NOT OLD.owner_id
    BEGIN
      DELETE FROM venue_show_rooms WHERE business_id=NEW.id;
      UPDATE venue_rooms SET editor_id=NULL,granted_by=NULL,revision=revision+1
      WHERE business_id=NEW.id AND editor_id IS NOT NULL;
    END;
  `);
  const venue = db.prepare(`
    SELECT b.id,b.type,u.id AS owner FROM businesses b
    LEFT JOIN users u ON b.owner_id=u.id AND u.status='active'
    WHERE b.id=? AND b.active=1 AND b.status='OPEN'`);
  const rooms = db.prepare(`
    SELECT r.id,r.name,r.type,r.entrance,r.revision,r.editor_id AS editor,
      r.granted_by AS grantedBy,e.username AS editorUsername
    FROM venue_rooms r LEFT JOIN users e ON e.id=r.editor_id
    WHERE r.business_id=? ORDER BY r.name`);
  const editor = db.prepare("SELECT id FROM users WHERE username=? AND status='active'");
  const active = db.prepare("SELECT 1 FROM users WHERE id=? AND status='active'");
  const assignments = db.prepare("SELECT event_id AS show, room_id AS room FROM venue_show_rooms WHERE business_id=?");
  const eventIds=(id:number)=>{
    const byRoom=new Map<number,number[]>();
    for(const {room,show} of assignments.all(id) as {room:number;show:number}[]) {
      if (visibleShow(id,show)) byRoom.set(room,[...(byRoom.get(room)??[]),show]);
    }
    return byRoom;
  };
  const roomList = (id:number) => rooms.all(id) as Room[];
  const publicRow = ({id,name,type,entrance}:Room) => ({id,name,type,entrance});
  const allowed = (v:Venue, r:Room, actor:number) =>
    v.owner===actor || (!!v.owner && v.owner===r.grantedBy && r.editor===actor);
  const project = (v:Venue,r:Room,actor:number) => ({
    ...publicRow(r),revision:r.revision,
    ...(v.owner===actor ? {editorUsername:v.owner===r.grantedBy ? r.editorUsername : null} : {}),
  });
  const lookup = (raw:string) => /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw))
    ? venue.get(Number(raw)) as Venue | undefined : undefined;
  app.get("/api/directory/:venueId/rooms", (req,res)=>{
    res.set("Cache-Control","no-store");
    const v=lookup(String(req.params.venueId));
    if (!validVenue(v)) return res.status(404).json({error:"Place unavailable."});
    const shows=eventIds(v.id);
    res.json({rooms:roomList(v.id).map(r=>({...publicRow(r),eventIds:shows.get(r.id)??[]}))});
  });
  const path="/api/hub/workspace/places/:venueId/rooms";
  const guard:RequestHandler=(req,res,next)=>{
    res.set("Cache-Control","private, no-store").vary("Cookie");
    if (!active.get(req.session.userId!)) return res.status(403).json({error:"Access unavailable."});
    if (req.method!=="GET" && req.method!=="HEAD" && (!sameOrigin(req) || !req.is("application/json"))) {
      return res.status(403).json({error:"Open My Venues to make changes."});
    }
    next();
  };
  app.get(path,auth,guard,(req,res)=>{
    const v=lookup(String(req.params.venueId)), actor=req.session.userId!;
    if (!validVenue(v)) return res.status(404).json({error:"Place unavailable."});
    const mine=roomList(v.id).filter(r=>allowed(v,r,actor));
    if (!mine.length && actor!==v.owner) return res.status(403).json({error:"Room access unavailable."});
    const shows=eventIds(v.id);
    res.json({owner:v.owner===actor,rooms:mine.map(r=>({...project(v,r,actor),eventIds:shows.get(r.id)??[]}))});
  });
  // Authority and revision are checked again under the write lock. No event,
  // building address, or sibling entrance is ever part of this mutation.
  const write=db.transaction((raw:string, target:string|undefined, actor:number, input:unknown)=>{
    const v=lookup(raw);
    if (!validVenue(v)) return {status:404,body:{error:"Place unavailable."}};
    const forbidden={status:403,body:{error:"You cannot change this room."}};
    if (!active.get(actor)) return forbidden;
    const rows=roomList(v.id);
    const old=rows.find(r=>String(r.id)===target);
    if (target ? !old || !allowed(v,old,actor) : v.owner!==actor) return forbidden;
    const parsed=target ? edit.safeParse(input) : create.safeParse(input);
    if (!parsed.success) return {status:400,body:{error:"Check the room and entrance details."}};
    const data=parsed.data;
    let assigned=old?.grantedBy===v.owner ? old?.editor ?? null : null;
    if (data.editorUsername!==undefined) {
      if (actor!==v.owner) return forbidden;
      const name=data.editorUsername.replace(/^@/,"");
      const match=name ? editor.get(name) as {id:number}|undefined : undefined;
      if (data.editorUsername && (!match || match.id===actor))
        return {status:400,body:{error:"Choose another active member by username."}};
      assigned=match?.id ?? null;
    }
    const grant=assigned ? v.owner : null;
    let id:number;
    if ("revision" in data) {
      if (!old || old.revision!==data.revision)
        return {status:409,body:{error:"This entrance changed. Reload the room before editing."}};
      id=old.id;
      if (old.entrance!==data.entrance || old.editor!==assigned || old.grantedBy!==grant)
        db.prepare(`UPDATE venue_rooms SET entrance=?,editor_id=?,granted_by=?,revision=revision+1
          WHERE id=? AND business_id=? AND revision=?`).run(data.entrance,assigned,grant,id,v.id,data.revision);
    } else {
      const result=db.prepare(`INSERT INTO venue_rooms(business_id,name,type,entrance,editor_id,granted_by)
        VALUES (?,?,?,?,?,?) ON CONFLICT(business_id,name) DO NOTHING`).run(v.id,data.name,data.type,data.entrance,assigned,grant);
      if (!result.changes) return {status:409,body:{error:"That room already exists."}};
      id=Number(result.lastInsertRowid);
    }
    return {status:old?200:201,body:project(v,roomList(v.id).find(r=>r.id===id)!,actor)};
  });
  const save:RequestHandler=(req,res)=>{
    const result=write.immediate(String(req.params.venueId),req.params.id ? String(req.params.id) : undefined,
      req.session.userId!,req.body);
    res.status(result.status).json(result.body);
  };
  // Show assignment is independent of entrance edits. Never infer a room
  // from two events sharing a building or the time at which they start.
  const roomId=z.number().int().positive().nullable();
  const assign=db.transaction((raw:string,show:number,actor:number,body:unknown)=>{
    const v=lookup(raw);
    if(!validVenue(v) || v.owner!==actor || !Number.isSafeInteger(show) || show<1 ||
        !active.get(actor) || !visibleShow(v.id,show,actor)) return 403;
    const input=z.object({roomId,previousRoomId:roomId}).strict().safeParse(body);
    if(!input.success) return 400;
    const {roomId:next,previousRoomId}=input.data;
    if(next && !roomList(v.id).some(r=>r.id===next)) return 403;
    const row=db.prepare("SELECT room_id AS id FROM venue_show_rooms WHERE business_id=? AND event_id=?")
      .get(v.id,show) as {id:number}|undefined;
    if((row?.id??null)===next) return 200;
    if((row?.id??null)!==previousRoomId) return 409;
    if(next) db.prepare(`INSERT INTO venue_show_rooms (business_id,event_id,room_id) VALUES (?,?,?)
      ON CONFLICT (business_id,event_id) DO UPDATE SET room_id=excluded.room_id`).run(v.id,show,next);
    else db.prepare("DELETE FROM venue_show_rooms WHERE business_id=? AND event_id=?").run(v.id,show);
    return 200;
  });
  app.patch("/api/hub/workspace/places/:venueId/shows/:eventId",auth,guard,(req,res)=>{
    const code=assign.immediate(String(req.params.venueId),Number(req.params.eventId),req.session.userId!,req.body);
    res.status(code).json(code===200?{ok:true}:{error:code===409
      ?"The room changed. Reload before saving.":"Check the venue, room and show."});
  });
  app.post(path,auth,guard,save);
  app.patch(path+"/:id",auth,guard,save);
}
