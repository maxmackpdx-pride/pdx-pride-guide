import test, {type TestContext} from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import Database from "better-sqlite3";
import express from "express";
import { chatRooms, chatRestriction, ensureChatModeration, isActiveCityModerator, moderateChat, recordChatActivity } from "./chatModeration";
import { registerCityChat } from "./zaydarkCityChat";

const start = Date.parse("2026-01-31T12:00:00Z");
const hour = 3_600_000;
const day = 24 * hour;
const claim = {action:"claim"};
function fixture(t: TestContext) {
  const db = new Database(":memory:");
  t.after(()=>db.close());
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,display_name TEXT,status TEXT,shadow_banned INTEGER DEFAULT 0);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE attendances(event_id INTEGER,user_id INTEGER,is_anonymous INTEGER,visibility TEXT);
    CREATE TABLE beach_chat_messages(id INTEGER PRIMARY KEY,beach_id TEXT,user_id INTEGER,body TEXT,is_anonymous INTEGER);
    CREATE TABLE event_chat_messages(id INTEGER PRIMARY KEY,event_id INTEGER,user_id INTEGER,body TEXT,is_anonymous INTEGER,identity_recorded INTEGER DEFAULT 0);
    INSERT INTO event_chat_messages(id,event_id,user_id,body,is_anonymous) VALUES (89,11,3,'hidden identity',1),(90,12,2,'other room',0);
    CREATE TABLE roster_chat_messages(id INTEGER PRIMARY KEY,kind TEXT,ref INTEGER,room TEXT,user_id INTEGER,body TEXT);
    INSERT INTO roster_chat_messages VALUES (1,'events',11,'team',3,'staff'),(2,'events',11,'combined',2,'promoters');`);
  for(let i=1;i<=9;i++) db.prepare("INSERT INTO users VALUES(?,?,?,'active',0)").run(i,"m"+i,"Test "+i);
  ensureChatModeration(db);
  const members = new Set([1,2,3,4,5,6,7,8,9]);
  const scope = (room=chatRooms.event(11))=>({room,member:(id:number)=>members.has(id),blocked:()=>false});
  return {db,scope,members};
}

test("First claims seat two moderators per room, four for City. One calendar month lapses, then 30 days from the lapse.", t=>{
  const {db,scope}=fixture(t);
  for (const room of [chatRooms.event(11),chatRooms.community("one"),chatRooms.staff("places",1,"team"),chatRooms.outz("abc"),chatRooms.beach("abc"),chatRooms.city()]) {
    const access=scope(room), max=room.key==="city"?4:2;
    for(let i=1;i<=max;i++) assert.equal(moderateChat(db,access,i,claim,start).seats.length,i);
    assert.throws(()=>moderateChat(db,access,1,claim,start),/unavailable/);
    assert.throws(()=>moderateChat(db,access,5,claim,start),/unavailable/);
  }
  const city=scope(chatRooms.city());
  const expiry=start+28*day;
  recordChatActivity(db, city.room, 2, start+day);
  assert.equal(isActiveCityModerator(db,1,expiry-1),true);
  assert.equal(isActiveCityModerator(db,1,expiry),false);
  assert.equal(isActiveCityModerator(db,2,expiry),true);
  recordChatActivity(db,city.room,1,expiry+day);
  const late=moderateChat(db,city,1,undefined,expiry+day);
  assert.equal(late.cooldown,expiry+30*day);
  assert.equal(late.moderator,false);
  assert.throws(()=>moderateChat(db,city,1,claim,expiry+30*day-1),/cannot claim/);
  assert.equal(moderateChat(db,city,1,claim,expiry+30*day).moderator,true);
});

test("Impeachment counts four distinct members in a rolling 36 hours and cannot follow a new tenure", t=>{
  const {db,scope,members}=fixture(t);
  const chat=scope(chatRooms.city());
  const seat=moderateChat(db,chat,1,claim,start).seats[0].id;
  const vote={action:"vote",seat};
  assert.throws(()=>moderateChat(db,chat,1,vote,start),/another/);
  assert.throws(()=>moderateChat(db,scope(),2,vote,start),/another/);
  moderateChat(db,chat,2,vote,start);
  assert.equal(moderateChat(db,chat,2,vote,start+hour).seats[0].votes,1);
  moderateChat(db,chat,3,vote,start+35*hour);
  moderateChat(db,chat,4,vote,start+36*hour);
  const now=start+36*hour+1;
  assert.equal(moderateChat(db,chat,5,vote,now).seats[0].votes,3);
  members.delete(6);
  assert.throws(()=>moderateChat(db,chat,6,vote,now),/unavailable/);
  members.delete(3);
  assert.equal(moderateChat(db,chat,7,vote,now).seats[0].votes,3);
  assert.equal(moderateChat(db,chat,8,vote,now).seats.length,0);
  assert.equal(isActiveCityModerator(db,1,now),false);
  assert.throws(()=>moderateChat(db,chat,1,claim,now+30*day-1),/cannot claim/);
  const next=moderateChat(db,chat,1,claim,now+30*day);
  assert.notEqual(next.seats[0].id,seat);
  assert.throws(()=>moderateChat(db,chat,2,vote,now+30*day),/another/);
  assert.equal(moderateChat(db,chat,2,undefined,now+30*day).seats[0].votes,0);
});

test("Moderation by message id protects anonymous authors, admits no cross-room actions or privilege escalation", t=>{
  const {db,scope,members}=fixture(t);
  const chat=scope();
  moderateChat(db,chat,1,claim);
  const pin={action:"pin",message:89};
  assert.throws(()=>moderateChat(db,chat,2,pin),/Only moderators/);
  assert.throws(()=>moderateChat(db,chat,1,{action:"pin",message:90}),/unavailable/);
  assert.deepEqual(moderateChat(db,chat,1,pin).pinned,{id:89,body:"hidden identity"});
  assert.equal(moderateChat(db,{...chat,blocked:()=>true},4).pinned,null);
  const muted=moderateChat(db,chat,1,{action:"mute",message:89});
  assert.deepEqual(muted.restrictions,[{id:1,name:"Anonymous",action:"mute"}]);
  assert.equal(moderateChat(db,chat,3).muted,true);
  assert.throws(()=>moderateChat(db,chat,3,claim),/cannot claim/);
  const removed=moderateChat(db,chat,1,{action:"remove",message:89});
  assert.throws(()=>moderateChat(db,chat,3),/unavailable/);
  assert.equal(chatRestriction(db,chatRooms.event(12),3),undefined);
  assert.equal(chatRestriction(db,chatRooms.staff("events",11,"team"),3),undefined);
  assert.equal(moderateChat(db,chat,1,{action:"delete",message:89}).pinned,null);
  assert.throws(()=>moderateChat(db,chat,1,pin),/unavailable/);
  moderateChat(db,chat,1,{action:"restore",restriction:removed.restrictions[0].id});
  assert.equal(moderateChat(db,chat,3).muted,false);
  assert.equal(db.prepare("SELECT status FROM users WHERE id=3").pluck().get(),"active");
  const team=scope(chatRooms.staff("events",11,"team"));
  moderateChat(db,team,1,claim);
  assert.equal(moderateChat(db,team,1,{action:"pin",message:1}).pinned?.body,"staff");
  assert.throws(()=>moderateChat(db,team,1,{action:"pin",message:2}),/unavailable/);
  members.delete(1);
  assert.throws(()=>moderateChat(db,team,1,{action:"delete",message:1}),/unavailable/);
  assert.equal(moderateChat(db,team,2).seats.length,0);
});

test("City uses the same account, consent and origin gates, honors mute, removal and hidden messages over HTTP",async t=>{
  const {db}=fixture(t);
  const app=express();
  app.use(express.json());
  app.use((req,res,next)=>{req.session={userId:Number(req.get("member"))} as typeof req.session;next();});
  registerCityChat(app,db,async req=>!!req.session.userId && req.get("consent")==="yes",req=>req.get("origin")==="http://local.test");
  db.exec("INSERT INTO zaydark_aliases(user_id,alias) SELECT id,'@Fox'||id FROM users");
  const server=app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  t.after(()=>server.close());
  const path="http://127.0.0.1:"+(server.address() as AddressInfo).port+"/api/maps/v1/zaydark/city-chat";
  const call=(user:number,room:string,body?:object,consent="yes",origin="http://local.test")=>fetch(path+room,{
    method:body?"POST":"GET",headers:{member:String(user),consent,origin,"Content-Type":"application/json"},body:JSON.stringify(body),
  });
  const mod="/moderation";
  const send={body:"Hello there",requestId:"test-request-id-0001"};
  assert.equal((await call(1,mod,claim,"no")).status,403);
  assert.equal((await call(1,mod,claim,"yes","http://elsewhere.test")).status,403);
  const seats=await Promise.all([1,2,3,4,5].map(u=>call(u,mod,claim)));
  assert.equal(seats.filter(r=>r.ok).length,4);
  const first=seats.findIndex(r=>r.ok)+1;
  const posted=await call(6,"",send);
  assert.equal(posted.status,201);
  const {id}=await posted.json();
  const feed = await (await call(7,"")).json();
  assert.equal(feed.length,1);
  assert.equal(feed[0].name,"@Fox6");
  assert.equal(feed[0].id,id);
  assert.equal(feed[0].body,send.body);
  assert.equal((await call(first,mod,{action:"mute",message:id})).status,200);
  assert.equal((await call(6,"",send)).status,403);
  assert.equal((await call(6,"")).status,200);
  assert.equal((await call(first,mod,{action:"remove",message:id})).status,200);
  assert.equal((await call(6,"")).status,403);
  assert.equal((await call(first,mod,{action:"delete",message:id})).status,200);
  assert.deepEqual(await (await call(7,"")).json(),[]);
});

test("Production Eventz and Outzide storage enforce restrictions on reads, sends, room rows and pushes",async t=>{
  process.env.DATABASE_PATH=":memory:";
  const {sqlite:db,storage,eventChatAccess}=await import("./storage");
  const outz=await import("./outzSocial");
  const {pacificTodayDate}=await import("@shared/riverBrats");
  const user=(username:string)=>storage.createUser({username,email:username+"@fixture.invalid",passwordHash:"disabled"});
  const host=user("chatmodhost"), guest=user("chatmodguest");
  const date=new Date().toISOString();
  const submission=storage.createSubmission({type:"NEW_EVENT",title:"Moderated fixture",description:"Fixture",venueName:"Fixture Hall",
    dateStart:date,dateEnd:date,submitterName:host.username,submitterEmail:host.email});
  const id=storage.approveSubmission(submission.id,"fixture")!.eventId!;
  storage.upsertAttendance(id,guest,"","anonymous");
  const chat={room:chatRooms.event(id),member:(u:number)=>eventChatAccess(id,u).open,blocked:()=>false};
  moderateChat(db,chat,host.id,claim);
  const post=storage.postEventChatMessage(id,guest.id,"Private name");
  assert.equal(db.prepare("SELECT is_anonymous FROM event_chat_messages WHERE id=?").pluck().get(post.id),1);
  assert.equal(storage.getEventChatMessages(id,host.id).messages[0].userId,null);
  // A previously mis-stamped message must not expose a still-anonymous attendee either.
  db.prepare("UPDATE event_chat_messages SET is_anonymous=0 WHERE id=?").run(post.id);
  assert.equal(storage.getEventChatMessages(id,host.id).messages[0].userId,null);
  db.prepare("INSERT INTO member_blocks(blocker_user_id,blocked_user_id,created_at) VALUES(?,?,?)").run(guest.id,host.id,date);
  assert.deepEqual(storage.getEventChatMessages(id,host.id).messages,[]);
  db.prepare("DELETE FROM member_blocks WHERE blocker_user_id=? AND blocked_user_id=?").run(guest.id,host.id);
  const removed=moderateChat(db,chat,host.id,{action:"remove",message:post.id});
  assert.equal(removed.restrictions[0].name,"Anonymous");
  assert.equal(storage.getEventChatMessages(id,guest.id).chatOpen,false);
  assert.equal(storage.getMyGroupChats(guest.id).some(row=>row.kind==="EVENT" && row.id===id),false);
  assert.throws(()=>storage.postEventChatMessage(id,guest.id,"unavailable"));
  moderateChat(db,chat,host.id,{action:"delete",message:post.id});
  assert.equal(storage.getEventChatMessages(id,host.id).messages.length,0);
  const ended=new Date(Date.now()-4*hour-1).toISOString();
  db.prepare("UPDATE events SET date_start=?,date_end=? WHERE id=?").run(ended,ended,id);
  assert.equal(eventChatAccess(id,host.id).open,false);
  assert.throws(()=>moderateChat(db,chat,host.id),/unavailable/);
  const today=pacificTodayDate(),place="fixture",beach="rooster-rock";
  for(const userId of [host.id,guest.id]) {
    const visit={userId,arrivalHour:11,departHour:16,note:null,isAnonymous:false,calendarDate:today};
    outz.upsertOutzCheckin({...visit,placeId:place});
    storage.upsertBeachCheckin({...visit,beachId:beach});
  }
  const placeRoom={room:chatRooms.outz(place),member:(u:number)=>outz.getOutzChatDatesForUser(place,u).length>0,blocked:()=>false};
  const beachRoom={room:chatRooms.beach(beach),member:(u:number)=>storage.getBeachChatDatesForUser(beach,u).length>0,blocked:()=>false};
  moderateChat(db,placeRoom,host.id,claim);
  moderateChat(db,beachRoom,host.id,claim);
  const placePost=outz.postOutzChatMessage(place,today,guest.id,"Place visit");
  moderateChat(db,placeRoom,host.id,{action:"remove",message:placePost.id});
  assert.equal(outz.getOutzChatMessages(place,guest.id).chatOpen,false);
  assert.throws(()=>outz.postOutzChatMessage(place,today,guest.id,"Cannot send"));
  assert.deepEqual(outz.getOutzChatPushRecipients(place,host.id),[]);
  moderateChat(db,placeRoom,host.id,{action:"delete",message:placePost.id});
  assert.deepEqual(outz.getOutzChatMessages(place,host.id).messages,[]);
  const beachPost=storage.postBeachChatMessage(beach,today,guest.id,"Beach visit");
  moderateChat(db,beachRoom,host.id,{action:"mute",message:beachPost.id});
  assert.throws(()=>storage.postBeachChatMessage(beach,today,guest.id,"Cannot send"));
  assert.equal(storage.getBeachChatMessages(beach,today,guest.id).chatOpen,true);
  moderateChat(db,beachRoom,host.id,{action:"delete",message:beachPost.id});
  assert.deepEqual(storage.getBeachChatMessages(beach,today,host.id).messages,[]);
  const self=storage.postBeachChatMessage(beach,today,host.id,"self");
  assert.throws(()=>moderateChat(db,beachRoom,host.id,{action:"remove",message:self.id}),/member vote/);
});

test("Polling and unchanged actions never extend a moderator's term",t=>{
  const {db,scope}=fixture(t);
  const chat=scope();
  moderateChat(db,chat,1,claim,start);
  const pin={action:"pin",message:89}, mute={action:"mute",message:89};
  moderateChat(db,chat,1,pin,start);
  moderateChat(db,chat,1,mute,start);
  const later=start+10*day;
  moderateChat(db,chat,1,undefined,later);
  assert.throws(()=>moderateChat(db,chat,1,{action:"unpin",message:90},later),/no longer pinned/);
  assert.throws(()=>moderateChat(db,chat,1,pin,later),/already pinned/);
  assert.throws(()=>moderateChat(db,chat,1,mute,later),/already restricted/);
  assert.equal(moderateChat(db,chat,1,undefined,start+28*day).moderator,false);
});
