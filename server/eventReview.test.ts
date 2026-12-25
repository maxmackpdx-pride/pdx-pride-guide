import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {copyFileSync, mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import express from "express";
import Database from "better-sqlite3";

test("Eventz submissions stay private through review, separate rooms and never grant management", async t=>{
  const folder=mkdtempSync(join(tmpdir(),"event-review-"));
  process.env.DATABASE_PATH=join(folder,"data.db");
  process.env.LOCAL_PREVIEW="1";
  process.env.DISABLE_MAP_BACKFILL="1";
  process.env.NODE_ENV="test";
  copyFileSync("data.db",process.env.DATABASE_PATH);
  // Seed the old tables before the boot migration, including earlier records.
  const legacy=new Database(process.env.DATABASE_PATH);
  const legacyEvent=legacy.prepare("INSERT INTO events(title,description,venue_name,date_start,date_end) VALUES (?,?,?,?,?)")
    .run("Legacy show","Existing","Legacy hall","2026-04-01T18:00","2026-04-01T21:00").lastInsertRowid;
  const legacySub=legacy.prepare("INSERT INTO submissions(title,description,venue_name,date_start,date_end,submitter_name,submitter_email) VALUES (?,?,?,?,?,?,?)")
    .run("Legacy show","Existing","Legacy hall","2026-04-01T18:00","2026-04-01T21:00","Archived","legacy@example.invalid").lastInsertRowid;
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
  assert.equal(storage.getEvent(Number(legacyEvent))?.roomName,null);
  assert.equal(storage.getSubmission(Number(legacySub))?.roomName,null);
  registerRoutes(server,app);
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address();
  if(!address || typeof address==="string")throw Error("Missing fixture server");
  const origin="http://127.0.0.1:"+address.port;
  storage.scheduleMessagePush=()=>{};
  let cookie="";
  async function request(path:string,data?:object,expected=200,key?:string,method=data?"POST":"GET"){
    const result=await fetch(origin+path,{method,headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json",
      ...(key?{"Idempotency-Key":key}:{})},body:data?JSON.stringify(data):undefined});
    const session=result.headers.getSetCookie().find(value=>value.startsWith("connect.sid="));
    if(session)cookie=session.split(";")[0];
    const body=await result.text();
    assert.equal(result.status,expected,path+" "+body.slice(0,220));
    return JSON.parse(body);
  }
  const password=randomUUID();
  async function actor(prefix:string){
    const username=prefix+randomUUID().slice(0,8),email=username+"@example.invalid";
    const user=storage.createUser({username,email,passwordHash:password});
    cookie="";
    await request("/api/auth/login",{email,password});
    return {user,cookie};
  }
  const member=await actor("ev");
  const promoter=await actor("pr");
  storage.setPromoterStatus(promoter.user.id,"approved");
  const reviewer=await actor("ad");
  storage.ensureSiteAdminGrant(reviewer.user.id,null,"Isolated test admin");
  const title="Midnight "+randomUUID().slice(0,7);
  const form={type:"NEW_EVENT",title,venueName:"Alder Hall",roomName:"Main Room",description:"Community dance night",
    dateStart:"2027-03-04T21:00",dateEnd:"2027-03-05T01:00",admission:"FREE",ageRequirement:"21_PLUS",
    submitterId:reviewer.user.id,adminNotes:"privileges",status:"APPROVED",ownerId:member.user.id};
  const key=randomUUID(),submit="/api/submit",mine="/api/events/mine/submitted";
  const approve=(id:number)=>"/api/admin/submissions/"+id+"/approve";
  cookie="";
  await request(submit,form,401);
  cookie=member.cookie;
  await request(submit,{...form,dateEnd:form.dateStart},400);
  await request(submit,{...form,admission:"TICKETED"},400);
  await request(submit,{...form,isPrivate:true},400);
  const sub=await request(submit,form,200,key);
  assert.equal(sub.status,"PENDING");
  assert.equal((await request(submit,form,200,key)).id,sub.id);
  await request(submit,{...form,roomName:"East"},409,key);
  await request(submit,form,409,randomUUID());
  assert.equal(storage.getUserById(member.user.id)?.promoterStatus,"none");
  assert.equal(storage.getSubmission(sub.id)?.submitterId,member.user.id);
  const rows=await request(mine);
  assert.deepEqual(rows.map((s:any)=>s.id),[sub.id]);
  assert.doesNotMatch(JSON.stringify(rows),/adminNotes|approvals|submitterEmail|privileges/);
  assert.equal(rows[0].roomName,"Main Room");
  assert.ok(!storage.getEvents({}).some(e=>e.title===title));
  await request(approve(sub.id),{},401);
  cookie=promoter.cookie;
  assert.deepEqual(await request(mine),[]);
  const other=await request(submit,{...form,roomName:"Small room"},200,randomUUID());
  const duplicate=await request(submit,{...form,title:title.toUpperCase()},200,randomUUID());
  assert.equal(other.status,"PENDING");
  assert.equal(duplicate.status,"PENDING");
  assert.ok(!storage.getEvents({}).some(e=>e.title===title));
  await request(approve(other.id),{},401);
  cookie=reviewer.cookie;
  const review=await request("/api/admin/queue");
  assert.ok(review.raw.submissions.some((s:any)=>s.id===sub.id && s.roomName===form.roomName));
  const published=await request(approve(sub.id),{});
  assert.equal(published.status,"APPROVED");
  assert.equal((await request(approve(sub.id),{})).eventId,published.eventId);
  await request(approve(duplicate.id),{},409);
  assert.ok(storage.mergeSubmissionIntoEvent(other.id,published.eventId,"Reviewer").error);
  const second=await request(approve(other.id),{});
  assert.notEqual(second.eventId,published.eventId);
  assert.equal(storage.getEvents({status:"LIVE"}).filter(e=>e.title===title).length,2);
  const listing=storage.getEvent(published.eventId);
  assert.equal(listing?.roomName,form.roomName);
  assert.equal(listing?.claimedBy,null);
  assert.equal(listing?.submittedBy,null);
  assert.equal(listing?.isClaimable,true);
  assert.equal(storage.getUserById(member.user.id)?.promoterStatus,"none");
  assert.ok(!storage.isUserEventHost(published.eventId,member.user.id));
  assert.ok(!storage.isUserEventHost(second.eventId,promoter.user.id));
  cookie=member.cookie;
  await request("/api/events/"+published.eventId+"/edit",{title:"Unapproved edit"},403,undefined,"PUT");
  assert.equal((await request(mine))[0].status,"APPROVED");
  const repeat=await request(submit,form,200,randomUUID());
  assert.equal(repeat.heldForReview,true);
  assert.ok(!repeat.potentialMatches.some((m:any)=>m.roomName==="Small room"));
  assert.doesNotMatch(JSON.stringify(repeat),/adminNotes|submitterEmail|submittedBy|claimedBy|privileges/);
});
