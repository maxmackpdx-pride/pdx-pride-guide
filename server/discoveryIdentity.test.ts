import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import Database from "better-sqlite3";
import {
  registerDiscoveryIdentity, liveAnswers, mayDiscover, profileAnswers, readIdentity, rideAudienceOptIn, softConnectionFilter,
} from "./discoveryIdentity";
import { emptyIdentity } from "../shared/discoveryIdentity";

const discovery = "/api/users/me/discovery";
const rides = "/api/users/me/ride-audience";

async function setup() {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,pronouns TEXT);
    INSERT INTO users VALUES(1,'they/them'),(2,NULL),(3,NULL)`);
  const app = express();
  app.use(express.json());
  registerDiscoveryIdentity(app,db,(req,res,next) => {
    const userId = Number(req.header("Test-User"));
    if (!userId) return res.sendStatus(401);
    req.session = {userId} as never;
    next();
  },(res,_name,f) => {
    if(f.pronouns !== "moderated") return false;
    res.status(400).end();
    return true;
  });
  const server = app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+(server.address() as {port:number}).port;
  async function call(id:number, path=discovery, payload?:unknown, origin=base) {
    const r=await fetch(base+path,{method:payload?"PUT":"GET",headers:{
      "Test-User":String(id),"Content-Type":"application/json",origin,
    },body:payload?JSON.stringify(payload):undefined});
    if(id) assert.equal(r.headers.get("Cache-Control"),"private, no-store");
    return {status:r.status, json:await r.json().catch(()=>null)};
  }
  return {db,call,stop:()=>{server.closeAllConnections();server.close();db.close()}};
}

test("owner-only answers, independent visibility and public pronouns stay consistent",async t=>{
  const {db,call,stop}=await setup();t.after(stop);
  assert.equal((await call(0)).status,401);
  const mine=(await call(1)).json;
  assert.deepEqual(mine.identity.pronouns,{value:"they/them",show:true});
  assert.deepEqual((await call(2)).json.identity,emptyIdentity());
  mine.identity.answers.sexualities=[{value:"Questioning",show:false},{value:"Bisexual",show:true}];
  mine.identity.pronouns.show=false;
  assert.equal((await call(2,discovery,mine)).status,403);
  assert.equal((await call(1,discovery,mine,"https://other.example")).status,403);
  const result=await call(1,discovery,mine);
  assert.equal(result.status,200);
  assert.deepEqual(result.json.identity,mine.identity);
  assert.equal((await call(1,discovery,mine)).status,409);
  assert.deepEqual((await call(2)).json.identity,emptyIdentity());
  assert.deepEqual(profileAnswers(db,1),["Bisexual"]);
  assert.deepEqual(liveAnswers(db,1,readIdentity(db,1)),[]);
  assert.equal(db.prepare("SELECT pronouns FROM users WHERE id=1").pluck().get(),null);
  result.json.identity.shareOnLive=true;
  result.json.identity.pronouns.show=true;
  assert.equal((await call(1,discovery,result.json)).status,200);
  assert.deepEqual(liveAnswers(db,1,readIdentity(db,1)),["they/them","Bisexual"]);
  result.json.identity.pronouns.value="moderated";
  result.json.revision++;
  assert.equal((await call(1,discovery,result.json)).status,400);
  assert.equal(db.prepare("SELECT pronouns FROM users WHERE id=1").pluck().get(),"they/them");
});

test("wrong filters or exact ages never persist and hidden traits require private matching opt-in",async t=>{
  const {db,call,stop}=await setup();t.after(stop);
  const mine=(await call(1)).json;
  mine.identity.directory="audience";
  for(const extra of [{race:["any"]},{income:["high"]},{transportation:["car"]},{ages:["25"]}]) {
    const copy=structuredClone(mine);
    Object.assign(copy.identity.audience,extra);
    assert.equal((await call(1,discovery,copy)).status,400);
  }
  mine.identity.audience.genders=["Woman","Nonbinary"];
  mine.identity.audience.ages=["25–29"];
  const result=await call(1,discovery,mine);
  assert.equal(result.status,200);
  const peer=(await call(2)).json;
  peer.identity.answers.genders=[{value:"Nonbinary",show:false}];
  peer.identity.answers.ages=[{value:"25–29",show:true}];
  const update=(await call(2,discovery,peer)).json;
  assert.equal(mayDiscover(db,1,2),false);
  update.identity.matchPrivately=true;
  assert.equal((await call(2,discovery,update)).status,200);
  assert.equal(mayDiscover(db,1,2),true);
  assert.equal(mayDiscover(db,1,3),false);
  assert.deepEqual(profileAnswers(db,2),["25–29"]);
  result.json.identity.directory="off";
  assert.equal((await call(1,discovery,result.json)).status,200);
  assert.equal(mayDiscover(db,1,2),false);
  assert.equal(mayDiscover(db,1,1),true);
});

test("soft launch suggestions respect the audience without dropping real follows",async t=>{
  const {db,call,stop}=await setup();t.after(stop);
  db.exec("CREATE TABLE follows(follower_user_id INTEGER,following_user_id INTEGER)");
  const mine=(await call(1)).json;
  mine.identity.directory="audience";
  mine.identity.audience.ages=["25–29"];
  assert.equal((await call(1,discovery,mine)).status,200);
  const following=softConnectionFilter(db,2,"following");
  const followers=softConnectionFilter(db,2,"followers");
  assert.equal(following({id:1}),false);
  assert.equal(followers({id:1}),false);
  assert.equal(following({id:3}),true);
  db.exec("INSERT INTO follows VALUES(2,1)");
  assert.equal(following({id:1}),true);
  assert.equal(followers({id:1}),false);
  const peer=(await call(2)).json;
  peer.identity.answers.ages=[{value:"25–29",show:true}];
  assert.equal((await call(2,discovery,peer)).status,200);
  assert.equal(softConnectionFilter(db,2,"followers")({id:1}),true);
});

test("driver opt-in is explicit, session-bound, unrelated to identity and reversible", async t=>{
  const {db,call,stop}=await setup();t.after(stop);
  const mine=(await call(1)).json;
  mine.identity.answers.genders=[{value:"Woman",show:true}];
  await call(1,discovery,mine);
  assert.deepEqual((await call(1,rides)).json,{enabled:false});
  assert.equal((await call(2,rides,{account:1,enabled:true})).status,403);
  assert.equal((await call(1,rides,{account:1,enabled:"yes"})).status,400);
  assert.deepEqual((await call(1,rides,{account:1,enabled:true})).json,{enabled:true});
  assert.equal(rideAudienceOptIn(db,1),true);
  assert.deepEqual((await call(2,rides)).json,{enabled:false});
  await call(1,rides,{account:1,enabled:false});
  assert.equal(rideAudienceOptIn(db,1),false);
});
