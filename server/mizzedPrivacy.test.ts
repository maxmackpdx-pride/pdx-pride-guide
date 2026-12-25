import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import { ensureMizzedPrivacy } from "./mizzedPrivacy";
import { getTuckerHostedArchiveRows, tuckerHostedArchiveAsEvent } from "../shared/tuckerHostedArchive";
import { generalSpottedClosesAt, isMissedConnectionPostable } from "../shared/missedConnections";

const day = 86_400_000;
test("the listing lifetime belongs to the post, not the event", () => {
  const now = Date.parse("2026-12-13T08:00:00Z");
  const end = new Date(now - 7 * day).toISOString();
  assert.equal(isMissedConnectionPostable(end, end, {now: now - 1}).ok, true);
  assert.equal(isMissedConnectionPostable(end, end, {now}).ok, false);
  assert.equal(Date.parse(generalSpottedClosesAt(now)), now + 30 * day);
});

test("Mizzed privacy and lifecycle through real HTTP sessions", async t => {
  const tmp = mkdtempSync(path.join(tmpdir(), "mizzed-"));
  process.env.DATABASE_PATH = path.join(tmp, "data.db");
  process.env.LOCAL_PREVIEW = "1";
  process.env.DISABLE_MAP_BACKFILL = "1";
  process.env.NODE_ENV = "test";
  copyFileSync("data.db", process.env.DATABASE_PATH);
  const { storage, sqlite } = await import("./storage");
  const { registerRoutes } = await import("./routes");
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  t.after(async () => {
    if (server.listening) await new Promise<void>(done => server.close(() => done()));
    sqlite.close();
    rmSync(tmp, {recursive: true, force: true});
  });
  registerRoutes(server, app);
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const jars = new Map<number,string>();
  async function call(user: number, method: string, url: string, data?: unknown, status=200) {
    const r = await fetch(origin + url, {method, headers: {
      "Content-Type":"application/json", Cookie: jars.get(user) || "",
    }, body: data ? JSON.stringify(data):undefined});
    const session = r.headers.getSetCookie().find(c=>c.startsWith("connect.sid="));
    if (session) jars.set(user, session.split(";")[0]);
    if (url.endsWith("/replies") && r.ok) {
      assert.match(r.headers.get("cache-control") || "", /no-store/);
      assert.match(r.headers.get("vary") || "", /Cookie/i);
    }
    const result = await r.json().catch(()=>null);
    assert.equal(r.status, status, method+" "+url+" "+JSON.stringify(result).slice(0,180));
    return result;
  }
  async function account() {
    const username = "member" + randomBytes(5).toString("hex");
    const password = randomBytes(12).toString("hex");
    const member = storage.createUser({username,email: username+"@example.invalid", passwordHash:password});
    sqlite.prepare("UPDATE users SET display_name=?, photo_url=?, avatar_choice=4,avatar_ring='progress' WHERE id=?")
      .run("private-"+username, "/private-photo-"+username, member.id);
    await call(member.id,"POST","/api/auth/login",{email: username,password});
    return member;
  }
  const poster = await account(), replier = await account(), stranger = await account();
  const a = poster.id, b = replier.id, c = stranger.id;
  const board = "/api/missed-connections";
  const note = await call(a,"POST",board,{title:"Green scarf",body:"We met by the window",scope:"board"});
  const url = board + "/" + note.id;
  await call(a,"GET",board+"/invalid-id",undefined,404);
  await call(b,"POST",url+"/reply",{body:"x".repeat(501)},400);
  const previews = url + "/replies";
  assert.deepEqual(await call(a, "GET", previews), []);
  await call(0, "GET", previews, undefined, 401);
  await call(b, "GET", previews, undefined, 404);
  await call(a, "POST", url + "/reply", {body:"My own post"}, 400);
  await call(b, "POST", url + "/reply", {body:"Wrong audience", toUserId:c}, 400);
  await call(b, "POST", url + "/reply", {body:"Bad key", requestId:"not-a-uuid"}, 400);
  const draft = { body:"Was that me?", requestId:randomUUID() };
  const initial = await call(b, "POST",url+"/reply",draft);
  assert.deepEqual(await call(b, "POST",url+"/reply",draft), initial);
  await call(b, "POST",url+"/reply",{...draft,body:"Edited after send"},409);
  assert.equal(initial.contextId,note.id);
  assert.equal(initial.contextLabel,note.title);
  assert.equal(initial.body,draft.body);
  assert.deepEqual(await call(a, "GET", previews), [{
    threadId: initial.threadId, body:draft.body, createdAt:initial.createdAt, isRead:false,
  }]);
  for (const viewer of [b,c]) await call(viewer, "GET", previews, undefined, 404);
  const publicReplies = "/api/content/SPOTTED/" + note.id + "/replies";
  for (const viewer of [0,a,b,c]) {
    const generic = await call(viewer, "GET", publicReplies);
    assert.equal(generic.count,0);
    assert.deepEqual(generic.replies,[]);
    assert.equal(generic.mode,"native");
    const href=new URL(generic.nativeHref,origin);
    assert.equal(href.searchParams.get("drawer"),viewer ? "hub" : "mizzed");
    assert.equal(href.searchParams.get("post"),"mizzed:"+note.id);
    assert.ok(!JSON.stringify([generic,await call(viewer,"GET",url)]).includes(draft.body));
  }
  await call(b,"POST",publicReplies,{body:"Public comment"},400);
  assert.match(initial.threadId,/^mc_[a-f0-9-]{36}$/);
  const route = "/api/messages/thread/"+initial.threadId;
  function masked(response: unknown) {
    const text = JSON.stringify(response);
    assert.doesNotMatch(text, /"(?:from|to|poster|replier)?_?user_?id"|"[^"]*(?:avatar|photo|ring)[^"]*"\s*:/i);
    assert.ok(!text.includes(poster.username) && !text.includes(replier.username));
    assert.doesNotMatch(text,/thread_\d+_\d+_\d+/);
  }
  masked(initial);
  const followup = await call(a,"POST",route+"/reply",{body:"What color?"});
  masked(followup);
  assert.equal((await call(a,"GET",previews))[0].body,draft.body);
  for (const viewer of [a,b]) {
    for (const folder of ["inbox","sent"]) masked(await call(viewer,"GET","/api/messages/"+folder));
    const view = await call(viewer,"GET",route);
    masked(view);
    assert.deepEqual(view.messages.map((m:any)=>m.self), [b===viewer,a===viewer]);
    assert.equal(view.reveal.bothRevealed,false);
    assert.equal(view.peer,undefined);
  }
  async function denied(viewer:number, thread:string) {
    await call(viewer,"GET",thread,undefined,404);
    await call(viewer,"POST",thread+"/share-name",{name:"Ignore"},404);
    await call(viewer,"POST",thread+"/reveal",{},404);
    await call(viewer,"POST",thread+"/reply",{body:"Ignore"},404);
    await call(viewer,"POST",thread+"/typing",{active:true},404);
    await call(viewer,"GET",thread+"/typing",undefined,404);
    await call(viewer,"PUT","/api/messages/"+initial.id+"/read",{},404);
    await call(viewer,"POST","/api/messages/"+initial.id+"/reactions",{emoji:"heart"},404);
  }
  await denied(c,route);
  await call(a,"POST",route+"/reveal",{},409);
  await call(a,"POST",route+"/share-name",{name:"  "},400);
  await call(a,"POST",route+"/share-name",{name:"Sky"});
  await call(a,"POST",route+"/share-name",{name:"Changed"});
  const oneName = await call(b,"GET",route);
  masked(oneName);
  assert.equal(oneName.reveal.peerName,"Sky");
  assert.equal(oneName.reveal.myName,null);
  assert.equal((await call(b,"GET","/api/messages/inbox"))[0].from_display_name,"Sky");
  await call(a,"POST",route+"/reveal",{},409);
  await call(b,"POST",route+"/share-name",{name:"Rio"});
  await call(b,"POST",route+"/reveal",{});
  for(const viewer of [a,b]){
    const view = await call(viewer,"GET",route);
    masked(view);
    assert.equal(view.reveal.bothRevealed,false);
    assert.equal(view.peer,undefined);
  }
  await call(a,"POST",route+"/reveal",{});
  for(const viewer of [a,b]){
    const view = await call(viewer,"GET",route);
    assert.equal(view.reveal.bothRevealed,true);
    assert.equal(view.peer.username,viewer===a ? replier.username : poster.username);
    assert.ok(view.peer.photoUrl.includes("private-photo-"));
  }
  await denied(c,route);
  const old = "thread_1234567_"+b+"_"+a;
  storage.sendMessage(b,a,"Older Mizzed","Before migration",{threadId:old,contextType:"MISSED_CONNECTION",contextId:note.id});
  storage.createMissedConnectionThread(old,note.id,a,b);
  sqlite.prepare("UPDATE missed_connection_threads SET poster_revealed=1 WHERE thread_id=?").run(old);
  await call(a,"PUT","/api/messages/archive/"+old,{});
  assert.equal((await call(a,"GET",previews)).length,1);
  ensureMizzedPrivacy(sqlite);
  ensureMizzedPrivacy(sqlite);
  const link = "/api/messages/thread/"+old;
  const viaOld = await call(a,"GET",link);
  masked(viaOld);
  assert.match(viaOld.threadId,/^mc_/);
  assert.equal(viaOld.reveal.iRevealed,false);
  assert.deepEqual((await call(b,"GET",link)).messages[0].threadId,viaOld.threadId);
  assert.ok((await call(a,"GET","/api/messages/archive")).includes(viaOld.threadId));
  assert.deepEqual((await call(b,"POST","/api/messages/archive/import",{ids:[old]})).imported,[viaOld.threadId]);
  const oldReply = await call(a,"POST",link+"/reply",{body:"Old link"});
  masked(oldReply);
  assert.equal(oldReply.threadId,viaOld.threadId);
  await denied(c,link);
  const migrated = await call(a,"GET",previews);
  masked(migrated);
  assert.equal(migrated.length,2);
  assert.ok(migrated.some((row:any)=>row.threadId===viaOld.threadId));
  storage.blockMember(a,b);
  assert.deepEqual(await call(a,"GET",previews),[]);
  await call(b,"POST",url+"/reply",draft,404);
  await call(b,"GET",publicReplies,undefined,404);
  for (const viewer of [a,b]) {
    await denied(viewer,route);
    await denied(viewer,link);
    assert.deepEqual(await call(viewer,"GET","/api/messages/inbox"),[]);
    assert.deepEqual(await call(viewer,"GET","/api/messages/sent"),[]);
    assert.deepEqual(await call(viewer,"GET","/api/messages/archive"),[]);
  }
  await call(b,"POST",url+"/reply",{body:"Blocked"},404);
  await call(b,"GET",url,undefined,404);
  storage.unblockMember(a,b);
  assert.equal(Date.parse(note.closesAt)-Date.parse(note.createdAt),30*day);
  const expire = (id:number) => sqlite.prepare("UPDATE missed_connections SET closes_at=? WHERE id=?").run(new Date(Date.now()-1000).toISOString(),id);
  expire(note.id);
  await call(b,"POST",url+"/reply",{body:"Too late"},404);
  await call(b,"GET",publicReplies,undefined,404);
  assert.equal((await call(a,"GET",previews)).length,2);
  await call(b,"GET",previews,undefined,404);
  for (const viewer of [0,a,b]) {
    const expired = await call(viewer,"GET",url);
    assert.equal(expired.status,"EXPIRED");
    assert.equal(expired.body,note.body);
    assert.equal(expired.userId,undefined);
    assert.equal((await call(viewer,"GET",board)).some((x:any)=>x.id===note.id),false);
    assert.equal((await call(viewer,"GET",board+"?status=expired")).some((x:any)=>x.id===note.id),true);
  }
  await call(b,"POST",url+"/renew",{},404);
  await call(0,"POST",url+"/renew",{},401);
  const renewed = await call(a,"POST",url+"/renew",{});
  assert.equal(renewed.status,"ACTIVE");
  assert.equal(renewed.id,note.id);
  assert.ok(Math.abs(Date.parse(renewed.closesAt)-Date.now()-30*day)<3000);
  assert.equal((await call(b,"GET",route)).reveal.bothRevealed,true);
  await call(a,"POST",url+"/renew",{},404);
  await call(a,"PUT",url,{status:"ARCHIVED"});
  expire(note.id);
  await call(a,"POST",url+"/renew",{},404);
  await call(b,"GET",url,undefined,404);
  await call(a,"GET",previews,undefined,404);
  assert.equal((await call(b,"GET",route)).threadId,initial.threadId);

  await t.test("MZ1 private replies stay on their own Placez post and honor blocks and inbox deletion", async () => {
    const place = sqlite.prepare("SELECT id,name FROM businesses WHERE active=1 ORDER BY id LIMIT 1").get() as {id:number; name:string};
    const post = await call(a,"POST",board,{title:"By the entrance",body:"The silver jacket",placeId:place.id});
    const entry = board+"/"+post.id;
    const listing = await call(b,"GET",entry);
    assert.equal(listing.placeId,place.id);
    assert.equal(listing.placeName,place.name);
    const reply = entry+"/reply", list = entry+"/replies";
    await call(b,"POST",reply,draft,409);
    const another = {body:"Was it the jacket with stars?",requestId:randomUUID()};
    const one = await call(b,"POST",reply,another);
    const two = await call(c,"POST",reply,{...another,body:"I was by the door."});
    assert.notEqual(one.threadId,two.threadId);
    const inbox = "/api/messages/thread/";
    await call(c,"GET",inbox+one.threadId,undefined,404);
    await call(b,"GET",inbox+two.threadId,undefined,404);
    await call(c,"GET",list,undefined,404);
    masked(await call(a,"GET",list));
    assert.deepEqual((await call(a,"GET",list)).map((r:any)=>r.threadId),[two.threadId,one.threadId]);
    const latest = await call(b,"POST",inbox+one.threadId+"/reply",{body:"A detail I remembered"});
    const rows = await call(a,"GET",list);
    assert.equal(rows.length,2);
    assert.equal(rows[0].body,latest.body);
    assert.equal(rows[0].threadId,one.threadId);
    await call(a,"PUT","/api/messages/"+latest.id+"/read",{});
    assert.equal((await call(a,"GET",list))[0].isRead,true);
    await call(a,"DELETE","/api/messages/"+latest.id+"/inbox");
    assert.equal((await call(a,"GET",inbox+one.threadId)).messages.length,1);
    assert.equal((await call(b,"GET",inbox+one.threadId)).messages.length,2);
    assert.equal((await call(a,"GET",list)).find((r:any)=>r.threadId===one.threadId).body,another.body);
    storage.blockMember(b,a);
    assert.deepEqual((await call(a,"GET",list)).map((r:any)=>r.threadId),[two.threadId]);
    await call(a,"DELETE",inbox+two.threadId);
    assert.deepEqual(await call(a,"GET",list),[]);
    storage.unblockMember(b,a);
    sqlite.prepare("UPDATE users SET status='suspended' WHERE id=?").run(a);
    await call(b,"POST",reply,{body:"Not deliverable"},404);
    await call(a,"GET",list,undefined,404);
    sqlite.prepare("UPDATE users SET status='active' WHERE id=?").run(a);
    await call(a,"POST","/api/board-archive/mizzed/"+post.id,{});
    await call(a,"GET",list,undefined,404);
    await call(b,"POST",reply,{body:"Closed"},404);
    assert.equal((await call(a,"GET",inbox+one.threadId)).messages[0].contextId,post.id);
  });

  // A post created six days after an event still has a full 30-day lifetime.
  const {id, createdAt, updatedAt, ...fixture} = tuckerHostedArchiveAsEvent(getTuckerHostedArchiveRows()[0]);
  const before = (days: number) => new Date(Date.now()-days*day).toISOString();
  const evt = storage.createEvent({...fixture, status:"LIVE",isPublic:true,isPrivate:false,
    dateStart: before(6.1),dateEnd:before(6)});
  const data = {scope:"board",eventId:evt.id,title:"By the stage",body:"You had the blue shoes"};
  const linked = await call(a,"POST",board,data);
  const linkedUrl = board+"/"+linked.id;
  assert.equal(Date.parse(linked.closesAt)-Date.parse(linked.createdAt),30*day);
  storage.updateEvent(evt.id,{dateStart:before(8.1),dateEnd:before(8)});
  await call(a,"POST",board,data,400);
  assert.equal((await call(b,"GET",linkedUrl)).status,"ACTIVE");
  storage.updateEvent(evt.id,{isHouseParty:true});
  await call(b,"POST",linkedUrl+"/reply",{body:"A private event"},404);
  storage.updateEvent(evt.id,{isHouseParty:false});
  expire(linked.id);
  assert.equal((await call(a,"POST",linkedUrl+"/renew",{})).status,"ACTIVE");
  storage.updateEvent(evt.id,{isPrivate:true,isPublic:false});
  expire(linked.id);
  await call(a,"POST",linkedUrl+"/renew",{},404);
  await call(b,"GET",linkedUrl,undefined,404);
  storage.updateEvent(evt.id,{dateStart:before(124),dateEnd:before(123)});
  const oldPublic=storage.createEvent({...fixture,status:"LIVE",isPublic:true,isPrivate:false,
    dateStart:before(124),dateEnd:before(123)});
  const oldNote=storage.createMissedConnection({userId:a,eventId:oldPublic.id,title:"Red hat",body:"By the stage"});
  expire(oldNote.id);
  storage.purgeExpiredEvents();
  assert.ok(!storage.getEvent(evt.id) && !storage.getEvent(oldPublic.id));
  await call(b,"GET",linkedUrl,undefined,404);
  assert.equal((await call(b,"GET",board+"/"+oldNote.id)).status,"EXPIRED");

  // A destination Mizzed keeps its own old wall id. Neither its card,
  // the Outzide community feed nor the reply can carry the private account.
  const wall="/api/outz/wall";
  const crossed=await call(a,"POST",wall,{placeId:"silver-falls",postKind:"MISSED_CONNECTION",body:"We met by the falls"});
  const publicWall=wall+"?place=silver-falls&post="+crossed.id;
  const oldOutzLink="/api/outz/board?post="+crossed.id;
  const canonical=board+"/"+crossed.mizzedId;
  const comment=wall+"/"+crossed.id+"/comments";
  const {initializeOutzMizzed}=await import("./outzMizzed");
  initializeOutzMizzed(sqlite);
  assert.ok(crossed.mizzedId>0);
  assert.equal((await call(b,"GET",board)).filter((p:any)=>p.outzWallId===crossed.id).length,1);
  for(const viewer of [0,b,c]) {
    for (const path of [publicWall,oldOutzLink]) {
      const row=(await call(viewer,"GET",path))[0];
      masked(row);
      assert.equal(row.mizzedId,crossed.mizzedId);
      assert.equal(row.displayName,"Anonymous");
    }
    const exact=await call(viewer,"GET",canonical);
    assert.equal(exact.outzPlaceId,"silver-falls");
    assert.equal(exact.outzWallId,crossed.id);
  }
  const {getOutzCommunityFeed}=await import("./outzFeed");
  const community=getOutzCommunityFeed({destinations:[],catalog:[],communityStays:[]} as any,b)
    .find(row=>row.id==="post:"+crossed.id);
  assert.equal(community?.author,"Anonymous");
  masked(community);
  const answer=await call(b,"POST",comment,{body:"I remember your green scarf"});
  masked(answer);
  assert.equal(answer.contextId,crossed.mizzedId);
  const privateThread="/api/messages/thread/"+answer.threadId;
  masked(await call(a,"GET",privateThread));
  assert.equal((await call(a,"GET",canonical+"/replies"))[0].threadId,answer.threadId);
  await call(c,"GET",canonical+"/replies",undefined,404);
  await call(c,"GET",privateThread,undefined,404);
  assert.deepEqual((await call(c,"GET",publicWall))[0].comments,[]);
  storage.blockMember(b,a);
  await call(b,"POST",comment,{body:"Blocked"},404);
  assert.deepEqual(await call(b,"GET",oldOutzLink),[]);
  await call(b,"GET",canonical,undefined,404);
  storage.unblockMember(b,a);
  await call(a,"PATCH",wall+"/"+crossed.id,{body:"Updated from Outzide"});
  assert.equal((await call(b,"GET",canonical)).body,"Updated from Outzide");
  await call(a,"PUT",canonical,{body:"public@example.invalid"},400);
  await call(a,"PUT",canonical,{body:"Updated from Mizzed"});
  assert.equal((await call(b,"GET",publicWall))[0].body,"Updated from Mizzed");
  expire(crossed.mizzedId);
  assert.equal((await call(b,"GET",oldOutzLink))[0].status,"EXPIRED");
  await call(b,"POST",comment,{body:"Expired"},404);
  await call(a,"POST",canonical+"/renew",{});
  assert.equal((await call(b,"GET",publicWall))[0].status,"ACTIVE");
  await call(a,"PUT",canonical,{status:"ARCHIVED"});
  await call(b,"POST",comment,{body:"Closed"},404);
  assert.deepEqual(await call(b,"GET",oldOutzLink),[]);
  assert.deepEqual(await call(b,"GET",publicWall),[]);
  masked(await call(a,"GET",privateThread));
});
