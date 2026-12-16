import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import Database from "better-sqlite3";
import type { IStorage } from "./storage";
import { registerRidePreference } from "./rideAudience";
import { createRideNeeds, registerRideNeedRoutes } from "./rideNeeds";

test("driver pickup replies survive refresh, are caller-scoped and require separate location consent",async t=>{
  const db=new Database(":memory:");
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, status TEXT);
    INSERT INTO users VALUES (1,'rider','active'),(2,'driver','active'),(3,'other','active');`);
  let blocked=false, notices=0;
  const storage={
    getUserById:(id:number)=>db.prepare("SELECT * FROM users WHERE id=?").get(id),
    getMemberBlockStatus:()=>({interactionBlocked:blocked}),
    sendMessage:()=>{notices++;},
    isFollowing:()=>false,
    getFollowingList:()=>[],
  } as unknown as IStorage;
  const app=express();
  app.use(express.json(),(req,_res,next)=>{
    req.session={userId:Number(req.get("viewer"))} as typeof req.session;
    next();
  });
  const needs=createRideNeeds(db,storage);
  registerRidePreference(app,db,(_req,_res,next)=>next());
  registerRideNeedRoutes(app,needs,storage,(_req,_res,next)=>next(),()=>false);
  const server=app.listen(0,"127.0.0.1");
  await new Promise<void>(done=>server.once("listening",done));
  t.after(async()=>{
    await new Promise<void>(done=>server.close(()=>done()));
    db.close();
  });
  const call=async(user:number,path:string,method="GET",body?:object,expected=200)=>{
    const res=await fetch("http://127.0.0.1:"+(server.address() as AddressInfo).port+"/api/ridez/"+path,{
      method,headers:{viewer:String(user),"Content-Type":"application/json"},body:JSON.stringify(body),
    });
    assert.equal(res.status,expected,path+" as "+user);
    const json=await res.json();
    assert.doesNotMatch(JSON.stringify(json),/"(?:lat|lng|latitude|longitude)":|45\.50123|122\.66543/);
    return json;
  };
  const coords={lat:45.50123,lng:-122.66543};
  const search="needs?areaId=downtown", path="needs/1/coming", replies="needs/mine/responses";
  const locate={...coords,consent:true,account:2};
  await call(1,"needs","POST",{area:"Downtown",...coords},201);
  assert.deepEqual(db.prepare("SELECT lat,lng FROM ride_needs").get(), { lat: null, lng: null });
  const nearbyAreas = ["downtown", "pearl", "central-eastside", "montavilla", "beaverton"];
  const before = await Promise.all(nearbyAreas.map(area => call(3, "needs?areaId=" + area)));
  db.prepare("UPDATE ride_needs SET lat = ?, lng = ?").run(coords.lat, coords.lng);
  const after = await Promise.all(nearbyAreas.map(area => call(3, "needs?areaId=" + area)));
  assert.deepEqual(after, before);
  await call(3, "needs?lat=45.5&lng=-122.66", "GET", undefined, 400);
  await call(2,path,"POST",coords,201);
  await call(2,path,"POST",coords);
  assert.equal(notices,1);
  assert.deepEqual(db.prepare("SELECT lat,lng FROM ride_need_responses").get(),{lat:null,lng:null});
  await call(2,path+"/location","PUT",coords,403);
  await call(2,path+"/location","PUT",{...locate,account:3},403);
  await call(2,path+"/location","PUT",locate);
  assert.equal((await call(2,replies)).needs[0].myResponse,"coming");
  assert.equal((await call(2,search)).needs[0].myResponse,"coming");
  assert.equal((await call(3,search)).needs[0].myResponse,null);
  assert.equal((await call(1,"needs/mine/coming")).needs[0].drivers.length,1);
  assert.deepEqual((await call(3,replies)).needs,[]);
  blocked=true;
  assert.deepEqual((await call(2,replies)).needs,[]);
  await call(2,path+"/location","PUT",locate,404);
  blocked=false;
  await call(1,"preference","PUT",{account:1,preference:"circle"});
  assert.deepEqual((await call(2,replies)).needs,[]);
  assert.deepEqual((await call(1,"needs/mine/coming")).needs[0].drivers,[]);
  await call(2,path+"/location","PUT",locate,404);
  await call(2,path+"/arrived","POST",{},404);
  await call(2,path,"DELETE");
  await call(1,"preference","PUT",{account:1,preference:"all"});
  assert.deepEqual((await call(2,replies)).needs,[]);
  await call(2,path,"POST",{},201);
  await call(2,path+"/arrived","POST");
  assert.equal((await call(2,replies)).needs[0].myResponse,"arrived");
  await call(2,path+"/location","PUT",locate,404);
  db.exec("UPDATE ride_needs SET expires_at=0");
  assert.deepEqual((await call(2,replies)).needs,[]);
  await call(2,path+"/location","PUT",locate,404);
});
