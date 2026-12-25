import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import Database from "better-sqlite3";
import type { AddressInfo } from "node:net";
import type { IStorage } from "./storage";
import { registerHostPush } from "./hostPush";

test("host push enforces audience, consent, permissions, tier, cooldown and request idempotency",async t => {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);
    CREATE TABLE events(id INTEGER PRIMARY KEY);
    CREATE TABLE follows(following_user_id INTEGER, follower_user_id INTEGER);
    INSERT INTO follows VALUES(2,3),(2,4),(2,5);
    INSERT INTO users VALUES(1),(2),(3),(4),(5),(6),(7);
    INSERT INTO events VALUES(10),(11);
    CREATE TABLE attendances(event_id INTEGER,user_id INTEGER,is_active INTEGER,expires_at TEXT);
    INSERT INTO attendances VALUES(10,3,1,NULL),(10,4,1,NULL),(10,5,1,NULL),(10,6,0,NULL);
  `);
  let visible=true, simulateOffline=false, loseReply=false, touchFails=false;
  let pauseSend: Promise<void> | null = null, attempts=0;
  const users=[1,2,3,4,5,6,7].map(id=>({id,username:`member${id}`,status:"active"}));
  const push = [3,4,5,6,7].map(id => ({id,userId:id,endpoint:"fixture",auth:"test",p256dh:"test"}));
  const sent:number[]=[];
  const storage = {
    getUserById:(id:number)=>users.find(x=>x.id===id),getUserByUsername:(name:string)=>users.find(x=>x.username===name),
    isPrimarySiteOwner:(user:{id:number})=>user.id===1,getAllActivePushSubscriptions:()=>push,
    getActivePushSubscriptions:(id:number)=>push.filter(s=>s.userId===id),
    isMemberInteractionBlocked:(_:number,id:number)=>id===5,getFollowerUserIds:(id:number)=>db.prepare("SELECT follower_user_id FROM follows WHERE following_user_id=?").pluck().all(id),
    getNotificationPrefs:(id:number)=>({my_events:id!==4,account:true}),
    isUserEventHost:(event:number,user:number)=>event===10 && user===2,
    getEvent:(id:number)=>({id,title:"Phase",status:"LIVE",isPublic:visible,isPrivate:false}),
    touchPushSubscription:()=>{if(touchFails) throw Error("Simulated accounting interruption");},deactivatePushSubscription:()=>{},
  } as unknown as IStorage;
  const app=express();app.use(express.json());
  const ops=registerHostPush(app,db,storage,(req,res,next)=>{
    req.session={userId:Number(req.header("fixture-viewer"))} as typeof req.session;next();
  },()=>false,()=>false,{configured:()=>true,send:async sub=>{attempts++; if(simulateOffline) return {ok:false,gone:false,statusCode:429};
    if (pauseSend) await pauseSend;
    sent.push((sub as {id:number}).id);
    if (loseReply) throw Error("Provider reply lost");
    return {ok:true,gone:false,statusCode:201};}});
  const http=app.listen(0,"127.0.0.1");await new Promise(resolve=>http.once("listening",resolve));
  t.after(()=>new Promise<void>(resolve=>http.close(()=>resolve())));
  const url=`http://127.0.0.1:${(http.address() as AddressInfo).port}/api/hub/push`;
  const req=async (id:number,method="GET",suffix="",body?:unknown)=>{
    const r=await fetch(url+suffix,{method,headers:{"Content-Type":"application/json","fixture-viewer":String(id),Origin:new URL(url).origin},body:body ? JSON.stringify(body):undefined});
    return {status:r.status,data:await r.json().catch(()=>null)};
  };
  const message=(audience:string,eventId?:number)=>({audience,eventId,requestKey:crypto.randomUUID(),title:"Doors",body:"9 pm"});
  assert.equal((await req(7)).data.allowed,false);
  assert.equal((await req(7,"PUT","/access",{tier:"paid",username:"member7"})).status,403);
  await req(1,"PUT","/access",{tier:"standard",username:"member2"});
  const before=(await req(2,"GET","?eventId=10")).data;
  assert.equal(before.tier,"standard");
  assert.equal(before.audiences.find((a:{key:string})=>a.key==="followers").reachable,1);
  assert.equal(before.audiences.find((a:{key:string})=>a.key==="rsvps").reachable,1);
  assert.equal((await req(2,"POST","",message("everyone"))).status,403);
  assert.equal((await req(2,"POST","",message("rsvps",11))).status,403);
  for (const body of ["Doors at nine!", "The night is called off", "   "]) {
    assert.equal((await req(2,"POST","",{...message("followers"),body})).status,400);
  }
  const first=message("followers");
  const result=await req(2,"POST","",first);
  assert.equal(result.status,202);
  assert.equal((await req(2,"POST","",first)).data.id,result.data.id);
  assert.equal((await req(2,"POST","",message("followers"))).status,429);
  assert.equal((await req(7,"GET",`/${result.data.id}/receipt`)).status,404);
  assert.equal((await req(2,"POST","",message("rsvps",10))).status,202);
  assert.equal((await req(2,"POST","",message("rsvps",10))).status,429);
  await req(1,"PUT","/access",{tier:"paid",username:"member2"});
  assert.equal((await req(2)).data.tier,"paid");
  assert.equal((await req(2,"POST","",message("rsvps",10))).status,202);
  assert.equal((await req(2,"POST","",message("rsvps",10))).status,202);
  assert.equal((await req(2,"POST","",message("rsvps",10))).status,429);
  await ops.drain();
  assert.deepEqual(sent,[3,3,3,3]);
  assert.equal((await req(2,"GET",`/${result.data.id}/receipt`)).data.sent,1);
  const everyone=message("everyone");
  assert.equal((await req(1,"POST","",everyone)).status,202);
  assert.equal((await req(1,"POST","",everyone)).status,200);
  const limited=await req(1,"POST","",message("everyone"));
  assert.equal(limited.status,429);
  assert.ok(limited.data.retryAfterSeconds>=3590);
  const expireClock=()=>db.prepare("UPDATE platform_broadcast_clock SET until_ms=0").run();
  db.prepare("UPDATE host_push_campaigns SET created=created-? WHERE sender=?").run(86400000*3,2);
  assert.equal((await req(2,"POST","",message("followers"))).status,202);
  simulateOffline=true;
  const eventPush=await req(2,"POST","",message("rsvps",10));
  assert.equal(eventPush.status,202);
  visible=false;
  db.prepare("UPDATE host_push_deliveries SET lease=0 WHERE campaign=?").run(eventPush.data.id);
  assert.equal((await req(2,"GET","?eventId=10")).status,403);
  await ops.drain();
  assert.equal((await req(2,"GET",`/${eventPush.data.id}/receipt`)).data.skipped,1);
  visible=true; simulateOffline=false;
  let release!:()=>void;
  pauseSend=new Promise<void>(resolve=>{release=resolve;});
  const delayed=await req(2,"POST","",message("rsvps",10));
  assert.equal(delayed.status,202);
  const started=attempts;
  db.prepare("UPDATE host_push_deliveries SET lease=0 WHERE campaign=?").run(delayed.data.id);
  await ops.drain();
  assert.equal(attempts,started,"an expired in-flight lease cannot submit a duplicate");
  assert.equal((await req(2,"GET",`/${delayed.data.id}/receipt`)).data.unconfirmed,1);
  release();pauseSend=null;
  assert.equal((await req(2,"GET",`/${delayed.data.id}/receipt`)).data.sent,1);
  loseReply=true;
  const uncertain=await req(2,"POST","",message("rsvps",10));
  const amb=await req(2,"GET",`/${uncertain.data.id}/receipt`);
  assert.equal(amb.data.unconfirmed,1);
  assert.equal(amb.data.sent,0);
  const beforeRetry=attempts;
  await ops.drain();
  assert.equal(attempts,beforeRetry,"a lost provider reply never triggers another handoff");
  loseReply=false; touchFails=true;
  expireClock();
  const bookkeeping=await req(1,"POST","",message("everyone"));
  await req(1,"GET",`/${bookkeeping.data.id}/receipt`);
  touchFails=false;
  const handedOff=sent.length;
  await ops.drain();
  assert.equal(sent.length-handedOff,bookkeeping.data.devices-1,"bookkeeping failure preserves the acknowledged device");
  db.prepare("UPDATE host_push_campaigns SET created=created-? WHERE sender=2").run(86400000*6);
  db.prepare("INSERT INTO follows VALUES(2,7)").run();
  push.push({...push[0],id:13});
  const distinct=(await req(2,"GET","?eventId=10")).data.audiences;
  assert.equal(distinct.find((a:{key:string})=>a.key==="followers").reachable,2);
  assert.equal(distinct.find((a:{key:string})=>a.key==="rsvps").reachable,1);
  const followers=await req(2,"POST","",message("followers"));
  const update = {body:"Doors open at eight."};
  const preview=await req(2,"POST","/events/10/preview",update);
  assert.equal(preview.data.reachable,1);
  assert.equal((await req(1,"POST","/events/10/preview",update)).status,403);
  assert.equal((await req(2,"POST","/events/11/preview",update)).status,403);
  const proof={...update,requestKey:preview.data.requestKey};
  assert.equal((await req(2,"POST","/events/10/send",{...proof,venueId:10})).status,400);
  assert.equal((await req(2,"POST","/events/10/send",{...proof,body:"Changed."})).status,409);
  db.exec("UPDATE attendances SET is_active=0 WHERE user_id=3");
  assert.equal((await req(2,"POST","/events/10/send",proof)).status,409);
  db.exec("UPDATE attendances SET is_active=1 WHERE user_id=3");
  const rsvps=await req(2,"POST","/events/10/send",proof);
  assert.equal(rsvps.status,202);
  assert.equal((await req(2,"POST","/events/10/send",proof)).data.id,rsvps.data.id);
  await ops.drain();
  const acceptedDevices=(id:number)=>db.prepare("SELECT device FROM host_push_deliveries WHERE campaign=? AND status='sent' ORDER BY device").pluck().all(id);
  assert.deepEqual(acceptedDevices(followers.data.id),[3,7,13]);
  assert.deepEqual(acceptedDevices(rsvps.data.id),[13]);
  simulateOffline=true;
  expireClock();
  const rebound=await req(1,"POST","",message("everyone"));
  await req(1,"GET",`/${rebound.data.id}/receipt`);
  push.find(sub=>sub.id===13)!.userId=7;
  simulateOffline=false;
  db.prepare("UPDATE host_push_deliveries SET lease=0 WHERE campaign=?").run(rebound.data.id);
  await ops.drain();
  assert.equal((await req(1,"GET",`/${rebound.data.id}/receipt`)).data.skipped,1);
  assert.ok(!acceptedDevices(rebound.data.id).includes(13),"a re-registered device cannot receive the original account's push");
});

test("upgrading prior device queues preserves settled receipts and never replays an ambiguous attempt", t => {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);
    CREATE TABLE events(id INTEGER PRIMARY KEY);
    CREATE TABLE host_push_campaigns(id INTEGER PRIMARY KEY,sender INTEGER,audience TEXT,event_id INTEGER,title TEXT,body TEXT,created INTEGER,request_key TEXT);
    CREATE TABLE host_push_deliveries(campaign INTEGER,device INTEGER,status TEXT,lease INTEGER,attempts INTEGER,PRIMARY KEY(campaign,device));
    CREATE TABLE push_subscriptions(id INTEGER,user_id INTEGER,active INTEGER,last_used_at TEXT);
    INSERT INTO host_push_campaigns VALUES(1,1,'followers',NULL,'A','B',1740787200000,'x');
    INSERT INTO host_push_deliveries VALUES(1,1,'queued',0,1),(1,2,'queued',0,0),(1,3,'queued',0,0),(1,4,'sent',0,1);
    INSERT INTO push_subscriptions VALUES(1,9,1,'2025-01-01'),(2,8,1,'2025-01-01'),(3,7,1,'2025-04-01');
  `);
  const init = () => registerHostPush(express(),db,{} as IStorage,(_req,_res,next)=>next(),()=>false,()=>false);
  init();
  init();
  assert.deepEqual(db.prepare("SELECT device,status,recipient FROM host_push_deliveries ORDER BY device").raw().all(),[
    [1,"unconfirmed",null],[2,"queued",8],[3,"skipped",null],[4,"sent",null],
  ]);
});

test("Placez updates require the venue owner and preview, then recheck subscribers once per account", async t => {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); CREATE TABLE events(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1),(2),(3)");
  const venue = { id: 42, name: "Alder Hall", type: "venue", status: "OPEN", active: true, ownerId: 2 };
  const subscriptions = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 3].map((userId, i) => ({ userId, id: i + 1 }));
  db.exec(`CREATE TABLE business_follows(business_id INTEGER, follower_user_id INTEGER);
           CREATE TABLE push_subscriptions(id INTEGER PRIMARY KEY,user_id INTEGER,active INTEGER,last_used_at TEXT);
           INSERT INTO business_follows VALUES (99,11),(42,12);
           INSERT INTO push_subscriptions VALUES (12,12,0,NULL)`);
  for (let id=2; id<=10; id++) db.prepare("INSERT INTO business_follows VALUES(42,?)").run(id);
  for (const s of subscriptions) db.prepare("INSERT INTO push_subscriptions VALUES(?,?,1,NULL)").run(s.id,s.userId);
  const unfollow = db.prepare("DELETE FROM business_follows WHERE business_id=42 AND follower_user_id=?");
  const grants = new Set([2, 3]);
  const storage = {
    getUserById: (id: number) => ({ id, status: id === 4 ? "inactive" : "active", calmMode: id === 5 }),
    isPrimarySiteOwner: (user: { id: number }) => user.id === 1,
    getBusiness: (id: number) => id === venue.id ? venue : undefined,
    getNotificationPrefs: (id: number) => ({ my_events: id !== 6, account: true }),
    isFollowingBusiness: (id: number, venueId: number) =>
      !!db.prepare("SELECT 1 FROM business_follows WHERE business_id=? AND follower_user_id=?").get(venueId,id),
    isPromoterBlockedFromBusiness: (_: number, id: number) => id === 7,
    isMemberInteractionBlocked: (_: number, id: number) => id === 8,
    getAllActivePushSubscriptions: () => subscriptions,
    getActivePushSubscriptions: (id: number) => subscriptions.filter(d => d.userId === id),
    touchPushSubscription: () => {},
  } as unknown as IStorage;
  const app = express();
  app.use(express.json());
  let rejectCopy = false;
  const sent: number[] = [];
  const ops = registerHostPush(app, db, storage, (req, _res, next) => {
    req.session = { userId: Number(req.header("fixture-viewer")) } as typeof req.session;
    next();
  }, user => grants.has(user.id), res => {
    if (rejectCopy) res.sendStatus(400);
    return rejectCopy;
  }, {
    configured: () => true,
    send: async (sub, payload) => {
      assert.match(payload.url, /\/directory\/42\/alder-hall$/);
      const recipient = (sub as unknown as {userId:number}).userId;
      if (recipient === 10) return { ok: false, gone: false, statusCode: 429 };
      sent.push(recipient);
      return { ok: true, gone: false };
    },
  });
  const http = app.listen(0, "127.0.0.1");
  await new Promise(resolve => http.once("listening", resolve));
  t.after(() => new Promise<void>(resolve => http.close(() => resolve())));
  const base = "http://127.0.0.1:" + (http.address() as AddressInfo).port + "/api/hub/push";
  const post = async (action: string, data: object, viewer = 2) => {
    const r = await fetch(base + "/venues/42/" + action, {
      method: "POST", headers: {"Content-Type":"application/json", "fixture-viewer":String(viewer), Origin: new URL(base).origin}, body: JSON.stringify(data),
    });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  const draft = { body: "Use the main entrance at 8 tonight." };
  for (const other of [1, 3]) assert.equal((await post("preview", draft, other)).status, 403);
  grants.delete(2);
  assert.equal((await post("preview", draft)).status, 403);
  grants.add(2);
  assert.equal((await post("preview", {...draft, eventId: 12})).status, 400);
  assert.equal((await post("preview", {body:"Party!"})).status, 400);
  assert.equal((await post("send", {...draft,requestKey:crypto.randomUUID()})).status, 409);
  const preview = (await post("preview", draft)).data;
  assert.deepEqual(Object.keys(preview).sort(), ["body","reachable","requestKey","title"]);
  assert.equal(preview.reachable, 3);
  assert.deepEqual(sent, []);
  const action = {...draft, requestKey: preview.requestKey};
  assert.equal((await post("send", {...action, audience: "everyone"})).status, 400);
  assert.equal((await post("send", {...action, body:"Different instructions"})).status, 409);
  venue.active = false;
  assert.equal((await post("send", action)).status, 403);
  venue.active = true;
  rejectCopy = true;
  assert.equal((await post("send", action)).status, 400);
  rejectCopy = false;
  assert.deepEqual(sent, []);
  unfollow.run(9);
  const receipt = await post("send", action);
  assert.equal(receipt.status, 202);
  assert.equal(receipt.data.devices, 2);
  assert.equal((await post("send", action)).data.id, receipt.data.id);
  assert.equal((await post("preview", draft)).status, 429);
  assert.deepEqual(sent, [3]);
  unfollow.run(10);
  db.exec("UPDATE host_push_deliveries SET lease=0");
  await ops.drain();
  assert.equal(db.prepare("SELECT status FROM host_push_deliveries WHERE recipient=10").pluck().get(), "skipped");
  assert.deepEqual(sent, [3]);
});
