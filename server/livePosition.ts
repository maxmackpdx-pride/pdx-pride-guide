import type Database from "better-sqlite3";
import {randomUUID} from "node:crypto";
import type {Express, RequestHandler} from "express";
import {afterzLocationAccess,afterzReminderHost} from "./afterzDoors";
import {darkPartyAccess} from "./zaydarkParties";
import {rideMatch} from "./rideAudience";
import {pacificCalendarDate} from "@shared/missedConnections";
import { projectLocation } from "./locationProjection";

type DB = Database.Database;
type Kind = "zd"|"afterz"|"ride"|"pickup";
type Access = {
  key:string; name:string; start:number; end:number; canSend:boolean;
  peers:number[]; coordinator:boolean;
};
const minute=60_000, hour=60*minute;
type Point={lat:number;lng:number;seen:number};
type Lease={owner:number;token:string;key:string;expires:number;recipients:Map<number,string>;point?:Point};
export type Reminder = {recipientIds:number[];senderId:number;title:string;body:string;navigate:string;tag:string;category:"my_events"};

function blocked(db:DB,user:number,other:number) {
  return !!db.prepare(`SELECT 1 FROM member_blocks WHERE
    (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)`).get(user,other,other,user);
}
export function roomAccess(db:DB,kind:Kind,id:string,user:number,now:number): Access|undefined {
  if (kind==="ride" || kind==="pickup") {
    const me=db.prepare("SELECT username FROM users WHERE id=? AND status='active'").get(user) as {username:string}|undefined;
    if (!me) return;
    if (kind==="pickup") {
      // A nearby listing is public. Each response has its own bilateral share.
      const [need,driver,...extra]=id.split(":");
      if(!driver || extra.length || !/^[1-9][0-9]*$/.test(need))return;
      const row=db.prepare(`SELECT n.user_id AS rider, r.driver_id AS driver,n.expires_at AS until,r.created_at AS joined,r.share_nonce AS nonce
        FROM ride_needs n JOIN ride_need_responses r ON r.need_id=n.id
        JOIN users d ON d.id=r.driver_id WHERE n.id=? AND d.username=? AND
        r.arrived_at IS NULL AND n.expires_at>? AND ? IN (n.user_id,r.driver_id)`).get(need,driver,now,user) as
        {rider:number;driver:number;until:number;joined:number;nonce:string|null}|undefined;
      if(!row || !rideMatch(db,row.rider,row.driver))return;
      const peer=user===row.rider?row.driver:row.rider;
      if (blocked(db,user,peer)) return;
      return {key:id+":"+(row.nonce??row.joined),name:me.username,start:0,end:row.until,canSend:true,peers:[peer],coordinator:false};
    }
    if(!/^[1-9][0-9]*$/.test(id))return;
    const ride=db.prepare(`SELECT o.driver_id driver,o.event_id event,o.occurrence day,p.departed,p.leave_by departure
      FROM event_ride_offers o LEFT JOIN night_ride_plans p ON p.offer_id=o.id
      WHERE o.id=? AND COALESCE(p.kind,'carpool')!='afterz'`).get(id) as
      {driver:number;event:number;day:string;departed:number|null;departure:number|null}|undefined;
    if(!ride || ride.day<(pacificCalendarDate(new Date(now-6*hour).toISOString())??''))return;
    const riders=db.prepare("SELECT rider_id AS user FROM event_ride_requests WHERE offer_id=? AND accepted=1").all(id) as {user:number}[];
    if(user!==ride.driver && !riders.some(r=>r.user===user))return;
    const peers=(user===ride.driver?riders.map(r=>r.user):[ride.driver]).filter(peer=>!blocked(db,user,peer));
    if(!peers.length)return;
    const seat=user===ride.driver ? 0 : user;
    const ticket=(db.prepare("SELECT ticket FROM ride_seat_keys WHERE offer=? AND rider=?").get(id,seat) as {ticket:string}|undefined)?.ticket ?? "original";
    return {key:[id,ride.driver,ride.event,ride.day,user,ticket].join(":"),name:me.username,start:0,
      end:(ride.departed??ride.departure??now)+3*hour,canSend:true,peers,coordinator:false};
  }
  const a=kind==="zd" ? darkPartyAccess(db,id,user,now):afterzLocationAccess(db,id,user,now);
  if(!a || !a.memberKey || !a.sharedName || !["host","cohost","guest"].includes(a.role??""))return;
  const end=Math.min(a.closesAt,a.entryCutoff??Infinity,"endsAt" in a ? a.endsAt : Infinity);
  if(end<=now || ("arrivedAt" in a && a.arrivedAt))return;
  const cohost=(kind==="zd"
    ? db.prepare("SELECT user_id id FROM zd_party_members WHERE party_id=? AND role='cohost'")
    : db.prepare("SELECT cohost_id id FROM afterz_doors WHERE gathering_id=?")).get(id) as {id:number|null}|undefined;
  const start=kind==="zd" ? a.startsAt-30*minute :
    ("eventStartsAt" in a && a.eventStartsAt) || a.startsAt-hour;
  const peers=[a.hostId];
  if(cohost?.id && cohost.id!==user && !blocked(db,user,cohost.id)) peers.push(cohost.id);
  return {key:a.memberKey,name:a.sharedName,start,end,canSend:a.role==="guest",peers,coordinator:a.role!=="guest"};
}

// A process restart discards all coordinates. Never write a track, embed a point
// in a URL, include it in push, or grant it to a later replacement greeter.
export function registerLivePosition(app:Express,db:DB,auth:RequestHandler,notify:(message:Reminder)=>void,
  clock:()=>number=Date.now, access=roomAccess) {
  const rooms=new Map<string,Map<number,Lease>>();
  const path="/api/live-position/:kind/:room";
  const apply:RequestHandler=(req,res)=>{
    res.set("Cache-Control","private, no-store").vary("Cookie");
    const user=req.session.userId!,now=clock();
    const id=String(req.params.room),kind=String(req.params.kind) as Kind;
    const unavailable=()=>res.status(404).json({error:"Sharing is unavailable."});
    if(!["zd","afterz","ride","pickup"].includes(kind)||!id||id.length>160)return unavailable();
    const room=kind+":"+id;
    const leases=rooms.get(room)??new Map<number,Lease>();
    if(req.method==="DELETE") {
      leases.delete(user);
      return res.sendStatus(204);
    }
    const consent=req.session.zaydarkMapConsent;
    if(kind==="zd" && (consent?.userId!==user || consent.version!=="zaydark18/v1"))return unavailable();
    const current=access(db,kind,id,user,now);
    if(!current || current.end<=now) {leases.delete(user);return unavailable()}
    let own=leases.get(user);
    if(own && (own.expires<=now || own.key!==current.key || !current.canSend)){
      leases.delete(user);own=undefined;
    }
    if(req.method==="GET"){
      const points=[];
      for(const [owner,lease] of leases) {
        if(lease.expires<=now) {leases.delete(owner);continue}
        if(!lease.point || lease.point.seen<=now-2*minute || lease.recipients.get(user)!==current.key)continue;
        const author=access(db,kind,id,owner,now);
        if (!author || !author.canSend || author.key!==lease.key || author.end<=now) {
          leases.delete(owner);continue;
        }
        const point = projectLocation({
          kind: "authorized-exact",
          point: { latitude: lease.point.lat, longitude: lease.point.lng },
          allowed: author.peers.includes(user) && (current.coordinator || current.peers.includes(owner)),
        });
        if (point.kind !== "authorized-exact") continue;
        points.push({
          name: author.name, lat: point.latitude, lng: point.longitude, seen: lease.point.seen,
          expires: Math.min(author.end, lease.expires, lease.point.seen + 2 * minute),
        });
      }
      return res.json({points,canSend:current.canSend,opens:current.start,closes:current.end,now,
        activeUntil:own?Math.min(own.expires,current.end):null});
    }
    if(!current.canSend || now<current.start || req.body?.account!==user)return unavailable();
    if(req.method==="POST"){
      if(req.body?.consent!==true)return res.status(400).json({error:"Tap Share to start."});
      const recipients=new Map<number,string>();
      for(const peer of current.peers){
        const recipient=access(db,kind,id,peer,now);
        if(recipient && (recipient.coordinator || recipient.peers.includes(user)))recipients.set(peer,recipient.key);
      }
      if(!recipients.size)return unavailable();
      const token=randomUUID(), expires=Math.min(now+hour,current.end);
      leases.set(user,{owner:user,token,expires,recipients,key:current.key});
      rooms.set(room,leases);
      return res.json({token,expires});
    }
    if (!own || own.token!==req.body?.token)return unavailable();
    const {lat,lng}=req.body;
    if (!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180)
      return res.status(400).json({error:"Invalid position."});
    own.point={lat,lng,seen:now};
    res.json({expires:Math.min(own.expires,current.end)});
  };
  app.route(path).get(auth,apply).post(auth,apply).put(auth,apply).delete(auth,apply);
  db.exec(`CREATE TABLE IF NOT EXISTS room_reminders(
    room TEXT NOT NULL, user_id INTEGER NOT NULL, due INTEGER NOT NULL, PRIMARY KEY(room,user_id,due))`);
  function tick(){
    const now=clock();
    for(const [room,leases] of rooms){
      for (const [user,l] of leases) {
        if(l.expires<=now)leases.delete(user);
        else if(l.point && now-l.point.seen>=2*minute)delete l.point;
      }
      if(!leases.size)rooms.delete(room);
    }
    db.prepare("DELETE FROM room_reminders WHERE due<?").run(now-2*hour);
    for(const kind of ["afterz","zd"] as const){
      for(const offset of kind==="afterz"?[-30,30]:[-30]){
        const select=kind==="afterz" ?
          `SELECT d.gathering_id id,d.starts_at start,g.user_id user FROM afterz_doors d
            JOIN afterz_guests g ON g.gathering_id=d.gathering_id AND g.status='accepted'` :
          `SELECT d.id,d.starts_at start,g.user_id user FROM zd_parties d
            JOIN zd_party_members g ON g.party_id=d.id AND g.role='guest'`;
        const dueBefore=now-offset*minute;
        const candidates=db.prepare(select+" WHERE d.starts_at BETWEEN ? AND ?").all(dueBefore-4*minute,dueBefore) as
          {id:string;start:number;user:number}[];
        for(const {id,start,user} of candidates){
          const a=kind==="zd" ? access(db,kind,id,user,now) : undefined;
          const host=kind==="afterz" ? afterzReminderHost(db,id,user,now)
            : a?.canSend && a.end>now ? a.peers[0] : undefined;
          if(!host)continue;
          const due=start+offset*minute;
          const room=kind+":"+id;
          if(!db.prepare("INSERT OR IGNORE INTO room_reminders VALUES (?,?,?)").run(room,user,due).changes)continue;
          const navigate=(kind==="zd"?"/b?drawer=zaydark&night=":"/?drawer=afterz&gathering=")+encodeURIComponent(id)+"&share=1";
          notify({recipientIds:[user],senderId:host,title:"Still coming?",body:"Confirm your plans or share your trip.",
            category:"my_events",navigate,tag:"arrival-"+randomUUID()});
        }
      }
    }
  }
  const interval=setInterval(()=>{try{tick()}catch{console.warn("[arrivals] Could not check reminders")}},30_000);
  interval.unref();
  return {tick,dispose(){clearInterval(interval);rooms.clear()}};
}
