import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import session from "express-session";
import Database from "better-sqlite3";
import { registerZayLive } from "./zayLive";

async function room() {
  const app = express();
  let now = Date.parse("2026-12-04T05:59:28-08:00");
  let blocked = false;
  const users = [1,2,3].map(id=>({id, username:"member"+id, displayName:"Name"+id, status:"active", shadowBanned:false}));
  app.use(express.json(),session({secret:"local test session",saveUninitialized:false,resave:false}));
  app.post("/test", (req,res)=>{
    const id = req.body.id;
    req.session.userId = id;
    if(req.body.adult) req.session.zaydarkMapConsent = {userId:id,version:"zaydark18/v1",confirmedAt:new Date(now).toISOString()};
    res.json({});
  });
  const db = new Database(":memory:");
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, status TEXT DEFAULT 'active', shadow_banned INTEGER DEFAULT 0); INSERT INTO users(id) VALUES(1),(2),(3)");
  registerZayLive(app,{getUserById:id=>users[id-1],isMemberInteractionBlocked:()=>blocked},db,()=>now);
  db.exec("INSERT INTO zaydark_aliases(user_id,alias) SELECT id,'@Fox'||id FROM users");
  app.post("/api/auth/logout", (req,res)=>req.session.destroy(()=>res.json({})));
  const server=app.listen(0,"127.0.0.1");
  await new Promise<void>(r=>server.once("listening",r));
  const origin="http://127.0.0.1:"+(server.address() as {port:number}).port;
  async function login(id:number,adult=true) {
    const auth=await fetch(origin+"/test",{method:"POST",body:JSON.stringify({id,adult}),headers:{"Content-Type":"application/json"}});
    const cookie=auth.headers.get("set-cookie")?.split(";")[0]||"";
    const token=randomUUID();
    return async(action:string, extra: Record<string,unknown>={}, site=origin)=>{
      const logout=action==="logout";
      const res=await fetch(origin+(logout?"/api/auth/logout":"/api/maps/v1/zaydark/live"),{
        method:"POST",headers:{cookie,origin:site,"Content-Type":"application/json"},
        body:JSON.stringify({action,token,shareAlias:true,name:"@Fox"+id,account:id,...extra}),
      });
      if(!logout)assert.equal(res.headers.get("cache-control"),"private, no-store");
      return {status:res.status,...await res.json()};
    };
  }
  return {login,users,db,now:()=>now,block:(v:boolean)=>blocked=v,tick:(n:number)=>now+=n,
    close:()=>{server.closeAllConnections();server.close();db.close()}};
}

test("Live requires same-origin, active account, session consent, current name and deliberate disclosure",async t=>{
  const r=await room();t.after(r.close);
  assert.equal((await (await r.login(0))("start")).status,401);
  assert.equal((await (await r.login(1,false))("start")).status,403);
  const a=await r.login(1);
  assert.equal((await a("start",{},"https://other.example")).status,403);
  assert.equal((await a("start",{shareAlias:false})).status,403);
  assert.equal((await a("start",{name:"old"})).status,403);
  assert.equal((await a("pulse")).status,410);
  r.users[0].status="suspended";
  assert.equal((await a("start")).status,403);
});
test("Only simultaneous reciprocal likes disclose handles, blocks remove matches and choices",async t=>{
  const r=await room();t.after(r.close);
  const a=await r.login(1), b=await r.login(2);
  assert.equal((await a("start")).next,null);
  const cardA=(await b("start")).next;
  assert.deepEqual(Object.keys(cardA).sort(),["card","name"]);
  const cardB=(await a("pulse")).next;
  assert.deepEqual((await a("like",cardB)).matches,[]);
  assert.deepEqual((await b("pulse")).matches,[]);
  assert.equal((await b("like",cardA)).matches[0].username,"member1");
  assert.equal((await a("pulse")).matches[0].username,"member2");
  r.block(true);
  assert.deepEqual((await a("pulse")).matches,[]);
  assert.equal((await b("pulse")).next,null);
  r.block(false);
  assert.deepEqual((await b("pulse")).matches,[]);
  await a("pass",cardB);
  assert.equal((await a("pulse")).next,null);
  assert.deepEqual((await b("like",cardA)).matches,[]);
  await a("logout");
  assert.equal((await b("pulse")).next,null);
});
test("Live expires on stop, logout, suspended peer, missed heartbeat and 6am Pacific",async t=>{
  const r=await room();t.after(r.close);
  const a=await r.login(1), b=await r.login(2);
  await a("start");await b("start");
  await (await r.login(1))("logout");
  assert.equal((await b("pulse")).next.name,"@Fox1");
  await a("logout");
  assert.equal((await b("pulse")).next,null);
  const c=await r.login(3);
  await c("start");r.users[2].shadowBanned=true;
  assert.equal((await b("pulse")).next,null);
  r.users[2].shadowBanned=false;
  await c("start");await c("stop");
  assert.equal((await c("pulse")).status,410);
  assert.equal((await c("start")).status,403);
  r.tick(20_001);
  assert.equal((await b("pulse")).status,410);
  await b("start");r.tick(12000);
  assert.equal((await b("pulse")).status,410);
});

test("Swipez counts both choices exactly once per valid card, across logins until Pacific midnight",async t=>{
  const r=await room(); t.after(r.close);
  r.tick(Date.parse("2026-12-04T23:59:59-08:00") - r.now());
  let a=await r.login(1);
  assert.deepEqual((await a("start")).swipes,{limit:10,left:10});
  const b=await r.login(2);
  await b("start");
  const blocked=(await a("pulse")).next;
  r.block(true);
  assert.equal((await a("like",blocked)).swipes.left,10);
  r.block(false);
  assert.equal((await a("pass",{card:"invalid"})).swipes.left,10);
  for(let n=1;n<=10;n++){
    const card=(await a("pulse")).next;
    const result=await a(n%2?"pass":"like",card);
    assert.equal(result.applied,true);
    assert.equal(result.swipes.left,10-n);
    assert.equal((await a("like",card)).swipes.left,10-n);
    await (await r.login(2))("start");
  }
  await a("logout");
  a=await r.login(1);
  const capped=await a("start");
  assert.deepEqual(capped.swipes,{limit:10,left:0});
  assert.equal(capped.next,null);
  assert.equal((await a("like",blocked)).applied,false);
  r.tick(1000);
  const reset=await a("pulse");
  assert.deepEqual(reset.swipes,{limit:10,left:10});
  assert.equal((await a("pass",reset.next)).swipes.left,9);
  assert.deepEqual(r.db.prepare("SELECT * FROM zaydark_daily_swipes").all(),[{user_id:1, day:"2026-12-05", total:1}]);
});

test("only a current City Chat moderator gets a total of 25, never an extra batch of swipes",async t=>{
  const r=await room();t.after(r.close);
  const a=await r.login(1);
  await a("start");
  const seat=r.db.prepare("INSERT INTO chat_mod_seats(room,member,expires) VALUES (?,1,?)");
  seat.run("event:2",r.now()+12345);
  assert.equal((await a("pulse")).swipes.limit,10);
  seat.run("city",r.now()+1000);
  for(let n=1;n<=25;n++){
    await (await r.login(2))("start");
    const card=(await a("pulse")).next;
    const res=await a(n%2?"pass":"like",card);
    assert.equal(res.applied,true);
    assert.deepEqual(res.swipes,{limit:25,left:25-n});
  }
  await (await r.login(2))("start");
  assert.equal((await a("pulse")).next,null);
  r.tick(1000);
  assert.deepEqual((await a("pulse")).swipes,{limit:10,left:0});
  r.db.prepare("UPDATE chat_mod_seats SET expires=? WHERE room='city'").run(r.now()+10000);
  assert.deepEqual((await a("pulse")).swipes,{limit:25,left:0});
});

test("Swipez rechecks both audiences before showing, matching or spending a decision", async t=>{
  const r=await room();t.after(r.close);
  const {emptyIdentity}=await import("../shared/discoveryIdentity");
  const a=await r.login(1), b=await r.login(2);
  await a("start");
  const oldA=(await b("start")).next,oldB=(await a("pulse")).next;
  const write=r.db.prepare("INSERT OR REPLACE INTO discovery_identity VALUES(?,?,1)");
  const owner=emptyIdentity(),peer=emptyIdentity();
  owner.audience.genders=["Nonbinary"];
  owner.answers.sexualities=[{value:"Questioning",show:false},{value:"Not into labels",show:true}];
  owner.shareOnLive=true;
  write.run(1,JSON.stringify(owner));
  assert.equal((await a("pulse")).next,null);
  assert.equal((await b("pulse")).next,null);
  assert.equal((await a("pass",oldB)).applied,false);
  assert.equal((await b("like",oldA)).swipes.left,10);
  peer.answers.genders=[{value:"Nonbinary",show:true}];
  write.run(2,JSON.stringify(peer));
  const visible=(await b("pulse")).next;
  assert.deepEqual(visible.answers,["Not into labels"]);
  await b("like",visible);
  assert.equal((await a("like",oldB)).matches.length,1);
  peer.audience.ages=["30–34"];
  write.run(2,JSON.stringify(peer));
  assert.equal((await b("pulse")).matches.length,0);
  assert.equal((await a("pulse")).matches.length,0);
});
