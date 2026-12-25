import {createHash, randomUUID} from "node:crypto";
import type {Database} from "better-sqlite3";
import type {Express, RequestHandler} from "express";
import {z} from "zod";
import {pacificCalendarDate, parsePacificDateTime} from "@shared/missedConnections";
import {isMultiDayFestival} from "@shared/multiDayEvents";
import {canSharePublicEvent} from "@shared/publicEventVisibility";
import type {Event} from "@shared/schema";
import {sameOrigin} from "./mapSocialRoutes";
import type {IStorage} from "./storage";

const change = z.object({
  scope:z.enum(["one","future"]),
  time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
}).strict();
type Change = z.infer<typeof change>;
type Receipt = {token:string;actor:number;event_id:number;scope:Change["scope"];time:string;
  fingerprint:string;created:number;receipt:string|null};
type Occurrence = {series:string;day:string;id:number|null;exceptions:string};
class Problem extends Error {
  constructor(public status:number,message:string){super(message);}
}
const stale=()=>new Problem(409,"The dates, bookings or attendees changed. Review the update again.");
const unauthorized=()=>new Problem(403,"You can’t edit this show.");
const dayLabel=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/Los_Angeles"});
const clock=new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles"});

export function registerEventTimeEditor(app:Express,db:Database,storage:IStorage,auth:RequestHandler){
  const path="/api/hub/workspace/events/:eventId/time";
  db.exec(`CREATE TABLE IF NOT EXISTS host_time_previews (
    token TEXT PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,scope TEXT NOT NULL,time TEXT NOT NULL,
    fingerprint TEXT NOT NULL,created INTEGER NOT NULL,receipt TEXT
  );
  CREATE INDEX IF NOT EXISTS host_time_preview_expiry ON host_time_previews(created);`);
  const exists=(name:string)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const permitted=(event:Event|undefined, actor:number):event is Event =>
    !!event && canSharePublicEvent(event) && storage.isUserEventHost(event.id,actor);

  // Only a confirmed, explicit occurrence link can expand the scope. Never
  // infer a series from the title, the venue or a multi-day event's slices.
  function linked(event:Event,actor:number):{key:string;events:Event[]}|null {
    if(!exists("agent_event_series") || !exists("agent_event_occurrences")) return null;
    const source=`SELECT o.series_key AS series,o.occurrence_date AS day,o.event_id AS id,
      s.exception_dates_json AS exceptions FROM agent_event_occurrences o
      JOIN agent_event_series s ON s.series_key=o.series_key WHERE s.active=1 AND o.status='confirmed'`;
    const matches=db.prepare(source+" AND o.event_id=?");
    const own=matches.all(event.id) as Occurrence[];
    if(own.length!==1 || own[0].day!==pacificCalendarDate(event.dateStart)) return null;
    const {series,day,exceptions}=own[0];
    let excluded:unknown;
    try{excluded=JSON.parse(exceptions);}catch{return null;}
    if(!Array.isArray(excluded) || excluded.includes(day) ||
       excluded.some(value=>typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))) return null;
    const dates=db.prepare(source+" AND o.series_key=? AND o.occurrence_date>? ORDER BY o.occurrence_date")
      .all(series,day) as Occurrence[];
    const events=[event];
    for(const row of dates) {
      if(excluded.includes(row.day)) continue;
      if(!row.id || matches.all(row.id).length!==1) return null;
      const next=storage.getEvent(row.id);
      if(!permitted(next,actor) || pacificCalendarDate(next.dateStart)!==row.day ||
        isMultiDayFestival(next.dateStart,next.dateEnd)) return null;
      events.push(next);
    }
    return events.length>1 ? {key:series,events} : null;
  }

  function review(base:Event,actor:number,input:Change){
    const series=input.scope==="future" ? linked(base,actor) : null;
    if(input.scope==="future" && !series) throw stale();
    const scoped=series?.events ?? [base];
    const dates=scoped.flatMap(event=>{
      const day=pacificCalendarDate(event.dateStart);
      const start=parsePacificDateTime(event.dateStart), end=parsePacificDateTime(event.dateEnd);
      const next=parsePacificDateTime(day+"T"+input.time);
      if(!day || !start || !end || !next || start<=Date.now() || next<=Date.now() ||
        next>=end || isMultiDayFestival(event.dateStart,event.dateEnd))
        throw new Problem(422,"Choose a future Pacific start before the end of each single-night show.");
      if(start===next) return [];
      return [{id:event.id,title:event.title,venue:event.venueName,day,start,end,next,updated:event.updatedAt}];
    });
    if(!dates.length) throw new Problem(422,"Choose a different start time.");
    const audience=new Map<number,typeof dates>();
    const roster=db.prepare(`SELECT DISTINCT user_id AS id FROM attendances
      WHERE event_id=? AND is_active=1 AND user_id IS NOT NULL AND user_id<>?
      AND (expires_at IS NULL OR julianday(expires_at)>julianday('now')) ORDER BY user_id`);
    const agreements=exists("gig_agreements") && exists("event_gig_links")
      ? db.prepare(`SELECT a.id,a.version FROM event_gig_links l JOIN gig_agreements a ON a.gig_id=l.gig_id
          WHERE l.event_id=? AND l.occurrence=? AND a.active IS NOT NULL ORDER BY a.id`)
      : null;
    const bookings:unknown[]=[];
    for(const date of dates){
      if(agreements) bookings.push(...agreements.all(date.id,date.day));
      for(const {id} of roster.all(date.id,actor) as {id:number}[]) {
        const user=storage.getUserById(id);
        if(user?.status!=="active" || user.calmMode || !storage.getNotificationPrefs(id).my_events ||
            storage.isMemberInteractionBlocked(actor,id)) continue;
        if(!audience.has(id)) audience.set(id,[]);
        audience.get(id)!.push(date);
      }
    }
    // Count a person only if their private Inbox can actually receive the notice.
    // The Guide account is also the sender for other service messages.
    const sender=audience.size ? storage.resolveGuideAdminUser() : undefined;
    if(audience.size && !sender) throw new Problem(503,"Inbox delivery is unavailable. No times changed.");
    if(sender) {
      for(const id of audience.keys()){
        if(id===sender.id || storage.isMemberInteractionBlocked(sender.id,id)) audience.delete(id);
      }
    }
    // The browser receives counts and dates, never an attendee list or agreement terms.
    // A linked date already at the target time might disappear between review
    // and publication. Bind even those unchanged links to the preview.
    const revisions=scoped.map(e=>[e.id,e.dateStart,e.dateEnd,e.updatedAt]);
    const shape=[series?.key,revisions,dates,bookings,Array.from(audience,([id,rows])=>[id,rows.map(row=>row.id)])];
    const fingerprint=createHash("sha256").update(JSON.stringify(shape)).digest("hex");
    return {audience,sender,fingerprint,impact:{scope:input.scope,dates:dates.map(({updated,...date})=>date),
      attendees:audience.size,bookings:bookings.length}};
  }

  const guard:RequestHandler=(req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const actor=req.session.userId!,id=Number(req.params.eventId);
    if(!Number.isSafeInteger(id) || id<=0 || storage.getUserById(actor)?.status!=="active" ||
      (req.method!=="GET" && !sameOrigin(req))) return res.status(403).json({error:unauthorized().message});
    const event=storage.getEvent(id);
    if(!permitted(event,actor)) return res.status(403).json({error:unauthorized().message});
    res.locals.show=event;
    next();
  };
  app.get(path,auth,guard,(req,res)=>{
    const show=res.locals.show as Event;
    res.json({dateStart:show.dateStart,dateEnd:show.dateEnd,
      future:!!linked(show,req.session.userId!),multiDay:isMultiDayFestival(show.dateStart,show.dateEnd)});
  });
  app.post(path+"/preview",auth,guard,(req,res)=>{
    const parsed=change.safeParse(req.body);
    if(!parsed.success) return res.status(400).json({error:"Check the time and date selection."});
    const actor=req.session.userId!,show=res.locals.show as Event;
    try{
      const {fingerprint,impact}=review(show,actor,parsed.data);
      const token=randomUUID();
      db.prepare("DELETE FROM host_time_previews WHERE created<?").run(Date.now()-86_400_000);
      db.prepare(`INSERT INTO host_time_previews(token,actor,event_id,scope,time,fingerprint,created)
        VALUES (?,?,?,?,?,?,?)`).run(token,actor,show.id,parsed.data.scope,parsed.data.time,fingerprint,Date.now());
      res.json({token,...impact});
    }catch(error){
      if(error instanceof Problem) return res.status(error.status).json({error:error.message});
      throw error;
    }
  });
  const publish=db.transaction((actor:number,id:number,token:string)=>{
    const row=db.prepare("SELECT * FROM host_time_previews WHERE token=? AND actor=? AND event_id=?")
      .get(token,actor,id) as Receipt|undefined;
    if(!row || row.created<Date.now()-86_400_000) throw stale();
    const base=storage.getEvent(id);
    if(!permitted(base,actor)) throw unauthorized();
    if(row.receipt) return JSON.parse(row.receipt);
    if(row.created<Date.now()-10*60_000) throw stale();
    const {fingerprint,audience,sender,impact}=review(base,actor,row);
    if(fingerprint!==row.fingerprint) throw stale();
    for(const date of impact.dates){
      const updated=storage.updateEvent(date.id,{dateStart:new Date(date.next).toISOString()},
        {source:"human",actor:"host:"+actor,reason:"Reviewed "+row.scope+" show start time"});
      if(!updated || parsePacificDateTime(updated.dateStart)!==date.next) throw stale();
    }
    // Store notices atomically. No device sends, and no recipient, booking or
    // private RSVP details exposed to the host or to other attendees.
    for(const [recipient,dates] of audience){
      const first=dates[0];
      const body=dates.map(d=>d.title+" · "+dayLabel.format(d.next)+" at "+clock.format(d.next)+" Pacific").join("\n");
      storage.sendMessage(sender!.id,recipient,"Show time updated",body,{
        threadId:"event-time-"+randomUUID(),contextType:"HOST_UPDATE",contextId:first.id,
        contextLabel:first.title,deferPush:true,
      });
    }
    db.prepare("UPDATE host_time_previews SET receipt=? WHERE token=?").run(JSON.stringify(impact),token);
    return impact;
  });
  app.post(path+"/publish",auth,guard,(req,res)=>{
    const body=z.object({token:z.string().uuid()}).strict().safeParse(req.body);
    if(!body.success) return res.status(400).json({error:"Review the dates before publishing."});
    try {res.json(publish.immediate(req.session.userId!,Number(req.params.eventId),body.data.token));}
    catch(error){
      if(error instanceof Problem && error.status===422) return res.status(409).json({error:stale().message});
      if(error instanceof Problem) return res.status(error.status).json({error:error.message});
      res.status(503).json({error:"The update couldn’t be saved. No times changed. Try again."});
    }
  });
}
