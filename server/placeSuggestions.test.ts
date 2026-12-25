import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {copyFileSync, mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import express from "express";
import Database from "better-sqlite3";

test("Placez suggestions recheck public matches, wait for review and never grant edit access", async t=>{
  const folder=mkdtempSync(join(tmpdir(),"place-review-"));
  process.env.DATABASE_PATH=join(folder,"data.db");
  process.env.LOCAL_PREVIEW="1";
  process.env.DISABLE_MAP_BACKFILL="1";
  process.env.NODE_ENV="test";
  copyFileSync("data.db",process.env.DATABASE_PATH);
  // Seed the old tables before the boot migration, including a real owner.
  const legacy=new Database(process.env.DATABASE_PATH);
  const original=legacy.prepare("INSERT INTO businesses(name,type,description,owner_id) VALUES (?,?,?,?)")
    .run("Existing hall","venue","Existing listing",9021).lastInsertRowid;
  const held=legacy.prepare("INSERT INTO business_submissions(user_id,name,type,description) VALUES (?,?,?,?)")
    .run(9021,"Existing suggestion","venue","Earlier submission").lastInsertRowid;
  legacy.close();
  const {storage,sqlite}=await import("./storage");
  const {registerRoutes}=await import("./routes");
  const app=express();
  app.use(express.json());
  const server=createServer(app);
  t.after(async()=>{
    if(server.listening) await new Promise<void>(resolve=>server.close(()=>resolve()));
    sqlite.close();
    rmSync(folder,{recursive:true,force:true});
  });
  assert.equal(storage.getBusiness(Number(original))?.ownerId,9021);
  assert.equal(storage.getBusiness(Number(original))?.entrance,null);
  const preserved=storage.getPendingBusinessSubmissions().find(row=>row.id===Number(held));
  assert.equal(preserved?.name,"Existing suggestion");
  assert.equal(preserved?.buildingName,null);
  assert.equal(preserved?.queerOwned,false);
  assert.equal(preserved?.queerFriendly,true);
  registerRoutes(server,app);
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address();
  if(!address || typeof address==="string")throw Error("Missing fixture server");
  const origin="http://127.0.0.1:"+address.port;
  storage.scheduleMessagePush=()=>{};
  let cookie="";
  async function post(path:string,data:object,expected=200,method="POST"){
    const result=await fetch(origin+path,{method,headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},
      body:JSON.stringify(data)});
    const session=result.headers.getSetCookie().find(value=>value.startsWith("connect.sid="));
    if(session)cookie=session.split(";")[0];
    const body=await result.text();
    assert.equal(result.status,expected,path+" "+body.slice(0,220));
    return JSON.parse(body);
  }
  const code=randomUUID().slice(0,8);
  const password=randomUUID(),username="pl"+code,email=username+"@example.invalid";
  const member=storage.createUser({username,email,passwordHash:password});
  const form={name:"Studio "+code,buildingName:"Alder "+code+" Hall, Portland",entrance:"Separate gallery entrance",
    description:"East gallery and studio",address:"922 "+code+" Ave",type:"venue",queerOwned:true,
    hours:"Fridays",phone:"503 555 0100",website:"https://venue.invalid",instagram:"@studio",requestId:randomUUID()};
  await post("/api/directory/matches",form,401);
  await post("/api/auth/login",{email,password});
  const building={name:"Alder "+code+" Hall",address:"555 "+code+" Ave",description:"Fixture",type:"venue",active:true};
  const hall=storage.createBusiness({...building,ownerId:member.id});
  storage.createBusiness({...building,active:false});
  storage.createBusiness({...building,status:"CLOSED"});
  const matches=await post("/api/directory/matches",form);
  assert.deepEqual(matches.potentialMatches.map((m:any)=>m.businessId),[hall.id]);
  assert.ok(matches.potentialMatches[0].reasons.includes("Same building"));
  assert.doesNotMatch(JSON.stringify(matches),/ownerId|userId|business":|pendingMerge/);
  const submit="/api/directory/new-submission";
  await post(submit,{...form,reviewedMatches:[]},409);
  const second=storage.createBusiness({...building,name:"Other "+code,address:form.address});
  await post(submit,{...form,reviewedMatches:[hall.id]},409);
  const payload={...form,reviewedMatches:[hall.id,second.id],relationship:"runs",ownerId:member.id};
  const sub=await post(submit,payload,201);
  assert.equal(sub.status,"PENDING");
  assert.equal(sub.createdBusinessId,null);
  assert.equal((await post(submit,payload,201)).id,sub.id);
  await post(submit,{...payload,entrance:"A different door"},400);
  assert.equal(storage.getPendingBusinessSubmissions().filter(s=>s.requestId===form.requestId).length,1);
  assert.ok(!storage.getBusinesses().some(b=>b.name===form.name));
  await post("/api/admin/business-submissions/"+sub.id+"/approve",{},401);
  const approved=storage.approveBusinessSubmission(sub.id,"Reviewer").business;
  assert.ok(approved);
  for(const key of ["buildingName","entrance","hours","phone","website","instagram","queerOwned"] as const)
    assert.equal(approved[key],form[key]);
  assert.equal(approved.ownerId,null);
  assert.ok(!storage.getUserOwnedBusinesses(member.id).some(b=>b.id===approved.id));
  assert.ok(!storage.getUserLinkedBusinesses(member.id).some(b=>b.id===approved.id));
  await post("/api/directory/"+approved.id,{name:"Unreviewed change"},403,"PATCH");
  assert.ok(storage.approveBusinessSubmission(sub.id,"Other reviewer").error);
  assert.equal(storage.rejectBusinessSubmission(sub.id,"Late denial"),false);
  assert.equal(storage.getBusinesses().filter(b=>b.name===form.name).length,1);
  const legacyPayload={...form,name:"Venue "+code,requestId:randomUUID(),relationship:"runs",confirmDistinct:true};
  const old=await post("/api/directory",legacyPayload,201);
  assert.equal(old.status,"PENDING");
  assert.equal(old.ownershipRequested,false);
  assert.equal(storage.rejectBusinessSubmission(old.id,"Reviewed"),true);
  const late=await post("/api/directory",legacyPayload,201);
  assert.equal(late.status,"REJECTED");
  assert.equal(late.id,old.id);
  assert.doesNotMatch(JSON.stringify(late),/adminNotes|Reviewed|userId/);
  const replay=await post(submit,{...payload,reviewedMatches:[hall.id,second.id,approved.id]},201);
  assert.equal(replay.status,"APPROVED");
  assert.equal(replay.id,sub.id);
  assert.doesNotMatch(JSON.stringify(replay),/adminNotes|Reviewer|userId/);
  assert.equal(storage.rejectBusinessSubmission(old.id,"Late denial"),false);
  assert.ok(storage.approveBusinessSubmission(old.id,"Late reviewer").error);
  assert.ok(!storage.getBusinesses().some(b=>b.name===old.name && b.address===form.address));
});
