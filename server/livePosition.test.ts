import assert from "node:assert/strict";
import {test, type TestContext} from "node:test";
import type {AddressInfo} from "node:net";
import express from "express";
import Database from "better-sqlite3";
import {registerLivePosition, type Reminder} from "./livePosition";
import {ensureDarkPartyTables} from "./zaydarkParties";
import {ensureSeatKeys} from "./eventPlanning";
import {prepareDoors} from "./afterzDoors";
import {registerRidePreference,rideMatch,sharedRideFriends} from "./rideAudience";
import {setRideAudienceOptIn} from "./discoveryIdentity";

async function fixtures(t:TestContext){
  const db=new Database(":memory:");
  const start=Date.parse("2026-12-13T20:00:00-08:00"),m=60000;
  let now=start-31*m;
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,display_name TEXT,status TEXT DEFAULT 'active',shadow_banned INTEGER DEFAULT 0);
    CREATE TABLE member_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);
    CREATE TABLE follow_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);
    CREATE TABLE follows(follower_user_id INTEGER, following_user_id INTEGER);
    CREATE TABLE afterz_gatherings(id TEXT PRIMARY KEY,host_id INTEGER,closes_at INTEGER);
    CREATE TABLE afterz_guests(gathering_id TEXT,user_id INTEGER,status TEXT);
    CREATE TABLE afterz_plans(gathering_id TEXT,plan TEXT);
    CREATE TABLE afterz_guest_cards(gathering_id TEXT,user_id INTEGER,alias TEXT);
    CREATE TABLE event_ride_offers(id INTEGER PRIMARY KEY,driver_id INTEGER,event_id INTEGER,occurrence TEXT);
    CREATE TABLE night_ride_plans(offer_id INTEGER,kind TEXT,leave_by INTEGER,departed INTEGER);
    CREATE TABLE event_ride_requests(offer_id INTEGER,rider_id INTEGER,accepted INTEGER);
    CREATE TABLE ride_needs(id INTEGER PRIMARY KEY,user_id INTEGER,expires_at INTEGER);
    CREATE TABLE ride_need_responses(need_id INTEGER,driver_id INTEGER,created_at INTEGER,arrived_at INTEGER,share_nonce TEXT);`);
  for(let id=1;id<=10;id++)db.prepare("INSERT INTO users(id,username,display_name) VALUES(?,?,?)").run(id,"test"+id,"Public"+id);
  ensureSeatKeys(db);ensureDarkPartyTables(db);prepareDoors(db);
  db.prepare("INSERT INTO zd_parties(id,host_id,host_name,title,starts_at,closes_at,address,request_key) VALUES('zd',1,'Host','Private',?,?,'private address','unique')").run(start,start+3*60*m);
  db.exec(`INSERT INTO zd_party_members(party_id,user_id,member_key,shared_name,role) VALUES('zd',2,'b','Guest A','guest'),('zd',3,'c','Greeter','cohost'),('zd',4,'d','Guest B','guest');
    INSERT INTO afterz_guests VALUES('a',2,'accepted');
    INSERT INTO afterz_plans VALUES('a','{"guestProfile":"zaydark"}');
    INSERT INTO afterz_guest_cards VALUES('a',2,'Guest alias');
    INSERT INTO afterz_location_members VALUES('a',2,'abc');
    INSERT INTO event_ride_offers VALUES(1,1,2,'2026-12-13');
    INSERT INTO event_ride_requests VALUES(1,2,1),(1,3,0),(1,4,1);
    INSERT INTO ride_need_responses VALUES(8,1,10,NULL,'first'),(8,3,10,NULL,'second')`);
  db.prepare("INSERT INTO afterz_gatherings VALUES('a',1,?)").run(start+3*60*m);
  db.prepare("INSERT INTO afterz_doors(gathering_id,starts_at,rules,instructions) VALUES('a',?,'','')").run(start);
  db.prepare("INSERT INTO ride_needs VALUES(8,2,?)").run(start+3*60*m);
  const app=express();app.use(express.json());
  const notices:Reminder[]=[];
  const auth:express.RequestHandler=(req,res,next)=>{
    const userId=Number(req.get("member"));
    if(!userId){res.sendStatus(401);return}
    req.session={userId,zaydarkMapConsent:req.get("consent")==="yes"?{userId,version:"zaydark18/v1",confirmedAt:""}:undefined} as typeof req.session;
    next()
  };
  const controller=registerLivePosition(app,db,auth,input=>notices.push(input),()=>now);
  registerRidePreference(app,db,auth);
  const server=app.listen(0,"127.0.0.1");await new Promise<void>(resolve=>server.once("listening",resolve));
  t.after(()=>{controller.dispose();server.closeAllConnections();server.close();db.close()});
  const root="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  async function call(id:number,path="zd/zd",method="GET",body?:object,status=200,consent=true){
    const route=path==="pref"?"/api/ridez/preference":"/api/live-position/"+path;
    const res=await fetch(root+route,{method,headers:{member:String(id),consent:consent?"yes":"no","content-type":"application/json",origin:root},
      body:body?JSON.stringify({account:id,...body}):undefined});
    const text=await res.text();
    assert.equal(res.status,status,method+" "+route+" "+text.slice(0,90));
    if(method==="GET"&&status===200)assert.match(res.headers.get("cache-control")||"",/no-store/);
    return text?JSON.parse(text):null;
  }
  async function share(id:number,path:string){
    const {token,expires}=await call(id,path,"POST",{consent:true});
    await call(id,path,"PUT",{lat:45.51,lng:-122.65,token});
    return {token,expires};
  }
  return {db,call,share,start,m,notices,tick(offset:number){now=start+offset*m;controller.tick()}};
}
test("private arrival sharing checks account, audience, time, consent, pin freshness and party membership",async t=>{
  const {call,share,start,m,db,tick}=await fixtures(t);
  const path="zd/zd";
  await call(2,path,"POST",{consent:true},404);
  tick(-30);
  await call(2,path,"GET",undefined,404,false);
  await call(2,path,"POST",{account:4,consent:true},404);
  await call(2,path,"POST",{consent:false},400);
  await call(1,path,"POST",{consent:true},404);
  const {token,expires}=await share(2,path);
  assert.equal(expires,start+30*m);
  await call(4,path,"PUT",{token,lat:2,lng:3},404);
  await call(2,path,"PUT",{token,lat:91,lng:3},400);
  assert.equal((await call(1)).points[0].name,"Guest A");
  assert.equal((await call(3)).points.length,1);
  assert.deepEqual((await call(4)).points,[]);
  await call(5,path,"GET",undefined,404);
  db.exec("INSERT INTO member_blocks VALUES(3,2)");
  assert.deepEqual((await call(3)).points,[]);
  tick(-28);
  assert.deepEqual((await call(1)).points,[]);
  await call(2,path,"PUT",{token,lat:45,lng:-122});
  db.exec("UPDATE zd_party_members SET member_key='new' WHERE user_id=2");
  assert.deepEqual((await call(1)).points,[]);
  await call(2,path,"PUT",{token,lat:45,lng:-122},404);
  await share(2,path);
  db.exec("UPDATE zd_party_members SET arrived_at=42 WHERE user_id=2");
  assert.deepEqual((await call(1)).points,[]);
});
test("Afterz shares carry the private alias. Linked event opens at event start. Cutoff and admission stop sharing",async t=>{
  const {call,share,start,m,db,tick}=await fixtures(t);
  const path="afterz/a";
  tick(-61);await call(2,path,"POST",{consent:true},404);
  tick(-60);
  await call(2,path,"GET",undefined,404);
  await call(2,path,"POST",{consent:true},404);
  db.prepare("INSERT INTO afterz_confirmations VALUES('a',2,?)").run(start-60*m);
  await share(2,path);
  assert.equal((await call(1,path)).points[0].name,"Guest alias");
  await call(2,path,"DELETE",undefined,204);
  assert.deepEqual((await call(1,path)).points,[]);
  db.prepare("UPDATE afterz_doors SET event_starts_at=?,cutoff_at=?").run(start-90*m,start-45*m);
  tick(-91);await call(2,path,"POST",{consent:true},404);
  tick(-90);assert.equal((await share(2,path)).expires,start-45*m);
  db.exec("INSERT INTO afterz_admitted VALUES('a',2,42)");
  assert.deepEqual((await call(1,path)).points,[]);
  tick(-45);await call(2,path,"GET",undefined,404);
});
test("private reminders are idempotent, point at the right room, and carry no location or names",async t=>{
  const {tick,notices}=await fixtures(t);
  tick(-31);assert.equal(notices.length,0);
  tick(-30);tick(-29);
  assert.equal(notices.length,3);
  assert.equal(notices.filter(n=>n.navigate==="/b?drawer=zaydark&night=zd&share=1").length,2);
  tick(29);tick(30);tick(31);
  assert.equal(notices.filter(n=>n.navigate==="/?drawer=afterz&gathering=a&share=1").length,2);
  assert.equal(notices.length,4);
  for(const n of notices){assert.deepEqual(n.title,"Still coming?");assert.doesNotMatch(n.body,/Guest|private|Afterz|ZayDark|Public/) }
});
test("ride positions go only to matched participants and expire in one hour or on withdrawal",async t=>{
  const {db,tick,call,share}=await fixtures(t);
  const path="ride/1";tick(0);
  await share(2,path);
  assert.equal((await call(1,path)).points.length,1);
  assert.equal((await call(4,path)).points.length,0);
  await call(3,path,"GET",undefined,404);
  await share(1,path);
  assert.equal((await call(2,path)).points.length,1);
  db.exec("DELETE FROM event_ride_requests WHERE rider_id=2; INSERT INTO event_ride_requests VALUES(1,2,1)");
  assert.equal((await call(2,path)).points.length,0);
  assert.equal((await call(2,path)).activeUntil,null);
  assert.equal((await call(1,path)).points.length,0);
  tick(60);assert.equal((await call(1,path)).activeUntil,null);
  await share(2,"pickup/8:test1");
  assert.equal((await call(1,"pickup/8:test1")).points.length,1);
  assert.equal((await call(3,"pickup/8:test3")).points.length,0);
  db.exec("UPDATE ride_need_responses SET share_nonce='replacement' WHERE driver_id=1");
  assert.equal((await call(1,"pickup/8:test1")).points.length,0);
  db.exec("UPDATE ride_need_responses SET arrived_at=1");
  await call(1,"pickup/8:test1","GET",undefined,404);
});
test("driver matching requires opt-in or explicit rider consent plus five genuine, unblocked, mutual friends",async t=>{
  const {db,call}=await fixtures(t);
  await call(2,"pref","PUT",{account:1,preference:"circle"},400);
  await call(2,"pref","PUT",{preference:"circle"});
  assert.equal(rideMatch(db,2,1),false);
  setRideAudienceOptIn(db,1,true);
  assert.equal(rideMatch(db,2,1),true);
  setRideAudienceOptIn(db,1,false);
  for(let i=4;i<=8;i++){
    for(const actor of [1,2])db.prepare("INSERT INTO follows VALUES (?,?),(?,?)").run(i,actor,actor,i);
  }
  assert.equal(rideMatch(db,2,1),false);
  await call(2,"pref","PUT",{preference:"shared"});
  assert.equal(sharedRideFriends(db,2,1),5);
  assert.equal(rideMatch(db,2,1),true);
  db.exec("INSERT INTO member_blocks VALUES (4,1)");
  assert.equal(sharedRideFriends(db,2,1),4);
  assert.equal(rideMatch(db,2,1),false);
});
