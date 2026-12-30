import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { addCalendarDays, pacificTodayDate } from "@shared/riverBrats";

import { sameOrigin } from "./mapSocialRoutes";

type DB=Database.Database;
const hours={Day:[0,24],Morning:[8,12],Afternoon:[12,17],Overnight:[17,34]} as const;
type Slot=keyof typeof hours;
const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",hourCycle:"h23",hour:"2-digit",minute:"2-digit"});
// The four clock endpoints never fall in the skipped or repeated 01–03 interval.
export function windowPT(day:string,slot:Slot) {
  return hours[slot].map(hour=>{
    const d=addCalendarDays(day,Math.floor(hour/24)), h=hour%24;
    for(const offset of [7,8]){
      const instant=Date.parse(d+"T00:00:00Z")+(h+offset)*3600000;
      if(pacificTodayDate(instant)===d && parts.format(instant)===String(h).padStart(2,"0")+":00")return instant;
    }
    throw Error("Unknown Pacific time");
  });
}
type Interest={member:number;place:string;days:string;slots:string;pace:string;seeking:number};
function eligible(db:DB,id:number){
  return !!db.prepare("SELECT 1 FROM users WHERE id=? AND status='active' AND coalesce(shadow_banned,0)=0 AND trim(display_name)<>''").get(id);
}
type Trip={id:string; room:string; prior:string|null; place:string; day:string; slot:Slot; state:string; deadline:number; ends:number};
type Seat={member:number; tag:string; accepted:number};
type Policy={cap:number;  keepMs:number; perMinute:number};
// Proposed review defaults. No product limits inferred.
export const defaults:Policy={cap:6,keepMs:7*86400000,perMinute:24};
function seats(db:DB,id:string){
  return db.prepare("SELECT member,tag,accepted FROM outz_seats WHERE revision=? ORDER BY tag").all(id) as Seat[];
}
function safe(db:DB,t:Trip,now:number){
  const rows=seats(db,t.id);
  return t.ends>now && rows.length>=2 && rows.every(x=>eligible(db,x.member)) &&
    !db.prepare(`SELECT 1 FROM outz_seats a JOIN outz_seats b ON a.revision=b.revision
      JOIN member_blocks m ON m.blocker_user_id=a.member AND m.blocked_user_id=b.member WHERE a.revision=?`).get(t.id)
    && !db.prepare("SELECT 1 FROM chat_mod_restrictions WHERE room=? AND action='remove' AND member IN(SELECT member FROM outz_seats WHERE revision=?)").get("group:"+t.room,t.id);
}
export function tripAccess(db:DB,group:string,viewer:number,now:number){
  const t=db.prepare("SELECT * FROM outz_trips WHERE room=? AND state='joined'").get(group) as Trip|undefined;
  if(!t||!safe(db,t,now))return false;
  const ids=(db.prepare("SELECT user_id FROM member_group_people WHERE group_id=?").all(group) as {user_id:number}[]).map(r=>r.user_id);
  const roster=seats(db,t.id);
  return ids.includes(viewer)&&roster.length===ids.length&&roster.every(x=>x.accepted===1&&ids.includes(x.member));
}
export function registerOutzTrips(app:Express,db:DB,auth:RequestHandler,clock:()=>number,options:Partial<Policy>={}){
  const cfg={...defaults,...options};
  if(cfg.cap<2||Object.values(cfg).some(v=>!Number.isSafeInteger(v)||v<1))throw Error("Invalid trip policy");
  const ddl=db.prepare("SELECT sql FROM sqlite_master WHERE name='member_chat_groups'").get() as {sql:string};
  if(!ddl?.sql.includes("'outz-trip'"))return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS outz_availability(
      member INTEGER REFERENCES users(id) ON DELETE CASCADE,place TEXT NOT NULL,
      days TEXT NOT NULL,slots TEXT NOT NULL,pace TEXT NOT NULL,seeking INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(member,place),FOREIGN KEY(member,place) REFERENCES outz_destination_follows(user_id,place_id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS outz_seeking ON outz_availability(place,seeking,pace);
    CREATE TABLE IF NOT EXISTS outz_trips(
      id TEXT PRIMARY KEY, room TEXT NOT NULL, prior TEXT, place TEXT NOT NULL, day TEXT NOT NULL,slot TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('pending','joined','closed')), deadline INTEGER NOT NULL, ends INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS trip_version ON outz_trips(room,state) WHERE state<>'closed';
    CREATE TABLE IF NOT EXISTS outz_seats(
      revision TEXT REFERENCES outz_trips(id) ON DELETE CASCADE,member INTEGER NOT NULL,
      tag TEXT NOT NULL,accepted INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(revision,member),UNIQUE(revision,tag));
    CREATE INDEX IF NOT EXISTS outz_owner ON outz_seats(member,revision);
    CREATE TABLE IF NOT EXISTS outz_rate(member INTEGER PRIMARY KEY, since INTEGER NOT NULL, hits INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS outz_trip_stop AFTER UPDATE ON outz_availability WHEN NEW.seeking=0 BEGIN
      UPDATE outz_trips SET state='closed' WHERE state='pending' AND place=OLD.place AND id IN(SELECT revision FROM outz_seats WHERE member=OLD.member); END;
    CREATE TRIGGER IF NOT EXISTS outz_trip_unsave AFTER DELETE ON outz_availability BEGIN
      UPDATE outz_trips SET state='closed' WHERE state='pending' AND place=OLD.place AND id IN(SELECT revision FROM outz_seats WHERE member=OLD.member); END;
    CREATE TRIGGER IF NOT EXISTS outz_trip_block AFTER INSERT ON member_blocks BEGIN
      UPDATE outz_trips SET state='closed' WHERE id IN (SELECT revision FROM outz_seats WHERE member=NEW.blocker_user_id INTERSECT SELECT revision FROM outz_seats WHERE member=NEW.blocked_user_id); END;
    CREATE TRIGGER IF NOT EXISTS outz_trip_leave AFTER DELETE ON member_group_people BEGIN
      UPDATE outz_availability SET seeking=0 WHERE member=OLD.user_id AND place IN(SELECT place FROM outz_trips WHERE room=OLD.group_id);
      UPDATE outz_trips SET state='closed' WHERE room=OLD.group_id; END;
    CREATE TRIGGER IF NOT EXISTS outz_trip_remove AFTER INSERT ON chat_mod_restrictions WHEN NEW.action='remove' BEGIN
      UPDATE outz_trips SET state='closed' WHERE 'group:'||room=NEW.room AND id IN(SELECT revision FROM outz_seats WHERE member=NEW.member); END;
    CREATE TRIGGER IF NOT EXISTS outz_trip_disabled AFTER UPDATE OF status,shadow_banned,display_name ON users
    WHEN NEW.status<>'active' OR NEW.shadow_banned=1 OR trim(coalesce(NEW.display_name,''))='' BEGIN
      UPDATE outz_availability SET seeking=0 WHERE member=NEW.id;
      UPDATE outz_trips SET state='closed' WHERE id IN (SELECT revision FROM outz_seats WHERE member=NEW.id); END;
    CREATE TRIGGER IF NOT EXISTS outz_trip_delete BEFORE DELETE ON users BEGIN
      UPDATE outz_trips SET state='closed' WHERE id IN (SELECT revision FROM outz_seats WHERE member=OLD.id);
      DELETE FROM outz_seats WHERE member=OLD.id;
      DELETE FROM outz_rate WHERE member=OLD.id; END;
  `);
  const path="/api/outz/trip-days";
  app.use(path,(req,res,next)=>{res.set("Cache-Control","private, no-store").vary("Cookie");next();},auth);
  // Only explicit submissions under this contract may admit members.
  // Earlier invitation-based availability is never upgraded into consent.
  db.exec(`CREATE TABLE IF NOT EXISTS outz_auto_days(
    member INTEGER NOT NULL, place TEXT NOT NULL, day TEXT NOT NULL,
    PRIMARY KEY(member,place,day),
    FOREIGN KEY(member,place) REFERENCES outz_availability(member,place) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS auto_pool ON outz_auto_days(place,day);
    CREATE TRIGGER IF NOT EXISTS outz_auto_pause AFTER UPDATE ON outz_availability WHEN NEW.seeking=0 BEGIN
      DELETE FROM outz_auto_days WHERE member=NEW.member AND place=NEW.place; END;
    CREATE TRIGGER IF NOT EXISTS outz_auto_remove AFTER INSERT ON chat_mod_restrictions WHEN NEW.action='remove' BEGIN
      UPDATE outz_availability SET seeking=0 WHERE member=NEW.member AND place IN
      (SELECT place FROM outz_trips WHERE 'group:'||room=NEW.room); END;`);
  const active=db.prepare(`SELECT t.room FROM outz_trips t JOIN outz_seats s ON t.id=s.revision
    WHERE s.member=? AND t.place=? AND t.day=? AND t.state='joined' AND t.ends>?`);
  const willing=db.prepare("SELECT 1 FROM outz_auto_days WHERE member=? AND place=? AND day=?");
  const blocked=db.prepare(`SELECT 1 FROM member_blocks WHERE
    (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)`);
  function match(id:number,place:string,day:string,name:string,now:number){
    if(active.get(id,place,day,now))return;
    const ok=(n:number)=>eligible(db,n)&&willing.get(n,place,day)&&!blocked.get(n,id,id,n);
    const groups=db.prepare(`SELECT * FROM outz_trips WHERE place=? AND day=? AND slot='Day'
      AND state='joined' AND ends>? ORDER BY rowid`).all(place,day,now) as Trip[];
    const prior=groups.find(t=>{
      const rows=seats(db,t.id);
      return rows.length<cfg.cap && rows.every(s=>ok(s.member)) && tripAccess(db,t.room,rows[0]?.member,now);
    });
    let members:number[];
    if(prior){
      members=[...seats(db,prior.id).map(s=>s.member),id];
    } else {
      const pool=db.prepare("SELECT member FROM outz_auto_days WHERE place=? AND day=? AND member<>? ORDER BY rowid").all(place,day,id) as {member:number}[];
      const peer=pool.find(x=>ok(x.member)&&!active.get(x.member,place,day,now));
      if(!peer)return;
      members=[peer.member,id];
    }
    const revision=randomUUID(),room=prior?.room??revision;
    const ends=windowPT(day,"Day")[1];
    if(prior){
      if(db.prepare("UPDATE outz_trips SET state='closed' WHERE id=? AND state='joined'").run(prior.id).changes!==1)throw Error("Stale trip");
    }else{
      db.prepare("INSERT INTO member_chat_groups(id,world,title,history) VALUES(?,'outz-trip',?,'from_join')").run(room,name+" · "+day+" PT");
    }
    db.prepare("INSERT INTO outz_trips VALUES(?,?,?,?,?,'Day','joined',?,?)").run(revision,room,prior?.id??null,place,day,ends,ends);
    const seat=db.prepare("INSERT INTO outz_seats(revision,member,tag,accepted) VALUES(?,?,?,1)");
    const join=db.prepare(`INSERT INTO member_group_people(group_id,user_id,joined_after_id,last_read_id)
      SELECT ?,?,coalesce(max(id),0),coalesce(max(id),0) FROM member_group_messages WHERE group_id=?
      ON CONFLICT(group_id,user_id) DO NOTHING`);
    for(const n of members){seat.run(revision,n,randomUUID());join.run(room,n,room)}
    if(!tripAccess(db,room,id,now))throw Error("Incomplete membership");
  }
  app.post(path,(req,res)=>{
    if(!sameOrigin(req)||!req.is("application/json"))return res.sendStatus(403);
    const id=req.session.userId!,{action,place,days}=req.body??{};
    if(typeof place!=="string"||!["submit-days","stop"].includes(action))return res.sendStatus(400);
    const code=db.transaction(()=>{
      const now=clock(),today=pacificTodayDate(now);
      if(!eligible(db,id))return 403;
      db.prepare("DELETE FROM outz_rate WHERE since<=?").run(now-60000);
      const rate=db.prepare("INSERT INTO outz_rate VALUES(?,?,1) ON CONFLICT(member) DO UPDATE SET hits=hits+1 RETURNING hits").get(id,now) as {hits:number};
      if(rate.hits>cfg.perMinute&&action!=="stop")return 429;
      db.prepare("UPDATE outz_trips SET state='closed' WHERE state<>'closed' AND (ends<=? OR (state='pending' AND deadline<=?))").run(now,now);
      db.prepare("DELETE FROM outz_trips WHERE state='closed' AND ends<=?").run(now-cfg.keepMs);
      db.prepare("DELETE FROM outz_availability WHERE NOT EXISTS (SELECT 1 FROM json_each(days) WHERE value>=?)").run(addCalendarDays(pacificTodayDate(now-cfg.keepMs),-1));
      db.prepare("DELETE FROM outz_auto_days WHERE day<=?").run(today);
      const follow=db.prepare("SELECT place_name FROM outz_destination_follows WHERE user_id=? AND place_id=?").get(id,place) as {place_name:string}|undefined;
      if(!follow)return 403;
      // Replacing days withdraws future consent. Existing chats require explicit Leave.
      if(action==="stop"){
        db.prepare("UPDATE outz_availability SET seeking=0,days='[]' WHERE member=? AND place=?").run(id,place);
        return 204;
      }
      const valid=new Set(Array.from({length:7},(_,i)=>addCalendarDays(today,i+1)));
      if(!Array.isArray(days)||!days.length||days.length>7||!days.every(d=>valid.has(d)))return 400;
      const dates=[...new Set<string>(days)].sort();
      db.prepare(`INSERT INTO outz_availability VALUES(?,?,?,'[]','',1) ON CONFLICT(member,place) DO UPDATE SET
        days=excluded.days,slots='[]',pace='',seeking=1`).run(id,place,JSON.stringify(dates));
      db.prepare("DELETE FROM outz_auto_days WHERE member=? AND place=?").run(id,place);
      const add=db.prepare("INSERT INTO outz_auto_days VALUES(?,?,?)");
      for(const day of dates){add.run(id,place,day);match(id,place,day,follow.place_name,now)}
      return 204;
    }).immediate();
    res.sendStatus(code);
  });
  app.get(path,(req,res)=>{
    const id=req.session.userId!,now=clock();
    if(!eligible(db,id))return res.sendStatus(403);
    const followed=db.prepare("SELECT place_id FROM outz_destination_follows WHERE user_id=?").all(id) as {place_id:string}[];
    const dates=db.prepare("SELECT day FROM outz_auto_days WHERE member=? AND place=? AND day>? ORDER BY day");
    const chats=db.prepare(`SELECT t.room,t.day FROM outz_trips t JOIN outz_seats s ON t.id=s.revision
      WHERE s.member=? AND t.place=? AND t.state='joined' AND t.ends>? ORDER BY day`);
    res.json(followed.map(({place_id:place})=>{
      const days=(dates.all(id,place,pacificTodayDate(now)) as {day:string}[]).map(x=>x.day);
      const rooms=(chats.all(id,place,now) as {room:string,day:string}[]).filter(x=>tripAccess(db,x.room,id,now));
      return {place,days,rooms};
    }).filter(x=>x.days.length||x.rooms.length));
  });
}
