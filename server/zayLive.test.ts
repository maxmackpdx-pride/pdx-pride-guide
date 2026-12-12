import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import session from "express-session";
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
  registerZayLive(app,{getUserById:id=>users[id-1],isMemberInteractionBlocked:()=>blocked},()=>now);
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
        body:JSON.stringify({action,token,shareDisplayName:true,name:"Name"+id,account:id,...extra}),
      });
      if(!logout)assert.equal(res.headers.get("cache-control"),"private, no-store");
      return {status:res.status,...await res.json()};
    };
  }
  return {login,users,block:(v:boolean)=>blocked=v,tick:(n:number)=>now+=n,
    close:()=>{server.closeAllConnections();server.close()}};
}

test("Live requires same-origin, active account, session consent, current name and deliberate disclosure",async t=>{
  const r=await room();t.after(r.close);
  assert.equal((await (await r.login(0))("start")).status,401);
  assert.equal((await (await r.login(1,false))("start")).status,403);
  const a=await r.login(1);
  assert.equal((await a("start",{},"https://other.example")).status,403);
  assert.equal((await a("start",{shareDisplayName:false})).status,403);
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
  assert.equal((await b("pulse")).next.name,"Name1");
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
