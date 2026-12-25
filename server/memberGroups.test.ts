import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import Database from "better-sqlite3";
import express from "express";
import { memberGroupInbox, registerMemberGroups } from "./memberGroups";
import { groupsPath } from "@shared/memberGroups";
import type { InsertModerationRequest } from "@shared/schema";

const scene = groupsPath("scenez");
const dark = groupsPath("zaydark");
const name = {title:"Neighborhood walk",history:"all"};
const claim = {action:"claim"};
const step = {action:"step-down"};
const close = {action:"delete"};
async function setup(t:TestContext) {
  const app = express();
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, display_name TEXT, email TEXT, status TEXT, shadow_banned INTEGER DEFAULT 0);
    CREATE TABLE member_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);
  `);
  for (let i=1;i<23;i++) db.prepare("INSERT INTO users VALUES(?,?,?,?,'active',0)").run(i,"u"+i,"Member "+i,i+"@preview.invalid");
  const reports: InsertModerationRequest[] = [];
  let now = Date.parse("2026-12-01T00:00:00-08:00");
  app.use(express.json());
  app.use((req,res,next)=>{
    const id=Number(req.get("member"));
    if (!id) return res.sendStatus(401);
    const confirmed = Number(req.get("confirmed"));
    req.session = {userId:id, zaydarkMapConsent:confirmed && {userId:confirmed,version:"zaydark18/v1",
      confirmedAt:new Date(now).toISOString()}} as typeof req.session;
    next();
  });
  registerMemberGroups(app,db,(_req,_res,next)=>next(),entry=>reports.push(entry),()=>now);
  db.exec("INSERT INTO zaydark_aliases(user_id,alias) SELECT id,'@Fox'||id FROM users");
  app.get("/mine",(req,res)=>res.json(memberGroupInbox(db,req,now)));
  const server = app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  const base = "http://127.0.0.1:"+(server.address() as AddressInfo).port;
  t.after(()=>{server.close();db.close();});
  const call = async (path:string, user:number, data?:unknown, method=data?"POST":"GET", confirmed=user, origin=base)=>{
    const response = await fetch(base+path,{
      method,headers:{member:String(user),confirmed:String(confirmed),origin,"content-type":"application/json"},
      body:data?JSON.stringify(data):undefined,
    });
    const body = response.headers.get("content-type")?.includes("json") ? await response.json() : await response.text();
    return {status:response.status,body,cache:response.headers.get("cache-control")};
  };
  const create = async (world=scene, id=1, title=name.title)=>{
    const result = await call(world,id,{title,history:"all"});
    assert.equal(result.status,201);
    return world+"/"+result.body.id;
  };
  const join = async (url:string,id:number)=>assert.equal((await call(url+"/join",id,{})).status,200);
  const send = async (url:string,id:number,body="hello",requestId=randomUUID())=>
    call(url+"/messages",id,{body,requestId});
  return {call,db,create,join,send,reports,time:(date:string)=>{now=Date.parse(date)}};
}

test("Only the member-created worlds exist. The adult, account, origin, room and membership gates apply throughout.", async t=>{
  const {call,db,create,join,send}=await setup(t);
  for (const world of ["events","city","afterz","party","club","community","staff"]) {
    assert.equal((await call("/api/member-groups/"+world,1,name)).status,404);
  }
  assert.equal((await call(scene,0)).status,401);
  assert.equal((await call(scene,1,name,"POST",1,"https://other.invalid")).status,403);
  assert.equal((await call(dark,1,name,"POST",2)).status,403);
  assert.equal((await call(dark,1,undefined,"GET",0)).status,403);
  assert.deepEqual((await call(dark,1)).body.groups,[]);
  const url=await create(dark);
  assert.equal((await call(url.replace(dark,scene),1)).status,404);
  assert.equal((await call(url,1)).cache,"private, no-store");
  assert.equal((await call(url,2)).status,403);
  assert.equal((await call(url+"/moderation",2,claim)).status,403);
  assert.equal((await send(url,2)).status,403);
  assert.equal((await call(url+"/join",2,{},"POST",0)).status,403);
  await join(url,2);
  assert.equal((await call("/mine",2)).body[0].kind,"ZAYDARK_GROUP");
  assert.deepEqual((await call("/mine",2,undefined,"GET",0)).body,[]);
  assert.equal((await call(url+"/moderation",2,claim,"POST",1)).status,403);
  assert.equal((await call(url+"/exit",1,close,"POST",2)).status,403);
  assert.equal((await call(url,2,undefined,"GET",0)).status,403);
  db.prepare("UPDATE users SET status='suspended' WHERE id=2").run();
  assert.equal((await call(url,2)).status,403);
  assert.deepEqual((await call("/mine",2)).body,[]);
  db.prepare("UPDATE users SET display_name='' WHERE id=3").run();
  assert.equal((await call(url+"/join",3,{})).status,403);
});

test("15 members: founder-only deletion removes the chat, preserves report evidence and refunds only the monthly creation slot", async t=>{
  const {db,create,join,call,send,reports}=await setup(t);
  const url=await create();
  for (let i=2;i<=15;i++) await join(url,i);
  assert.equal((await call(url,1)).body.members,15);
  await send(url,1);
  const message=(await call(url,2)).body.messages[0].id;
  assert.equal((await call(url+"/report",2,{message})).status,204);
  assert.equal((await call(url+"/report",2,{message})).status,204);
  assert.equal(reports.length,1);
  assert.equal((await call(url+"/moderation",2,claim)).status,200);
  assert.equal((await call(url+"/moderation",2,{action:"pin",message})).status,200);
  assert.equal((await call(url+"/exit",2,{...close,founder:1})).status,403);
  assert.equal((await call(url+"/exit",2,step)).status,403);
  assert.equal((await call(url+"/exit",1,close)).status,204);
  assert.equal((await call(url+"/exit",1,close)).status,404);
  assert.equal((await call(url,2)).status,404);
  assert.deepEqual((await call("/mine",2)).body,[]);
  for (const table of ["member_group_messages","member_group_people","chat_mod_seats","chat_mod_pins"]) {
    assert.deepEqual(db.prepare("SELECT * FROM "+table).all(),[]);
  }
  assert.match(reports[0].proof,/hello/);
  assert.deepEqual((await call(dark,1)).body,{alias:"@Fox1",groups:[],monthlyAvailable:true,yearlyRemaining:2});
  const replacement=await create(dark);
  assert.notEqual(url.split("/").at(-1), replacement.split("/").at(-1));
  assert.equal((await call(replacement,2)).status,403);
});

test("16 members: stale deletes are blocked, founder step-down vacates the seat and nobody inherits founder rights", async t=>{
  const {create,call,join,send}=await setup(t);
  const url=await create(dark);
  for (let i=2;i<=16;i++) await join(url,i);
  await send(url,1);
  for (let i=1;i<=2;i++) assert.equal((await call(url+"/moderation",i,claim)).status,200);
  assert.equal((await call(url+"/moderation",3,claim)).status,409);
  assert.equal((await call(url+"/exit",1,close)).status,409);
  assert.equal((await call(url+"/exit",1,step)).status,204);
  assert.equal((await call(url,1)).status,403);
  const remaining=(await call(url,2)).body;
  assert.equal(remaining.members,15);
  assert.equal(remaining.founder,false);
  assert.equal(remaining.messages[0].body,"hello");
  assert.equal((await call(url+"/moderation",3)).body.seats.length,1);
  assert.equal((await call(url+"/moderation",3,claim)).status,200);
  assert.equal((await call(url+"/exit",2,close)).status,403);
  await join(url,1);
  assert.equal((await call(url+"/exit",1,close)).status,403);
  assert.equal((await call(scene,1)).body.monthlyAvailable,false);
});

test("Shared Pacific month and year budgets survive concurrent creation, deletion and remaking", async t=>{
  const {call,create,time}=await setup(t);
  time("2026-10-31T23:59:59-07:00");
  const results=await Promise.all([call(scene,1,name),call(dark,1,name)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  const world=results[0].status===201?scene:dark;
  assert.equal((await call(world,2,name)).status,409);
  assert.equal((await call(scene,2)).body.monthlyAvailable,true);
  assert.equal((await call(dark,1)).body.monthlyAvailable,false);
  time("2026-11-01T00:00:00-07:00");
  const second = await create(scene,1,"Portland nights");
  assert.equal((await call(second+"/exit",1,close)).status,204);
  const third = await create(scene,1,"Portland nights");
  assert.equal((await call(third+"/exit",1,close)).status,204);
  assert.equal((await call(scene,1)).body.yearlyRemaining,0);
  time("2026-12-31T23:59:59-08:00");
  assert.equal((await call(scene,1,{title:"Friends",history:"all"})).status,409);
  time("2027-01-01T00:00:00-08:00");
  assert.equal((await call(dark,1)).body.yearlyRemaining,3);
  await create(scene,1,"Friends");
});

test("Inbox, read receipts, reporting, moderation and blocking all use the same membership and visible messages", async t=>{
  const {db,create,call,join,send}=await setup(t);
  const url=await create();
  const other=await create(dark,2);
  await join(url,2);
  await join(url,3);
  assert.equal((await call(url+"/moderation",1)).body.moderator,false);
  const key=randomUUID();
  await send(url,3,"Welcome",key);
  await send(url,3,"Welcome",key);
  const list=async()=>(await call("/mine",1)).body[0];
  const group = (await call(url,1)).body;
  assert.equal(group.messages.length,1);
  assert.equal(group.messages[0].displayName,"Member 3");
  assert.equal(group.messages[0].user_id,undefined);
  const message=group.messages[0].id;
  assert.equal((await list()).unreadCount,1);
  assert.equal((await list()).kind,"SCENE_GROUP");
  assert.equal((await call(other+"/read",2,{lastReadId:message},"PUT")).status,400);
  assert.equal((await call(other+"/report",2,{message})).status,404);
  assert.equal((await call(url+"/moderation",1,{action:"pin",message})).status,403);
  assert.equal((await call(url+"/moderation",2,claim)).status,200);
  assert.equal((await call(url+"/moderation",2,{action:"pin",message})).status,200);
  db.prepare("INSERT INTO member_blocks VALUES(3,1)").run();
  assert.equal((await list()).unreadCount,0);
  assert.equal((await call(url+"/moderation",1)).body.pinned,null);
  assert.equal((await call(url+"/report",1,{message})).status,404);
  assert.deepEqual((await call(url,1)).body.messages,[]);
  db.prepare("DELETE FROM member_blocks").run();
  assert.equal((await list()).unreadCount,1);
  assert.equal((await call(url+"/read",1,{lastReadId:message},"PUT")).status,204);
  assert.equal((await list()).unreadCount,0);
  const muted=await call(url+"/moderation",2,{action:"mute",message});
  assert.equal((await send(url,3)).status,403);
  assert.equal((await call(url+"/moderation",2,{action:"restore",restriction:muted.body.restrictions[0].id})).status,200);
  assert.equal((await send(url,3)).status,200);
  const removed=await call(url+"/moderation",2,{action:"remove",message});
  assert.deepEqual((await call("/mine",3)).body,[]);
  assert.equal((await call(url+"/join",3,{})).status,404);
  assert.equal((await call(url+"/moderation",3,claim)).status,404);
  await call(url+"/moderation",2,{action:"restore",restriction:removed.body.restrictions[0].id});
  assert.equal((await call(url,3)).status,200);
  assert.equal((await call(url+"/moderation",2,{action:"delete",message})).status,200);
  assert.equal((await call(url,1)).body.messages.length,1);
  assert.equal((await call(url+"/report",1,{message})).status,404);
});

test("Expired moderators cannot bypass cooldown by leaving and immediately rejoining a group", async t=>{
  const {call,create,join,db}=await setup(t);
  const room=await create();
  await join(room,2);
  assert.equal((await call(room+"/moderation",2,claim)).status,200);
  const key="group:"+room.split("/").at(-1);
  const expired=Date.now()-1000;
  // Force the pending, not-yet-observed lapse right before the leave.
  db.prepare("UPDATE chat_mod_seats SET expires=? WHERE room=?").run(expired,key);
  assert.equal((await call(room+"/exit",2,{action:"leave"})).status,204);
  await join(room,2);
  const result = await call(room+"/moderation",2);
  assert.equal(result.body.cooldown,expired+30*86400000);
  assert.equal((await call(room+"/moderation",2,claim)).status,403);
});

test("From joining protects old messages on every surface, including pins and rejoining",async t=>{
  const {call,db,send,join}=await setup(t);
  assert.equal((await call(dark,1,{title:"Walk"})).status,400);
  assert.equal((await call(dark,1,{title:"Walk",history:"other"})).status,400);
  const created=await call(dark,1,{title:"Walk",history:"from_join"});
  assert.equal(created.status,201);
  const url=dark+"/"+created.body.id;
  assert.equal((await call(dark,2)).body.groups[0].history,"from_join");
  await send(url,1,"Before you joined");
  const old=(await call(url,1)).body.messages[0].id;
  await call(url+"/moderation",1,claim);
  assert.equal((await call(url+"/moderation",1,{action:"pin",message:old})).status,200);
  await join(url,2);
  assert.deepEqual((await call(url,2)).body.messages,[]);
  const mod=(await call(url+"/moderation",2,claim)).body;
  assert.equal(mod.pinned,null);
  assert.equal(mod.seats[0].name,"@Fox1");
  assert.equal((await call(url+"/moderation",2,{action:"delete",message:old})).status,404);
  assert.equal((await call(url+"/report",2,{message:old})).status,404);
  assert.equal((await call(url+"/read",2,{lastReadId:old},"PUT")).status,400);
  assert.equal((await call("/mine",2)).body[0].unreadCount,0);
  await send(url,1,"After you joined");
  await join(url,2);
  const chat=(await call(url,2)).body;
  assert.equal(chat.history,"from_join");
  assert.equal(chat.alias,"@Fox2");
  assert.equal(chat.messages.length,1);
  assert.equal(chat.messages[0].displayName,"@Fox1");
  assert.equal((await call("/mine",2)).body[0].unreadCount,1);
  await call(url+"/exit",2,{action:"leave"});
  await join(url,2);
  assert.deepEqual((await call(url,2)).body.messages,[]);
  db.exec("DELETE FROM zaydark_aliases WHERE user_id=2");
  assert.equal((await call(url,2)).status,403);
  assert.equal((await send(url,2)).status,403);
  assert.deepEqual((await call("/mine",2)).body,[]);
});

test("All conversations includes past messages but never exposes legacy public profile names",async t=>{
  const {call,db,create,send,join}=await setup(t);
  const url=await create(dark);
  await send(url,1);
  db.exec("UPDATE member_group_messages SET alias=NULL");
  await join(url,2);
  const chat=(await call(url,2)).body;
  assert.equal(chat.history,"all");
  assert.equal(chat.messages[0].displayName,"Former member");
  assert.ok(!JSON.stringify(chat).includes("Member 1"));
});
