import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import Database from "better-sqlite3";
import express from "express";
import {registerEventTimeEditor} from "./eventTimeEditor";
import type {IStorage} from "./storage";

async function setup(t:TestContext){
  const db=new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);
    INSERT INTO users VALUES(1),(2);
    CREATE TABLE events(id INTEGER PRIMARY KEY,title TEXT,venueName TEXT,dateStart TEXT,dateEnd TEXT,
      updatedAt INTEGER DEFAULT 1,status TEXT DEFAULT 'LIVE',isPublic INTEGER DEFAULT 1,isPrivate INTEGER DEFAULT 0);
    CREATE TABLE agent_event_series(series_key TEXT,active INTEGER,exception_dates_json TEXT);
    CREATE TABLE agent_event_occurrences(series_key TEXT,event_id INTEGER,occurrence_date TEXT,status TEXT);
    INSERT INTO agent_event_series VALUES ('phase',1,'["2031-01-04"]');
    CREATE TABLE attendances(event_id INTEGER,user_id INTEGER,is_active INTEGER,expires_at TEXT);
    INSERT INTO attendances VALUES
      (7,1,1,NULL),(7,3,1,NULL),(7,4,1,NULL),(8,3,1,NULL),(8,5,1,NULL),(9,3,1,NULL),
      (9,6,0,NULL),(9,7,1,'2019-01-01'),(9,8,1,NULL),(9,9,1,NULL),(9,10,1,NULL),(9,11,1,NULL),(9,100,1,NULL),(9,101,1,NULL);
    CREATE TABLE event_gig_links(event_id INTEGER,occurrence TEXT,gig_id INTEGER);
    CREATE TABLE gig_agreements(id INTEGER,gig_id INTEGER,version INTEGER,active TEXT);
    INSERT INTO event_gig_links VALUES(7,'2030-12-14',41);
    INSERT INTO gig_agreements VALUES(17,41,1,'9 PM set');
    CREATE TABLE inbox(recipient INTEGER,body TEXT,context INTEGER);
  `);
  for(const [index,day] of ["2030-12-07","2030-12-14","2030-12-21","2030-12-28","2031-01-04",
    "2031-01-11","2031-01-18","2030-03-10"].entries()){
    db.prepare("INSERT INTO events(id,title,venueName,dateStart,dateEnd) VALUES(?,'Phase','Alder Hall',?,?)")
      .run(index+6,day+"T21:00",day+"T23:00");
    if(index<=5) db.prepare("INSERT INTO agent_event_occurrences VALUES('phase',?,?,?)")
      .run(index+6,day,index===5 ? "pending":"confirmed");
  }
  const flags={fail:false,revoked:0};
  const getEvent=(id:number)=>db.prepare("SELECT * FROM events WHERE id=?").get(id);
  const storage={
    getEvent,
    isUserEventHost:(id:number,actor:number)=>[1,2].includes(actor) && flags.revoked!==id,
    getUserById:(id:number)=>({id,status:id===8?"inactive":"active",calmMode:id===9}),
    getNotificationPrefs:(id:number)=>({my_events:id!==10}),
    isMemberInteractionBlocked:(from:number,id:number)=>id===11 || (from===100 && id===101),
    resolveGuideAdminUser:()=>({id:100}),
    updateEvent:(id:number,data:{dateStart:string},meta:{source:string})=>{
      assert.equal(meta.source,"human");
      assert.deepEqual(Object.keys(data),["dateStart"]);
      db.prepare("UPDATE events SET dateStart=?,updatedAt=updatedAt+1 WHERE id=?").run(data.dateStart,id);
      return getEvent(id);
    },
    sendMessage:(from:number,to:number,_subject:string,body:string,
      opts:{deferPush:boolean;contextId:number;contextType:string})=>{
      assert.equal(from,100);
      assert.ok(opts.deferPush);
      assert.equal(opts.contextType,"HOST_UPDATE");
      db.prepare("INSERT INTO inbox VALUES (?,?,?)").run(to,body,opts.contextId);
      if(flags.fail) throw Error("Inbox unavailable");
    },
  } as unknown as IStorage;
  const app=express();
  app.use(express.json());
  registerEventTimeEditor(app,db,storage,(req,_res,next)=>{
    Object.assign(req,{session:{userId:Number(req.header("viewer"))}});
    next();
  });
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  const address=server.address();
  assert.ok(address && typeof address!=="string");
  const origin="http://127.0.0.1:"+address.port;
  t.after(()=>{server.close();db.close();});
  const request=async(path="",data?:unknown,id=7,actor=1,otherOrigin=false)=>{
    const res=await fetch(origin+"/api/hub/workspace/events/"+id+"/time"+path,{
      headers:{"Content-Type":"application/json",viewer:String(actor),Origin:otherOrigin?"https://example.invalid":origin},
      method:data?"POST":"GET",body:data?JSON.stringify(data):undefined,
    });
    return {status:res.status,body:await res.json()};
  };
  const preview=async(scope="future",time="21:30",id=7)=>request("/preview",{scope,time},id);
  const publish=(token:string,id=7,actor=1)=>request("/publish",{token},id,actor);
  const inbox=()=>db.prepare("SELECT * FROM inbox ORDER BY recipient").all() as {recipient:number;body:string;context:number}[];
  const changed=()=>db.prepare("SELECT id,dateStart,dateEnd FROM events WHERE updatedAt>1 ORDER BY id").all();
  return {db,flags,request,preview,publish,inbox,changed};
}

test("one date updates the Pacific start only, preserves booking terms, and retries exactly once",async t=>{
  const {request,preview,publish,db,changed,inbox}=await setup(t);
  assert.equal((await request()).body.future,true);
  const {status,body}=await preview("one");
  assert.equal(status,200);
  assert.equal(body.bookings,1);
  assert.equal(body.attendees,2);
  assert.equal(body.dates.length,1);
  assert.deepEqual(Object.keys(body).sort(),["attendees","bookings","dates","scope","token"]);
  assert.deepEqual(changed(),[]);
  assert.deepEqual(inbox(),[]);
  assert.equal((await publish(body.token,8)).status,409);
  assert.equal((await publish(body.token,7,2)).status,409);
  const saved=await publish(body.token);
  assert.equal(saved.status,200);
  assert.deepEqual(await publish(body.token),saved);
  assert.deepEqual(changed(),[{id:7,dateStart:"2030-12-15T05:30:00.000Z",dateEnd:"2030-12-14T23:00"}]);
  assert.deepEqual(inbox().map(r=>r.recipient),[3,4]);
  assert.deepEqual(db.prepare("SELECT active,version FROM gig_agreements").get(),{active:"9 PM set",version:1});
});

test("only confirmed future dates, distinct eligible recipients, private date subsets and atomic rollback",async t=>{
  const {flags,preview,publish,changed,inbox}=await setup(t);
  const {body}=await preview();
  assert.deepEqual(body.dates.map((d:{id:number})=>d.id),[7,8,9]);
  assert.equal(body.attendees,3);
  flags.fail=true;
  assert.equal((await publish(body.token)).status,503);
  assert.deepEqual(changed(),[]);
  assert.deepEqual(inbox(),[]);
  flags.fail=false;
  assert.equal((await publish(body.token)).status,200);
  assert.equal(changed().length,3);
  const messages=inbox();
  assert.deepEqual(messages.map(m=>m.recipient),[3,4,5]);
  assert.equal(messages[0].body.split("\n").length,3);
  assert.equal(messages[1].body,"Phase · Dec 14, 2030 at 9:30 PM Pacific");
  assert.equal(messages[2].body,"Phase · Dec 21, 2030 at 9:30 PM Pacific");
  assert.equal(messages[2].context,8);
});

test("reject stale previews, expired previews, unrelated series and changed permissions",async t=>{
  const {db,request,preview,publish,flags,changed}=await setup(t);
  assert.equal((await request("",undefined,7,3)).status,403);
  assert.equal((await request("/preview",{scope:"one",time:"21:30"},7,1,true)).status,403);
  assert.equal((await request("",undefined,12)).body.future,false);
  assert.equal((await preview("future","21:30",12)).status,409);
  const token=(await preview()).body.token;
  flags.revoked=7;
  assert.equal((await publish(token)).status,403);
  flags.revoked=9;
  assert.equal((await publish(token)).status,409);
  assert.equal((await request()).body.future,false);
  flags.revoked=0;
  for(const sql of [
    "UPDATE gig_agreements SET version=version+1",
    "INSERT INTO attendances VALUES(7,12,1,NULL)",
    "UPDATE events SET title='New title' WHERE id=8",
    "UPDATE host_time_previews SET created=0",
    "UPDATE agent_event_occurrences SET status='pending' WHERE event_id=9",
    "UPDATE events SET isPrivate=1 WHERE id=8",
  ]){
    const next=(await preview()).body.token;
    db.exec(sql);
    assert.equal((await publish(next)).status,409,sql);
  }
  assert.deepEqual(changed(),[]);
});

test("invalid wall time, no-op, extra input, invalid duration and aggregate festivals cannot be published",async t=>{
  const {db,request,preview}=await setup(t);
  assert.equal((await preview("all")).status,400);
  assert.equal((await request("/preview",{scope:"one",time:"21:30",dates:[8]})).status,400);
  assert.equal((await preview("one","25:30")).status,400);
  assert.equal((await preview("one","21:00")).status,422);
  assert.equal((await preview("one","23:00")).status,422);
  assert.equal((await preview("one","02:30",13)).status,422);
  db.exec("UPDATE events SET dateEnd='2030-12-18T20:00' WHERE id=7");
  assert.equal((await request()).body.multiDay,true);
  assert.equal((await preview("one")).status,422);
});


test("unchanged linked dates receive no notices but still participate in stale checks",async t=>{
  const {db,preview,publish,inbox,changed}=await setup(t);
  db.exec("UPDATE events SET dateStart='2030-12-21T21:30' WHERE id=8");
  const {body}=await preview();
  assert.deepEqual(body.dates.map((d:{id:number})=>d.id),[7,9]);
  assert.equal(body.attendees,2);
  db.exec("UPDATE agent_event_occurrences SET status='pending' WHERE event_id=8");
  assert.equal((await publish(body.token)).status,409);
  const next=(await preview("one")).body.token;
  db.exec("UPDATE events SET dateStart='2030-12-14T21:30' WHERE id=7");
  assert.equal((await publish(next)).status,409);
  assert.deepEqual(changed(),[]);
  assert.deepEqual(inbox(),[]);
});
