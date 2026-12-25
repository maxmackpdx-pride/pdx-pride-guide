import type {Database} from "better-sqlite3";
import {z} from "zod";
import type {CommunityMeetup} from "@shared/community";
import {moderateFields, moderationMessage} from "@shared/contentModeration";
import {pacificCalendarDate, parsePacificDateTime} from "@shared/missedConnections";
import {expandMultiDayEvents} from "@shared/multiDayEvents";
import {canSharePublicEvent} from "@shared/publicEventVisibility";
import type {Event} from "@shared/schema";
import {isEventLocationWithheld} from "./venueCoordinates";

// One immutable board post per change. All reads, including Hub, recheck the
// underlying occurrence before releasing the landmark. No attendee projections.
export function ensureCommunityMeetups(db:Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS community_meetup_updates (
    post_id INTEGER PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,
    community_id TEXT NOT NULL, event_id INTEGER NOT NULL, date_start TEXT NOT NULL,
    meeting_point TEXT NOT NULL, arrival_cue TEXT NOT NULL, request_id TEXT UNIQUE NOT NULL
  );
  CREATE INDEX IF NOT EXISTS community_meetup_occurrence
    ON community_meetup_updates(community_id,event_id,date_start,post_id DESC);`);
}

const input = z.object({
  dateStart:z.string().min(10).max(40), requestId:z.string().uuid(),
  previousUpdate:z.string().datetime().nullable(),
  meetingPoint:z.string().trim().min(1).max(120), arrivalCue:z.string().trim().min(1).max(240),
}).strict();
type LoadEvent=(id:number)=>Event|undefined;
type Update=CommunityMeetup & {communityId:string; authorId:number; requestId:string; status:string};
const select=`SELECT n.post_id postId,n.community_id communityId,n.event_id eventId,n.date_start dateStart,
  n.meeting_point meetingPoint,n.arrival_cue arrivalCue,n.request_id requestId,p.user_id authorId,p.status,
  COALESCE(NULLIF(TRIM(u.display_name),''),u.username) authorName,p.created_at updatedAt
  FROM community_meetup_updates n JOIN community_posts p ON p.id=n.post_id AND p.community_id=n.community_id
  LEFT JOIN users u ON u.id=p.user_id`;
const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',weekday:'long',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});

export function meetupLink(slug:string,notice:CommunityMeetup) {
  return "/b?drawer=scenez&community="+encodeURIComponent(slug)+"&meetup="+notice.eventId+"&date="+pacificCalendarDate(notice.dateStart);
}
export function meetupBody(notice:Pick<CommunityMeetup,"dateStart"|"meetingPoint"|"arrivalCue">) {
  return [clock.format(parsePacificDateTime(notice.dateStart)!),notice.meetingPoint,notice.arrivalCue].join(" · ");
}
function occurrence(load:LoadEvent,eventId:number,dateStart:string) {
  const event=load(eventId);
  if(!event || !canSharePublicEvent(event) || isEventLocationWithheld(event)) return;
  const row=expandMultiDayEvents([event]).find(e=>e.dateStart===dateStart);
  if(!row || parsePacificDateTime(row.dateStart)==null || (parsePacificDateTime(row.dateEnd)||0)<=Date.now()) return;
  return row;
}
function isOrganizer(db:Database,id:string,userId:number) {
  return !!db.prepare(`SELECT 1 FROM community_memberships m JOIN users u ON u.id=m.user_id
    WHERE m.community_id=? AND m.user_id=? AND m.status='active' AND m.role IN ('owner','moderator')
      AND u.status='active' AND COALESCE(u.shadow_banned,0)=0`).get(id,userId);
}
function linked(db:Database,id:string,eventId:number,trusted=false) {
  // A manually added 'related' link can describe where a club is gathering.
  // It cannot publish instructions on someone else's public Eventz card.
  return !!db.prepare(`SELECT 1 FROM community_relationships r JOIN communities c ON c.id=r.community_id
    WHERE r.community_id=? AND r.target_type='event' AND r.target_id=?
    AND (?=0 OR (r.relationship_type='qsearch' AND c.visibility='public'))`).get(id,String(eventId),Number(trusted));
}
function current(db:Database,community:string,eventId:number,dateStart:string) {
  return db.prepare(select+` WHERE n.community_id=? AND n.event_id=? AND n.date_start=? AND p.status='published'
    ORDER BY n.post_id DESC LIMIT 1`).get(community,eventId,dateStart) as Update|undefined;
}
function project(db:Database,n:Update|undefined,viewer?:number):CommunityMeetup|null {
  if(!n || n.status!=="published" || !isOrganizer(db,n.communityId,n.authorId))return null;
  if(viewer && db.prepare(`SELECT 1 FROM member_blocks WHERE
    (blocker_user_id=? AND blocked_user_id=?) OR (blocked_user_id=? AND blocker_user_id=?)`)
      .get(viewer,n.authorId,viewer,n.authorId))return null;
  const {postId,eventId,dateStart,meetingPoint,arrivalCue,authorName,updatedAt}=n;
  return {postId,eventId,dateStart,meetingPoint,arrivalCue,authorName,updatedAt};
}

// Undefined means an ordinary community post. Null means withhold this notice.
export function meetupForPost(db:Database,load:LoadEvent,postId:number,viewer?:number) {
  const row=db.prepare(select+" WHERE n.post_id=?").get(postId) as Update|undefined;
  if(!row)return undefined;
  if(!linked(db,row.communityId,row.eventId)||!occurrence(load,row.eventId,row.dateStart))return null;
  return project(db,row,viewer);
}
export function meetupForOccurrence(db:Database,community:string,event:Event,viewer?:number,trusted=false) {
  if(!canSharePublicEvent(event) || isEventLocationWithheld(event) || !linked(db,community,event.id,trusted) ||
    !pacificCalendarDate(event.dateStart) || (parsePacificDateTime(event.dateEnd)||0)<=Date.now())return null;
  return project(db,current(db,community,event.id,event.dateStart),viewer);
}
export function canPostMeetup(db:Database,community:string,viewer?:number) {
  return !!viewer && isOrganizer(db,community,viewer);
}

export function postMeetup(db:Database,load:LoadEvent,community:string,eventId:number,actor:number,body:unknown) {
  const fail=(status:number,error:string)=>({status,body:{error}});
  const stale=()=>fail(409,"The meetup changed. Reopen the club to see the latest details.");
  const parsed=input.safeParse(body);
  if(!parsed.success || !Number.isSafeInteger(eventId) || eventId<1)return fail(400,"Add a public meeting point and an arrival cue for this meetup.");
  const {meetingPoint,arrivalCue,dateStart,requestId,previousUpdate}=parsed.data;
  const moderation=moderateFields({meetingPoint,arrivalCue});
  if(moderation.verdict!=="ALLOW")return fail(400,moderationMessage(moderation.reasons[0]?.category||"OTHER"));

  return db.transaction(()=>{
    // No permission cached in the displayed form or in a prior success receipt.
    if(!isOrganizer(db,community,actor))return fail(403,"Only current club organizers can post this update.");
    if(!linked(db,community,eventId))return fail(404,"This meetup is no longer linked to the club.");
    const row=occurrence(load,eventId,dateStart);
    if(!row)return stale();
    const prior=current(db,community,eventId,dateStart);
    const visible=project(db,prior,actor);
    const used=db.prepare("SELECT post_id postId FROM community_meetup_updates WHERE request_id=?").get(requestId) as {postId:number}|undefined;
    if(used && (used.postId!==visible?.postId || prior?.authorId!==actor))return stale();
    // Two organizers reporting the same landmark must not notify the club twice.
    if(visible && visible.meetingPoint===meetingPoint && visible.arrivalCue===arrivalCue){
      return {status:200,body:visible};
    }
    if(used || (visible?.updatedAt??null)!==previousUpdate)return stale();
    if(prior && !visible && isOrganizer(db,community,prior.authorId))return stale();
    const recent=db.prepare(`SELECT COUNT(*) n FROM community_posts WHERE community_id=? AND user_id=?
      AND datetime(created_at)>=datetime('now','-1 hour')`).get(community,actor) as {n:number};
    if(recent.n>=12)return fail(429,"Posting limit reached. Try again later.");
    const stamp=new Date(Math.max(Date.now(),prior ? Date.parse(prior.updatedAt)+1 : 0)).toISOString();
    // Supersede rather than rewrite an earlier author's words or transfer their identity.
    if(prior)db.prepare("UPDATE community_posts SET status='superseded' WHERE id=?").run(prior.postId);
    const postId=Number(db.prepare(`INSERT INTO community_posts(community_id,user_id,title,body,created_at,updated_at)
      VALUES (?,?,?,'Club meetup updated.',?,?)`).run(community,actor,row.title,stamp,stamp).lastInsertRowid);
    db.prepare(`INSERT INTO community_meetup_updates(post_id,community_id,event_id,date_start,meeting_point,arrival_cue,request_id)
      VALUES(?,?,?,?,?,?,?)`).run(postId,community,eventId,dateStart,meetingPoint,arrivalCue,requestId);
    db.prepare(`INSERT INTO community_moderation_audit(community_id,actor_user_id,action,target_type,target_id,created_at)
      VALUES (?,?,'meetup_updated','post',?,?)`).run(community,actor,String(postId),stamp);
    return {status:201,body:project(db,current(db,community,eventId,dateStart),actor)!};
  }).immediate();
}
