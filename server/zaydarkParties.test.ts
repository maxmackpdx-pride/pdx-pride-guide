import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import session from "express-session";
import Database from "better-sqlite3";
import { darkPartyPath as root, partyBounds } from "../shared/zaydarkParties";
import { darkPartyAccess, darkPartyEvidence, ensureDarkPartyTables } from "./zaydarkParties";
import { capHint, placeMax, validArrivalWindow } from "../shared/partyDoor";
import { partyMessageReport } from "./partyMessageReport";
import { registerMapSocialRoutes } from "./mapSocialRoutes";

const sample = {
  title:"Quiet night", address:"Studio B", start:"2026-12-23T14:00", cohost:"@two",
  placeType:"house", maxGuests:35, neighborhood:"Tabor", doorNotes:"Ring twice", rules:"Ask first",
  end:"2026-12-23T20:00", arriveFrom:"2026-12-23T14:00", arriveBy:"2026-12-23T16:00",
  entryCutoff:"2026-12-23T17:00",types:["Hangout"],
};

async function fixture(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, display_name TEXT,
      status TEXT DEFAULT 'active', shadow_banned INTEGER DEFAULT 0);
    INSERT INTO users(id, username, display_name) VALUES
      (1,'one','One'),(2,'two','Two'),(3,'three','Three'),(4,'four','Four'),(5,'five',NULL);
    CREATE TABLE member_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);`);
  const app = express();
  let now = Date.parse("2026-12-13T14:00:00-08:00");
  app.use(express.json(),session({secret:"test session",resave:false,saveUninitialized:false}));
  app.post("/login",(req,res)=>{req.session.userId=req.body.id;res.sendStatus(204);});
  registerMapSocialRoutes(app,{
    db,now:()=>now,
    getUserById:id=>db.prepare("SELECT id,status,display_name AS displayName FROM users WHERE id=?")
      .get(id) as {id:number;status:string;displayName:string|null},
  });
  const server=app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  t.after(()=>{server.closeAllConnections();server.close();db.close();});
  const base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  async function member(id:number,optIn=true) {
    let cookie="";
    function request(path:string, body?:object, origin=base) {
      return fetch(base+path,{
        method:body?"POST":"GET",
        headers:{Cookie:cookie,Origin:origin,"Content-Type":"application/json"},
        body:body ? JSON.stringify({requestId:randomUUID(),viewerId:id,shareName:["","One","Two","Three","Four"][id],...body}):undefined,
      });
    }
    const login=await request("/login",{id});
    cookie=login.headers.get("set-cookie")!.split(";")[0];
    if(optIn) assert.equal((await request("/api/maps/v1/zaydark/consent",{confirmed18:true})).status,200);
    return async (path="", body?:object, origin?:string)=>{
      const response=await request(root+path,body,origin);
      assert.equal(response.headers.get("cache-control"),"private, no-store");
      return response;
    };
  }
  return {member,db,now:()=>now,setNow:(value:string)=>now=Date.parse(value)};
}

test("ZayDark private night creation enforces consent, identity, same origin and a Pacific 10-day bound",async t=>{
  const {member,setNow}=await fixture(t);
  const optOut=await member(1,false);
  assert.equal((await optOut("",sample)).status,403);
  assert.deepEqual(await (await optOut("?inbox=1")).json(),[]);
  assert.equal((await (await member(5))("",sample)).status,403);
  const host=await member(1);
  assert.equal((await host("",sample,"https://elsewhere.example")).status,403);
  for (const start of ["2026-12-13T13:59","2026-12-23T14:01","2026-12-23T12:30Z","2026-11-31T14:01","garbage"]) {
    assert.equal((await host("",{...sample,start})).status,400,start);
  }
  for (const cohost of ["one","@One","missing","five"]) {
    assert.equal((await host("",{...sample,cohost})).status,400,cohost);
  }
  assert.equal((await host("",{...sample,shareName:""})).status,403);
  assert.equal((await host("",{...sample,viewerId:2})).status,403);
  const payload={...sample,requestId:randomUUID()};
  const {id}=await (await host("",payload)).json();
  assert.ok(id);
  assert.deepEqual(await (await host("",payload)).json(),{id});
  assert.equal((await (await host()).json()).length,1);
  const entry=await (await host("/"+id)).json();
  assert.equal(entry.closesAt,Date.parse("2026-12-24T06:00:00-08:00"));
  setNow("2026-12-24T06:00:00-08:00");
  assert.equal((await host("/"+id)).status,404);
  assert.deepEqual(await (await host("?inbox=1")).json(),[]);
  assert.equal(partyBounds(Date.parse("2026-10-25T15:00:00-07:00")).max,"2026-11-04T15:00");
});

test("one cohost must accept before managing guests, private chat and address remain gated",async t=>{
  const {member,db,setNow}=await fixture(t);
  const host=await member(1), co=await member(2), guest=await member(3), outside=await member(4);
  const {id}=await (await host("",sample)).json();
  const path="/"+id, chat=path+"/chat";
  const invite={action:"invite",username:"three"};
  assert.deepEqual(await (await outside()).json(),[]);
  assert.equal((await outside(path)).status,404);
  assert.equal((await outside(path,{action:"accept"})).status,404);
  assert.equal((await co(path,invite)).status,403);
  assert.equal((await co(chat)).status,403);
  const first=await (await host(path)).json();
  assert.deepEqual(first.members,[]);
  assert.equal(first.invitations[0].name,null);
  assert.equal((await co(path,{action:"accept",agreeRules:true,shareName:"Other"})).status,403);
  const pending=await (await co(path)).json();
  assert.equal(pending.role,"cohost-invite");
  assert.ok(!pending.address && !pending.members);
  assert.deepEqual(await (await co("?inbox=1")).json(),[]);
  const [inviteCard]=await (await co("?inbox=1&invites=1")).json();
  assert.deepEqual(Object.keys(inviteCard).sort(),["closesAt","going","id","role","startsAt"]);
  assert.equal(inviteCard.going,0);
  assert.equal((await host(path,{...invite,cohost:true})).status,409);
  assert.equal((await co(path,{action:"accept"})).status,403);
  assert.equal((await co(path,{action:"accept",agreeRules:true})).status,200);
  assert.equal((await co(path,{action:"close"})).status,403);
  assert.equal((await co(path,{...invite,cohost:true})).status,403);
  assert.equal((await co(path,invite)).status,200);
  assert.equal((await guest(chat,{body:"Before acceptance"})).status,403);
  assert.equal((await guest(path,{action:"request",agreeRules:true,cohost:true})).status,200);
  assert.equal((await guest(chat,{body:"Before approval"})).status,403);
  const request=(await (await host(path)).json()).requests[0];
  assert.equal(request.name,"Three");
  assert.equal((await co(path,{action:"approve",memberKey:request.key})).status,403);
  assert.equal((await host(path,{action:"approve",memberKey:request.key})).status,200);
  assert.equal((await guest(path,{...invite,username:"four"})).status,403);
  const accepted=await (await guest(path)).json();
  assert.equal(accepted.role,"guest");
  assert.equal(accepted.address,undefined);
  assert.equal(accepted.neighborhood,"Tabor");
  assert.equal(accepted.doorNotes,undefined);
  setNow("2026-12-22T13:59:59-08:00");
  assert.equal((await (await guest(path)).json()).address,undefined);
  setNow("2026-12-22T14:00:00-08:00");
  const unlocked=await (await guest(path)).json();
  assert.equal(unlocked.address,sample.address);
  assert.equal(unlocked.doorNotes,sample.doorNotes);
  assert.ok(!accepted.members);
  const current=await (await host(path)).json();
  const memberKey=current.members.find((m:{name:string})=>m.name==="Three").key;
  db.exec("UPDATE users SET display_name='New public name' WHERE id=3");
  const inbox=await (await guest("?inbox=1")).json();
  assert.deepEqual(Object.keys(inbox[0]).sort(),["closesAt","id","startsAt"]);
  const post={body:"See you tonight",requestId:randomUUID()};
  for (let i=0;i<2;i++) assert.equal((await guest(chat,post)).status,200);
  const messages=await (await host(chat)).json();
  assert.equal(messages.length,1);
  assert.equal(messages[0].name,"Three");
  db.exec("INSERT INTO member_blocks VALUES(2,3)");
  assert.deepEqual(await (await co(chat)).json(),[]);
  db.exec("INSERT INTO member_blocks VALUES(1,4)");
  assert.equal((await co(path,{...invite,username:"four"})).status,400);
  assert.equal((await co(path,{action:"remove",userId:3})).status,403);
  assert.equal((await co(path,{action:"remove",memberKey})).status,200);
  assert.equal((await (await host(chat)).json())[0].name,"Former guest");
  assert.equal((await guest(chat)).status,404);
  assert.equal((await guest(path)).status,404);
  assert.deepEqual(await (await guest("?inbox=1")).json(),[]);
  assert.equal((await host(path,{action:"remove",memberKey:first.invitations[0].key})).status,200);
  assert.equal((await co(path,invite)).status,404);
  assert.equal((await host(path,{action:"close"})).status,200);
  assert.equal((await host(chat)).status,404);
  for (const name of ["zd_parties","zd_party_members","zd_party_messages"]) {
    assert.equal(db.prepare("SELECT COUNT(*) FROM "+name).pluck().get(),0);
  }
});

test("declining frees the role and host blocks close access for members",async t=>{
  const {member,db,setNow}=await fixture(t);
  const host=await member(1), no=await member(2), yes=await member(3);
  const path="/"+(await (await host("",{...sample,address:""})).json()).id;
  assert.equal((await no(path,{action:"leave"})).status,200);
  assert.equal((await no(path,{action:"accept"})).status,404);
  assert.equal((await host(path,{action:"invite",username:"three",cohost:true})).status,200);
  assert.equal((await yes(path,{action:"accept",agreeRules:true})).status,200);
  assert.equal((await (await yes(path)).json()).address,undefined);
  setNow("2026-12-22T14:00:00-08:00");
  assert.equal((await yes(path,{action:"address",address:"Not mine to change"})).status,403);
  assert.equal((await host(path,{action:"address",address:"Private building"})).status,200);
  assert.equal((await (await yes(path)).json()).address,"Private building");
  assert.equal((await host(path,{action:"address",address:""})).status,200);
  assert.equal((await (await yes(path)).json()).address,"");
  db.exec("INSERT INTO member_blocks VALUES(3,1)");
  assert.equal((await yes(path)).status,404);
  assert.equal((await yes(path+"/chat")).status,404);
  assert.deepEqual(await (await yes()).json(),[]);
});

test("place limits, rules, entry windows and 6 AM close are enforced server-side", async t => {
  const {member}=await fixture(t);
  const host=await member(1);
  assert.equal(placeMax("house"),100);
  assert.equal(placeMax("hotel"),40);
  assert.equal(placeMax("apartment"),40);
  assert.equal(capHint("house",99),"");
  assert.equal(capHint("apartment",20),"");
  assert.match(capHint("hotel",21),/waitlist.*but you do you boo$/);
  assert.ok(validArrivalWindow({startsAt:1,endsAt:4,arriveFrom:1,arriveBy:3,entryCutoff:3}));
  for(const change of [
    {placeType:"venue"},{placeType:"hotel",maxGuests:41},{placeType:"apartment",maxGuests:41},
    {maxGuests:101},{maxGuests:0},{maxGuests:3.5},{maxGuests:true},{rules:" "},{neighborhood:""},
    {types:["unrecognized"]},{entryCutoff:"2026-12-23T15:00"},{arriveFrom:"2026-12-23T13:45"},
    {arriveBy:"2026-12-23T14:00"},{end:"2026-12-24T06:01"},{end:"2026-12-23T14:00"},
    {end:"2026-12-23T15:00"},{entryCutoff:"2026-12-23T21:00"},{end:"not a time"}
  ]) assert.equal((await host("",{...sample,...change})).status,400,JSON.stringify(change));
  for(const placeType of ["apartment","hotel","house"] as const) {
    const response=await host("",{...sample,placeType,maxGuests:placeMax(placeType)});
    assert.equal(response.status,200);
  }
});

test("an accepted guest can leave, get re-invited under a new key and must agree again. Waitlist promotes only approved requests", async t=>{
  const {member,db,setNow,now}=await fixture(t);
  const host=await member(1), guest=await member(2), next=await member(3), third=await member(4);
  const path="/"+(await (await host("",{...sample,cohost:"",maxGuests:1})).json()).id;
  const request={action:"request",agreeRules:true};
  for (const [username, user] of [["two",guest],["three",next],["four",third]] as const) {
    assert.equal((await host(path,{action:"invite",username})).status,200);
    assert.equal((await user(path,{action:"request",agreeRules:false})).status,403);
    assert.equal((await user(path,request)).status,200);
    const room=await (await user(path)).json();
    assert.equal(room.role,"requested");
    assert.equal(room.address,undefined);
  }
  const hostView=async()=>await (await host(path)).json();
  assert.equal((await hostView()).going,0);
  const [first,second]=(await hostView()).requests;
  const approve=(key:string)=>host(path,{action:"approve",memberKey:key});
  assert.equal((await approve(first.key)).status,200);
  assert.equal((await approve(second.key)).status,200);
  assert.equal((await next(path+"/chat")).status,403);
  assert.equal((await hostView()).waitlist[0].name,"Three");
  assert.equal((await hostView()).members.length,1);
  assert.equal(darkPartyAccess(db,path.slice(1),2,now())?.memberKey,first.key);
  await guest(path+"/chat",{body:"Old name"});
  assert.equal((await guest(path,{action:"leave"})).status,200);
  assert.equal(darkPartyAccess(db,path.slice(1),2,now()),undefined);
  assert.equal((await hostView()).members[0].name,"Three");
  assert.equal((await hostView()).waitlist.length,0);
  assert.equal((await host(path,{action:"invite",username:"two"})).status,200);
  const newKey=(await hostView()).invitations[0].key;
  assert.notEqual(newKey,first.key);
  assert.equal((await guest(path+"/chat")).status,403);
  db.prepare("UPDATE users SET display_name=? WHERE id=2").run("New name");
  assert.equal((await guest(path,{...request,shareName:"New name"})).status,200);
  assert.equal((await approve(first.key)).status,409);
  assert.equal((await next(path,{action:"leave"})).status,200);
  assert.equal((await hostView()).going,0);
  assert.equal((await approve(newKey)).status,200);
  await guest(path+"/chat",{body:"New message"});
  const chat=await (await host(path+"/chat")).json();
  assert.deepEqual(chat.map((row:{name:string})=>row.name),["Former guest","New name"]);
  assert.equal((await guest(path,{action:"confirm"})).status,403);
  setNow("2026-12-23T13:30:00-08:00");
  assert.equal((await guest(path,{action:"confirm"})).status,200);
  assert.ok((await hostView()).members[0].confirmedAt);
  assert.equal((await guest(path,{action:"arrive"})).status,200);
  assert.ok((await hostView()).members[0].arrivedAt);
  setNow("2026-12-23T17:00:00-08:00");
  assert.equal((await approve((await hostView()).requests[0].key)).status,409);
  assert.equal((await guest(path,{action:"arrive"})).status,409);
  assert.equal((await host(path,{action:"invite",username:"three"})).status,409);
  assert.equal((await third(path+"/chat")).status,403);
});

test("only accessible messages can supply report evidence. Cleanup leaves the report snapshot intact",async t=>{
  const {member,db,setNow,now}=await fixture(t);
  const host=await member(1), co=await member(2);
  const {id}=await (await host("",sample)).json();
  const path="/"+id;
  await co(path,{action:"accept",agreeRules:true});
  await co(path+"/chat",{body:"Original message"});
  const [{id:msg}]=await (await host(path+"/chat")).json();
  const snapshot=darkPartyEvidence(db,id,msg,1,now());
  const req={body:{partyMessage:{kind:"zd",partyId:id,messageId:msg}},session:{userId:1,
    zaydarkMapConsent:{userId:1,version:"zaydark18/v1"}},is:()=>true,get:()=>undefined} as any;
  const desk:{body:string;summary:string}[]=[];
  const storage={createOwnerDeskItem:(item:any)=>{desk.push(item);return {id:1};}} as any;
  assert.equal(partyMessageReport(db,storage,req,1,"Review please",now())?.id,1);
  assert.doesNotMatch(desk[0].summary,/Original message/);
  req.session.zaydarkMapConsent=undefined;
  assert.equal(partyMessageReport(db,storage,req,1,"No adult session",now()),undefined);
  assert.ok(snapshot?.includes("Original message"));
  assert.equal(darkPartyEvidence(db,id,msg,3,now()),undefined);
  assert.equal(darkPartyEvidence(db,randomUUID(),msg,1,now()),undefined);
  db.exec("INSERT INTO member_blocks VALUES(1,2)");
  assert.equal(darkPartyEvidence(db,id,msg,1,now()),undefined);
  setNow("2026-12-24T06:00:00-08:00");
  assert.equal(darkPartyEvidence(db,id,msg,1,now()),undefined);
  ensureDarkPartyTables(db);
  db.prepare("DELETE FROM zd_parties WHERE closes_at<=?").run(now());
  assert.equal(db.prepare("SELECT COUNT(*) FROM zd_party_messages").pluck().get(),0);
  assert.equal(desk.length,1);
  assert.match(desk[0].body,/Original message/);
  assert.match(desk[0].body,/Review please/);
});

test("the private vault gates every read, expires and clears photos on leave",async t=>{
  const {default:sharp}=await import("sharp");
  const {member,db,setNow}=await fixture(t);
  const host=await member(1), co=await member(2), other=await member(3);
  const {id}=await (await host("",sample)).json();
  const path="/"+id, vault=path+"/vault";
  const image=(await sharp({create:{width:32,height:32,channels:3,background:"#ffffff"}}).jpeg().withMetadata().toBuffer()).toString("base64");
  const photo={image,minutes:5};
  assert.equal((await co(vault,photo)).status,403);
  assert.equal((await host(vault,{...photo,minutes:300})).status,400);
  assert.equal((await host(vault,{...photo,image:"bad"})).status,400);
  assert.equal((await host(vault,photo)).status,200);
  const [{key}]=await (await host(vault)).json();
  const url=vault+"/"+key;
  assert.equal((await co(url)).status,403);
  assert.equal((await other(url)).status,404);
  assert.equal((await co(path,{action:"accept",agreeRules:true})).status,200);
  const result=await co(url);
  assert.equal(result.status,200);
  assert.equal(result.headers.get("content-type"),"image/jpeg");
  assert.equal((await sharp(Buffer.from(await result.arrayBuffer())).metadata()).exif,undefined);
  assert.equal((await co(url+"/remove",{})).status,404);
  assert.equal((await co(vault,photo)).status,200);
  assert.equal((await co(path,{action:"leave"})).status,200);
  assert.equal((await co(url)).status,404);
  assert.equal((await (await host(vault)).json()).length,1);
  setNow("2026-12-13T14:05:00-08:00");
  assert.deepEqual(await (await host(vault)).json(),[]);
  assert.equal((await host(url)).status,404);
  assert.equal((await host(path,{action:"close"})).status,200);
  assert.equal(db.prepare("SELECT COUNT(*) FROM zd_party_photos").pluck().get(),0);
});

test("an invitation never exposes a legacy street address entered as a neighborhood", async t => {
  const { member, db } = await fixture(t);
  const host = await member(1);
  const invitee = await member(2);
  const neighborhood = "918 Synthetic Street";
  assert.equal((await host("", { ...sample, neighborhood })).status, 400);
  const created = await host("", sample);
  assert.equal(created.status, 200);
  const { id } = await created.json();
  db.prepare("UPDATE zd_parties SET neighborhood=? WHERE id=?").run(neighborhood, id);
  const preview = await invitee("/" + id);
  assert.equal(preview.status, 200);
  const body = await preview.json();
  assert.equal(body.neighborhood, "");
  assert.doesNotMatch(JSON.stringify(body), /918 Synthetic Street|Studio B|Ring twice/);
});
