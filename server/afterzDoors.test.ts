import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test, { type TestContext } from "node:test";
import Database from "better-sqlite3";
import express, { type Request } from "express";
import type { Event } from "@shared/schema";
import { capHint } from "@shared/partyDoor";
import { registerAfterzInvites } from "./afterzInvites";
import { afterzLocationAccess, afterzPartyEvidence, afterzPrivateStopTime } from "./afterzDoors";
import { partyMessageReport } from "./partyMessageReport";

const minute = 60000;
const startsAt = Date.parse("2026-12-13T23:00:00-08:00");
const entryCutoff = startsAt+90*minute;
const options = {
  startsAt, arriveFrom: startsAt, arriveBy: entryCutoff-15*minute, entryCutoff,
  placeType: "apartment", neighborhood: "Hawthorne", whoFor: "Night owls",
  houseRules: "Ask before taking pictures", instructions: "Side entrance 4431",
};
const agree = {confirmed18:true,agreeRules:true,profileConsent:"zaylist"};

async function setup(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,status TEXT,username TEXT,display_name TEXT);
    CREATE TABLE member_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);
    INSERT INTO users VALUES (1,'active','host','Host'),(2,'active','visitor','Private account'),
      (3,'active','third','Another private account'),(4,'active','other','Guest 4');
    ALTER TABLE users ADD COLUMN shadow_banned INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN shadow_ban_until TEXT;`);
  const app = express();
  app.use(express.json(), (req,_res,next)=>{
    req.session={userId:Number(req.get("member")) || undefined} as typeof req.session;
    next();
  });
  let now=startsAt-60*minute;
  const event = {
    id:65,title:"Social",status:"LIVE",isPublic:true,isPrivate:false,
    dateStart:"2026-12-13T20:00:00",dateEnd:"2026-12-13T23:00:00",
  } as Event;
  const notices: {to:number;subject:string;body:string;thread:string}[]=[];
  const service = registerAfterzInvites(app,db,(req,res,next)=>req.session.userId ? next() : void res.sendStatus(401),
    ()=>now,{events:()=>[event],event:id=>id===65?event:undefined,notify(){},inbox:notice=>notices.push(notice)});
  const server = app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  t.after(async()=>{
    service.dispose();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    db.close();
  });
  const api=async (member:number,path:string,body?:object,expected=200,method=body?"POST":"GET")=>{
    const endpoint = path.startsWith("/vip") ? path : "/gatherings"+path;
    const resp=await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/afterz${endpoint}`,{
      method, headers:{member:String(member),"Content-Type":"application/json"},body:body&&JSON.stringify(body),redirect:"manual",
    });
    assert.equal(resp.headers.get("Cache-Control"), "private, no-store");
    const value = resp.headers.get("Content-Type")?.startsWith("application/json") ? await resp.json() : await resp.text();
    assert.equal(resp.status,expected,JSON.stringify({member,path,value}));
    return value;
  };
  const create=(extra:object={},expected=201)=>api(1,"",{
    ...options,capacity:8,confirmed18:true,requestId:randomUUID(),title:"Night owls",...extra,
  },expected);
  return {db,api,create,notices,set:(time:number)=>now=time,access:(id:string,user:number)=>afterzLocationAccess(db,id,user,now)};
}

test("Afterz limits apply on create and edit. House, apartment and hotel only. Bad arrival windows fail.",async t=>{
  const {api,create}=await setup(t);
  for(const [placeType,max] of [["apartment",40],["hotel",40],["house",100]] as const) {
    const {id}=await create({placeType,capacity:max});
    await create({placeType,capacity:max+1},400);
    await api(1,"/"+id+"/capacity",{capacity:max+1},400);
    await api(1,"/"+id+"/capacity",{capacity:max-1});
    assert.equal(capHint(placeType,20),"");
    assert.equal(capHint(placeType,21).endsWith("but you do you boo"),placeType!=="house");
  }
  for (const invalid of [{placeType:"venue"},{entryCutoff:startsAt},{arriveBy:startsAt},
      {arriveFrom:startsAt-10},{endsAt:entryCutoff-1},{endsAt:startsAt+8*60*minute},
      {instructions:"a".repeat(501)},{houseRules:[]},{startsAt:"invalid"}]) await create(invalid,400);
});

test("Afterz private address and door notes require agreement and approval. Cutoff keeps chat, closes entry.",async t=>{
  const {api,create,set,access}=await setup(t);
  const {id}=await create();
  const room="/"+id,loc=room+"/chat/location";
  await api(1,loc,{confirm:true,address:"123 Private Street",lat:45.517321,lng:-122.653912},200,"PUT");
  await api(0,loc,undefined,401);
  await api(0,loc+"/directions",undefined,401);
  await api(4,loc,undefined,403);
  const preview=await api(0,room);
  assert.equal(preview.neighborhood,"Hawthorne");
  assert.doesNotMatch(JSON.stringify(preview),/4431|Private Street|pictures/);
  assert.equal((await api(2,room)).houseRules,options.houseRules);
  await api(2,room+"/request",{confirmed18:true},400);
  await api(2,room+"/request",agree);
  await api(2,loc,undefined,403);
  assert.equal(access(id,2),undefined);
  assert.equal((await api(2,room)).instructions,undefined);
  await api(1,room+"/guests/2",{status:"accepted"});
  assert.equal((await api(2,room)).attendanceConfirmed,false);
  assert.equal((await api(2,loc)).location,null);
  assert.equal((await api(2,room)).instructions,undefined);
  await api(2,loc+"/directions",undefined,403);
  assert.equal(access(id,2),undefined);
  await api(2,room+"/confirm",{});
  assert.equal((await api(2,room)).attendanceConfirmed,true);
  assert.deepEqual((await api(2,loc)).location,{address:"123 Private Street",lat:45.517321,lng:-122.653912});
  assert.equal((await api(2,room)).instructions,options.instructions);
  set(startsAt-30*minute);
  assert.equal((await api(2,room)).stillComing,false);
  await api(2,room+"/confirm",{});
  assert.equal(access(id,2)?.confirmedAt,startsAt-30*minute);
  assert.equal((await api(2,room)).stillComing,true);
  set(startsAt+30*minute);
  assert.equal((await api(2,room)).stillComing,false);
  await api(2,room+"/confirm",{});
  assert.equal((await api(2,room)).stillComing,true);
  assert.equal(access(id,2)?.confirmedAt,startsAt+30*minute);
  await api(3,room+"/request",agree);
  set(entryCutoff);
  await api(2,loc,undefined,403);
  await api(2,loc+"/directions",undefined,403);
  assert.equal(access(id,2),undefined);
  assert.equal((await api(2,room)).instructions,undefined);
  await api(1,room+"/guests/3",{status:"accepted"},409);
  await api(4,room+"/request",agree,409);
  await api(1,room+"/admit",{guest:2},409);
  await api(2,room+"/chat");
});

test("V9 releases the pin, directions and door notes precisely 24 hours before the start", async t => {
  const { api, create, set, access, db } = await setup(t);
  const unlocksAt = startsAt - 24 * 60 * minute;
  set(unlocksAt - 1);
  const { id } = await create();
  const room = "/" + id, location = room + "/chat/location";
  const point = {address:"123 Private Street",lat:45.517321,lng:-122.653912};
  await api(1, location, { ...point, confirm:true }, 200, "PUT");
  assert.deepEqual((await api(1, location)).location, point);
  assert.equal(afterzPrivateStopTime(db,1,id,unlocksAt-1), startsAt);
  for (const user of [2,3]) await api(user, room + "/request", agree);
  await api(1,room + "/guests/2",{status:"accepted"});
  assert.equal(afterzPrivateStopTime(db,2,id,unlocksAt-1), startsAt);
  assert.equal(afterzPrivateStopTime(db,3,id,unlocksAt-1), null);
  assert.equal(afterzPrivateStopTime(db,4,id,unlocksAt-1), null);
  await api(2,room + "/confirm",{});
  const guest = await api(2,room), locked = await api(2,location);
  assert.equal(guest.neighborhood,"Hawthorne");
  assert.equal(guest.instructions,undefined);
  assert.deepEqual(locked.location,null);
  assert.equal(locked.locked,true);
  assert.equal(locked.unlocksAt,unlocksAt);
  assert.equal(access(id,2),undefined);
  assert.doesNotMatch(JSON.stringify([guest,locked]),/4431|Private Street|45\.517321|122\.653912/);
  await api(2,location + "/directions",undefined,403);
  await api(2,room + "/chat",{body:"See you there",requestId:randomUUID()});
  set(unlocksAt);
  assert.deepEqual((await api(2,location)).location,point);
  assert.equal((await api(2,room)).instructions,options.instructions);
  await api(2,location + "/directions",undefined,302);
  for (const user of [3,4]) {
    await api(user,location,undefined,403);
    await api(user,location + "/directions",undefined,403);
    assert.equal((await api(user,room)).instructions,undefined);
  }
  set(unlocksAt+minute);
  await api(1,room + "/guests/3",{status:"accepted"});
  assert.equal((await api(3,location)).location,null);
  await api(3,room + "/confirm",{});
  assert.deepEqual((await api(3,location)).location,point);
  await api(1,room + "/guests/2",{status:"revoked"});
  await api(2,location,undefined,403);
  await api(2,location + "/directions",undefined,403);
  assert.equal(afterzPrivateStopTime(db,2,id,unlocksAt+minute),null);
  db.prepare("INSERT INTO member_blocks VALUES(3,1)").run();
  assert.equal(afterzPrivateStopTime(db,3,id,unlocksAt+minute),null);
  await api(3,location,undefined,404);
  assert.equal(afterzPrivateStopTime(db,1,id,startsAt+8*60*minute),null);
});

test("V9 distinguishes alias-only and shared guests through approval, check-in and chat history", async t => {
  const { api, create, access, db } = await setup(t);
  const { id } = await create(), room = "/" + id;
  const alias = { ...agree, profileConsent:"alias" };
  await api(2,room + "/request",{confirmed18:true,agreeRules:true},400);
  await api(2,room + "/request",alias,400);
  await api(2,room + "/request",{...alias,privateCard:{alias:"  "}},400);
  await api(2,room + "/request",{...alias,privateCard:{alias:"  Fox  ",bio:"Do not share"}});
  await api(3,room + "/request",agree);
  const { requests } = await api(1,room);
  assert.equal(requests[0].name,"Fox");
  assert.equal(requests[0].profileShared,false);
  assert.equal(requests[1].name,"Another private account");
  assert.equal(requests[1].profileShared,true);
  assert.equal(requests[1].username,"third");
  assert.doesNotMatch(JSON.stringify(requests[0]),/visitor|Private account|Do not share|"userId":2/);
  const key = requests[0].userId;
  assert.match(key,/^[a-f0-9-]{36}$/);
  await api(1,room + "/guests/2",{status:"accepted"},400);
  await api(1,room + "/guests/" + key,{status:"accepted"});
  await api(1,room + "/guests/3",{status:"accepted"});
  await api(2,room + "/confirm",{});
  assert.equal(access(id,2)?.sharedName,"Fox");
  await api(2,room + "/chat",{body:"First",requestId:randomUUID()});
  assert.equal((await api(3,room + "/chat"))[0].name,"Fox");
  await api(2,room + "/leave",{});
  await api(2,room + "/request",agree);
  await api(1,room + "/guests/" + key,{status:"accepted"},400);
  await api(1,room + "/guests/2",{status:"accepted"});
  await api(2,room + "/chat",{body:"Second",requestId:randomUUID()});
  assert.deepEqual((await api(1,room + "/chat")).map((x:{ name:string }) => x.name),["Former guest","Private account"]);
  await api(1,room + "/close",{});
  assert.equal(db.prepare("SELECT 1 FROM afterz_chat_aliases").get(),undefined);
  assert.equal(db.prepare("SELECT 1 FROM afterz_shared_profiles").get(),undefined);
});

test("Only a willing greeter sees the approved alias list. No public IDs, chat powers or self check-in.",async t=>{
  const {db,api,create,set,access}=await setup(t);
  const {id}=await create({theme:"sex party",guestProfile:"zaydark",capacity:2});
  const room="/"+id;
  const ask=(guest:number)=>api(guest,room+"/request",{...agree,profileConsent:"zaydark",
    privateCard:{alias:"Moon"+guest,bio:"bio"+guest}});
  const approve=async (user:number)=>{
    await ask(user);
    const key=(await api(1,room)).requests.find((g:{name:string})=>g.name==="Moon"+user).userId;
    await api(1,room+"/guests/"+key,{status:"accepted"});
    await api(user,room+"/confirm",{});
    return key;
  };
  const first=await approve(2),second=await approve(3);
  await ask(4);
  const original=access(id,2)?.memberKey;
  assert.ok(original);
  assert.equal(access(id,2)?.sharedName,"Moon2");
  await api(1,room+"/cohost",{action:"invite",guest:2},409);
  await api(1,room+"/cohost",{action:"invite",guest:first});
  assert.equal(access(id,2)?.role,"guest");
  assert.equal((await api(2,room)).doorList,undefined);
  await api(3,room+"/cohost",{action:"accept"},403);
  await api(2,room+"/cohost",{action:"accept"});
  assert.equal(access(id,2)?.role,"cohost");
  assert.notEqual(access(id,2)?.memberKey,original);
  const roster=await api(2,room);
  assert.equal(roster.requests,undefined);
  assert.equal(roster.doorList.length,2);
  assert.doesNotMatch(JSON.stringify(roster),/private account|visitor|bio3|Moon4|"userId":2/i);
  await api(2,room+"/guests/"+second,{status:"revoked"},403);
  await api(2,room+"/admit",{guest:second},409);
  set(startsAt);
  await api(2,room+"/admit",{guest:first},409);
  await api(3,room+"/admit",{guest:first},403);
  await api(2,room+"/admit",{guest:second});
  assert.equal(access(id,3),undefined);
  await api(2,room+"/leave",{});
  assert.equal(access(id,2),undefined);
  await approve(2);
  assert.notEqual(access(id,2)?.memberKey,original);
  assert.equal(access(id,2)?.role,"guest");
  db.prepare("INSERT INTO member_blocks VALUES(1,2)").run();
  assert.equal(access(id,2),undefined);
});

test("Selected message survives closure in owner evidence only. Outsiders, blocks and spoofed messages fail.",async t=>{
  const {api,db,create}=await setup(t);
  const {id}=await create(),room="/"+id;
  await api(2,room+"/request",agree);
  await api(1,room+"/guests/2",{status:"accepted"});
  for(const body of ["selected note","unrelated note"]) await api(2,room+"/chat",{body,requestId:randomUUID()});
  const [msg]=await api(1,room+"/chat");
  let evidence="";
  const report=(viewer:number, messageId:number)=>partyMessageReport(db,{
    createOwnerDeskItem(item) {
      evidence=item.body;
      return {id:1,title:item.title,kind:item.kind,status:"OPEN",createdAt:new Date().toISOString()};
    },
  },{body:{partyMessage:{kind:"afterz",partyId:id,messageId,body:"spoofed"}},session:{userId:viewer},get:()=>"",is:()=>true} as unknown as Request,
    viewer,"Review this message",startsAt);
  assert.equal(report(3,msg.id),undefined);
  assert.equal(report(1,999),undefined);
  assert.equal(report(1,msg.id)?.id,1);
  db.prepare("INSERT INTO member_blocks VALUES(2,1)").run();
  assert.equal(report(1,msg.id),undefined);
  await api(1,room+"/close",{});
  assert.equal(afterzPartyEvidence(db,id,msg.id,1,startsAt),undefined);
  assert.equal(db.prepare("SELECT 1 FROM afterz_chat").get(),undefined);
  assert.match(evidence,/selected note/);
  assert.doesNotMatch(evidence,/unrelated note|spoofed/);
});

test("Event-linked rooms support both check-ins without extending public discovery",async t=>{
  const {api,create,set,access}=await setup(t);
  const {id}=await create({eventId:65,occurrence:"2026-12-13",vibe:"party"});
  const room="/"+id;
  await api(2,room+"/request",agree);
  await api(1,room+"/guests/2",{status:"accepted"});
  await api(2,room+"/confirm",{});
  assert.equal(access(id,2)?.eventStartsAt,startsAt-180*minute);
  set(startsAt+30*minute);
  await api(2,room+"/confirm",{});
  set(startsAt+420*minute);
  await api(2,room,undefined,404);
});

test("Two Still coming pushes use this exact room, no private payload, only approved guests and no repeats",async t=>{
  const {registerLivePosition,roomAccess}=await import("./livePosition");
  const {api,create,db}=await setup(t);
  const {id}=await create();
  const room="/"+id;
  for(const user of [2,3,4]) await api(user,room+"/request",agree);
  for(const user of [2,3]) await api(1,room+"/guests/"+user,{status:"accepted"});
  db.exec(`CREATE TABLE zd_parties(id TEXT,starts_at INTEGER);
           CREATE TABLE zd_party_members(party_id TEXT,user_id INTEGER,role TEXT);`);
  const messages: {title:string;recipientIds:number[];navigate:string;body:string}[]=[];
  let now=startsAt-60*minute;
  const server=registerLivePosition(express(),db,(_req,_res,next)=>next(),message=>messages.push(message),()=>now);
  try {
    assert.equal(roomAccess(db,"afterz",id,2,now),undefined);
    await api(2,room+"/confirm",{});
    assert.equal(roomAccess(db,"afterz",id,2,now)?.start,now);
    now=startsAt-31*minute;
    server.tick();
    assert.equal(messages.length,0);
    now=startsAt-30*minute;
    server.tick();server.tick();
    assert.deepEqual(messages.map(x=>x.recipientIds[0]).sort(),[2,3]);
    await api(3,room+"/leave",{});
    now=startsAt+30*minute;
    server.tick();server.tick();
    assert.equal(messages.length,3);
    assert.deepEqual(messages[2].recipientIds,[2]);
    for(const push of messages){
      assert.equal(push.title,"Still coming?");
      const target=new URL(push.navigate,"https://test.invalid");
      assert.equal(target.searchParams.get("drawer"),"afterz");
      assert.equal(target.searchParams.get("gathering"),id);
      assert.equal(target.searchParams.get("share"),"1");
      assert.doesNotMatch(push.body,/4431|Hawthorne|Night owls/);
    }
  } finally {server.dispose();}
});

test("Afterz invite previews fail closed for legacy street addresses in the area field", async t => {
  const { db, create, api } = await setup(t);
  const privateStreet = "918 Synthetic Street";
  await create({ neighborhood: privateStreet }, 400);
  const { id } = await create();
  db.prepare("UPDATE afterz_plans SET plan=json_set(plan,'$.door.neighborhood',?) WHERE gathering_id=?").run(privateStreet, id);
  for (const member of [0, 2, 1]) {
    const preview = await api(member, "/" + id);
    assert.equal(preview.neighborhood, "");
    assert.doesNotMatch(JSON.stringify(preview), /918 Synthetic Street/);
  }
});

test("VIP switches are independent, private and host-scoped. An offer never creates consent or a guest.", async t => {
  const {api,create,db}=await setup(t);
  await api(1,"/vip/2",{autoInvite:true},404,"PATCH");
  await api(1,"/vip/2",{},200,"PUT");
  await api(1,"/vip/3",{},200,"PUT");
  const initial=await create();
  assert.equal(db.prepare("SELECT 1 FROM afterz_vip_offers").get(),undefined);
  await api(1,"/vip/2",{autoInvite:"true"},400,"PATCH");
  await api(1,"/vip/2",{autoApprove:true,owner:3},400,"PATCH");
  await api(1,"/vip/2",{autoInvite:true},200,"PATCH");
  await api(3,"/vip/2",{autoApprove:true},404,"PATCH");
  await api(1,"/vip/3",{autoApprove:true},200,"PATCH");
  const {id}=await create(), room="/"+id;
  assert.deepEqual(await api(2,""),[]);
  assert.deepEqual(await api(3,""),[]);
  assert.deepEqual(db.prepare("SELECT * FROM afterz_vip_offers").all(),[{gathering_id:id,member_id:2}]);
  assert.equal(db.prepare("SELECT 1 FROM afterz_guests").get(),undefined);
  assert.equal(db.prepare("SELECT 1 FROM afterz_adult_members WHERE user_id<>1").get(),undefined);
  db.exec("INSERT INTO afterz_adult_members VALUES(2,1),(3,1)");
  const offers=await api(2,"");
  assert.deepEqual(offers.map((x:{id:string})=>x.id),[id]);
  assert.equal(offers[0].role,"guest");
  assert.doesNotMatch(JSON.stringify(offers),/autoInvite|autoApprove|4431|VIP/i);
  assert.deepEqual(await api(3,""),[]);
  await api(2,room+"/chat",undefined,403);
  await api(2,room+"/confirm",{},403);
  assert.equal((await api(2,room+"/request",agree)).status,"pending");
  assert.equal((await api(3,room+"/request",agree)).status,"accepted");
  const another=await api(4,"",{...options,title:"Other host",capacity:2,requestId:randomUUID(),confirmed18:true},201);
  assert.equal((await api(3,"/"+another.id+"/request",agree)).status,"pending");
  assert.equal((await api(2,"/"+initial.id)).role,"guest");
  await api(1,"/vip/2",{autoApprove:true},200,"PATCH");
  const {members}=await api(1,"/vip");
  const vip=members.find((x:{id:number})=>x.id===2);
  assert.equal(vip.autoInvite,true);
  assert.equal(vip.autoApprove,true);
  assert.deepEqual((await api(2,"/vip")).members,[]);
  await api(1,"/vip/2",{autoInvite:false},200,"PATCH");
  assert.equal(db.prepare("SELECT 1 FROM afterz_vip_offers").get(),undefined);
  assert.equal((await api(2,room)).role,"pending");
  await api(1,"/vip/2",{},200,"DELETE");
  await api(1,"/vip/2",{autoInvite:true},404,"PATCH");
  await api(1,"/vip/2",{},200,"PUT");
  assert.equal((await api(2,"/"+initial.id+"/request",agree)).status,"pending");
});

test("VIP approval respects name and rules, capacity, explicit attendance, revocation and blocks",async t=>{
  const {api,db,create,access}=await setup(t);
  for (const member of [2,3]) {
    await api(1,"/vip/"+member,{},200,"PUT");
    await api(1,"/vip/"+member,{autoInvite:true,autoApprove:true},200,"PATCH");
  }
  const {id}=await create({capacity:1}),room="/"+id,location=room+"/chat/location";
  await api(1,location,{confirm:true,address:"123 Private Street"},200,"PUT");
  await api(2,room+"/request",{...agree,confirmed18:false},400);
  await api(2,room+"/request",{...agree,agreeRules:false},400);
  await api(2,room+"/request",{...agree,profileConsent:"alias"},400);
  const alias={...agree,profileConsent:"alias",privateCard:{alias:"Fox"}};
  assert.equal((await api(2,room+"/request",alias)).status,"accepted");
  assert.equal((await api(2,room+"/request",alias)).status,"accepted");
  assert.equal((await api(3,room+"/request",agree)).status,"waitlisted");
  await api(3,room+"/confirm",{},403);
  const {requests}=await api(1,room);
  assert.equal(requests[0].name,"Fox");
  assert.equal(requests[0].confirmedAt,null);
  assert.doesNotMatch(JSON.stringify(requests[0]),/visitor|Private account|"userId":2/);
  assert.equal((await api(2,location)).location,null);
  assert.equal(access(id,2),undefined);
  assert.equal((await api(2,room)).instructions,undefined);
  await api(2,room+"/confirm",{});
  assert.equal(access(id,2)?.sharedName,"Fox");
  assert.equal((await api(2,location)).location.address,"123 Private Street");
  await api(1,room+"/guests/"+requests[0].userId,{status:"revoked"});
  await api(2,room+"/request",alias,403);
  await api(2,location,undefined,403);
  assert.equal(access(id,2),undefined);
  assert.equal((await api(3,room)).role,"pending");
  db.exec("INSERT INTO member_blocks VALUES(3,1)");
  await api(3,room,undefined,404);
  assert.equal(db.prepare("SELECT 1 FROM afterz_vip_choices WHERE member_id=3").get(),undefined);
  assert.equal(db.prepare("SELECT 1 FROM afterz_vip_offers WHERE member_id=3").get(),undefined);
  await api(1,room+"/close",{});
  assert.equal(db.prepare("SELECT 1 FROM afterz_vip_offers").get(),undefined);
});

test("An event opt-out suppresses linked VIP offers and shadow-hidden people get no automatic access", async t=>{
  const {api,db,create}=await setup(t);
  await api(1,"/vip/2",{},200,"PUT");
  await api(1,"/vip/2",{autoInvite:true,autoApprove:true},200,"PATCH");
  db.exec("INSERT INTO afterz_adult_members VALUES(2,1); INSERT INTO afterz_consent VALUES(65,2,'rsvp',0)");
  await create({eventId:65,occurrence:"2026-12-13",vibe:"party"});
  assert.deepEqual(await api(2,""),[]);
  db.exec("UPDATE users SET shadow_banned=1 WHERE id=2");
  const {id}=await create();
  assert.deepEqual(await api(2,""),[]);
  assert.equal((await api(2,"/"+id+"/request",agree)).status,"pending");
});

test("Only eligible approved guests get a private host closure notice, exactly once",async t=>{
  const {api,db,create,notices}=await setup(t);
  const {id}=await create(),room="/"+id;
  for (const user of [2,3,4]) await api(user,room+"/request",agree);
  for (const user of [2,3]) await api(1,room+"/guests/"+user,{status:"accepted"});
  db.exec("INSERT INTO member_blocks VALUES(3,1)");
  notices.length=0;
  await api(2,room+"/close",{},403);
  assert.deepEqual(notices,[]);
  await api(1,room+"/close",{});
  await api(1,room+"/close",{},404);
  assert.deepEqual(notices.map(n=>[n.to,n.subject]),[[2,"Gathering closed"]]);
  assert.doesNotMatch(JSON.stringify(notices),/Night owls|Hawthorne|4431|visitor|Private account/);
  assert.ok(!JSON.stringify(notices).includes(id));
});
