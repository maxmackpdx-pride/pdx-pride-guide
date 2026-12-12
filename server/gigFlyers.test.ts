import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";
import { registerGigFlyers } from "./gigFlyers";

const period = 90 * 86400000;
const image = "/uploads/poster-123-abc.jpg";
test("Gigz Flyer Wall validates ownership, visibility and per-account posting time",async t=>{
  const db=new Database(":memory:");
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,display_name TEXT,status TEXT,shadow_banned INTEGER);"+
    "INSERT INTO users VALUES(1,'local','Local','active',0),(2,'other','Other','active',0),(3,'rowan','Demo','active',0);"+
    "CREATE TABLE gig_posts(id INTEGER PRIMARY KEY, user_id INTEGER, post_type TEXT,status TEXT,title TEXT,skills TEXT,image_url TEXT,description TEXT,name TEXT,contact_email TEXT);"+
    "CREATE TABLE board_post_archives(board TEXT,post_id INTEGER);");
  const add=db.prepare("INSERT INTO gig_posts VALUES(?, ?, ?, 'LIVE', 'Sound tech', 'Mixing, lighting', ?, 'Available for local gigs', 'Owner', 'private@example.org')");
  for(const [id,user] of [[11,1],[12,1],[13,1],[21,2],[31,3]]) add.run(id,user,"LOOKING_FOR_WORK",image);
  add.run(14,1,"POSTING_GIG",image);
  let time=Date.parse("2026-12-01T00:00:00Z");
  const app=express(),server=createServer(app);
  app.use((req,_res,next)=>{req.session={userId:Number(req.headers["x-user"])||undefined} as any;next();});
  registerGigFlyers(app,db,(req,res,next)=>req.session.userId?next():void res.sendStatus(401),()=>time);
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>{server.close();db.close();});
  const base="http://127.0.0.1:"+(server.address() as {port:number}).port;
  const call=(id:number,user=1,method="POST")=>fetch(base+"/api/gigs/"+id+"/flyer",{method,headers:{"x-user":String(user)}});
  const list=async()=> (await fetch(base+"/api/gig-flyers")).json() as Promise<{id:number;imageUrl:string|null}[]>;
  assert.equal((await call(11,0)).status,401);
  assert.equal((await call(11,2)).status,404);
  assert.equal((await call(14)).status,404);
  assert.equal((await call(31,3)).status,404);
  assert.deepEqual(await list(),[]);
  const preview=await (await call(11,1,"GET")).json();
  assert.deepEqual(preview.card,{id:11,title:"Sound tech",skills:"Mixing, lighting",imageUrl:image});
  assert.equal(preview.nextEligibleAt,null);
  const concurrent=await Promise.all([call(11),call(11)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,429]);
  assert.deepEqual(await list(),[preview.card]);
  assert.equal((await call(12)).status,429);
  assert.equal((await (await call(12,1,"GET")).json()).nextEligibleAt,time+period);
  db.exec("UPDATE gig_posts SET status='CLOSED' WHERE id=11");
  assert.deepEqual(await list(),[]);
  db.exec("UPDATE gig_posts SET status='LIVE' WHERE id=11;UPDATE users SET shadow_banned=1 WHERE id=1");
  assert.deepEqual(await list(),[]);
  db.exec("UPDATE users SET shadow_banned=0,status='suspended' WHERE id=1");
  assert.deepEqual(await list(),[]);
  db.exec("UPDATE users SET status='active' WHERE id=1;INSERT INTO board_post_archives VALUES('gigz',11)");
  assert.deepEqual(await list(),[]);
  assert.equal((await call(11)).status,404);
  db.exec("DELETE FROM gig_posts WHERE id=11");
  time+=period-1;
  assert.equal((await call(12)).status,429);
  time++;
  assert.equal((await call(12)).status,200);
  assert.equal((await call(12,1,"DELETE")).status,200);
  assert.deepEqual(await list(),[]);
  assert.equal((await call(13)).status,429);
  db.exec("UPDATE gig_posts SET image_url='https://example.org/personal.jpg',skills='contact@example.org' WHERE id=21");
  assert.equal((await call(21,2)).status,404);
  db.exec("UPDATE gig_posts SET skills='Lighting' WHERE id=21");
  assert.equal((await call(21,2)).status,200);
  assert.equal((await list())[0].imageUrl,null);
  time+=period;
  assert.deepEqual(await list(),[]);
});

test("legacy Gigz insert saves the listing photo and accepts no photo",()=>{
  // Exercise the compatibility SQL in isolation. Importing storage would open the production seed.
  const source=readFileSync("server/storage.ts","utf8").split("function insertGigPostCompat")[1];
  const sql=source.match(/INSERT INTO gig_posts[\s\S]*?\)\s*VALUES\s*\([^)]*\)/)?.[0];
  assert.ok(sql);
  assert.match(source.split("const row =")[0],/imageUrl:\s*payload\.imageUrl\s*\?\?\s*null/);
  const db=new Database(":memory:");
  db.exec("CREATE TABLE gig_posts(type TEXT,role TEXT,post_type TEXT,title TEXT,name TEXT,contact_email TEXT,description TEXT,skills TEXT,compensation TEXT,location TEXT,is_remote INTEGER,status TEXT,created_at TEXT,user_id INTEGER,gig_date TEXT,gig_time TEXT,business_id INTEGER,image_url TEXT)");
  const args=Object.fromEntries(Array.from(sql.matchAll(/@(\w+)/g),m=>[m[1],null]));
  const insert=db.prepare(sql);
  insert.run({...args,imageUrl:image});insert.run({...args,imageUrl:null});
  assert.deepEqual(db.prepare("SELECT image_url FROM gig_posts ORDER BY rowid").pluck().all(),[image,null]);
  db.close();
});
