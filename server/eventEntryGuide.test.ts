import assert from "node:assert/strict";
import test from "node:test";
import { entryGuideError, eventEntryGuideSchema, audiencesForEvent, blankGuide, isDarkVenueListing, toggleEntryTag, type EventEntryGuide } from "@shared/eventEntryGuide";
import { insertSubmissionSchema } from "@shared/schema";
import { builderHref } from "@shared/discoveryRooms";
import { publicItemPath } from "@shared/authReturn";
import { chatRooms, moderateChat } from "./chatModeration";

const guide: EventEntryGuide = {showOnZayDark:true, tags:["Trans-centered","No phones","Lockers"], notes:"Lockers take quarters."};
const adult = {isPublic:true, isPrivate:false, ageRequirement:"21_PLUS", entryGuide:guide};

test("the ZayDark Venue door uses the existing builder and preserves only its public selector across auth", () => {
  const path = builderHref("eventz") + "&source=zaydark";
  assert.equal(publicItemPath(path + "&request=private"), path);
  assert.equal(publicItemPath("/b?drawer=zaydark&tab=nights&share=1"),"/b?drawer=zaydark&tab=nights");
  assert.equal(publicItemPath(builderHref("eventz") + "&source=elsewhere"), builderHref("eventz"));
  assert.equal(publicItemPath("/b?drawer=eventz&source=zaydark"), "/b?drawer=eventz");
  assert.equal(publicItemPath(builderHref("gigz") + "&source=zaydark"), builderHref("gigz"));
});

test("adult venue opt-in is explicit, optional, and unavailable for private parties and unconfirmed age", () => {
  assert.equal(blankGuide().showOnZayDark,false);
  assert.equal(isDarkVenueListing(adult),true);
  assert.equal(isDarkVenueListing({...adult,ageRequirement:"18_PLUS"}),true);
  assert.equal(isDarkVenueListing({...adult,entryGuide:blankGuide()}),false);
  assert.equal(isDarkVenueListing({isPublic:true,ageRequirement:"21_PLUS"}),false);
  for (const patch of [{isPrivate:true},{isPublic:false},{isHouseParty:true},{ageRequirement:"ALL_AGES"},{ageRequirement:"UNVERIFIED"}]) {
    assert.equal(isDarkVenueListing({...adult,...patch}),false);
    assert.ok(entryGuideError({...adult,...patch}));
  }
  assert.ok(!eventEntryGuideSchema.safeParse({...guide,notes:"a".repeat(701)}).success);
  assert.ok(!eventEntryGuideSchema.safeParse({...guide,tags:["Unknown"]}).success);
  assert.ok(!eventEntryGuideSchema.safeParse({...guide,tags:["QTBIPOC","QTBIPOC"]}).success);
  assert.deepEqual(audiencesForEvent({eventTypes:'["QTBIPOC","KINK"]'}),["QTBIPOC"]);
  assert.deepEqual(audiencesForEvent({eventTypes:'["KINK","SOCIAL"]'}),[]);
  assert.ok(!eventEntryGuideSchema.safeParse({...guide,showOnZayDark:"true"}).success);
  assert.ok(entryGuideError({...adult,entryGuide:{...guide,tags:["Social only","Play space"]}}));
  assert.deepEqual(toggleEntryTag(["No photos","No phones"],"Photo area only"),["No phones","Photo area only"]);
  assert.deepEqual(audiencesForEvent({eventTypes:'["ALL-GENDER","TRANS","QTBIPOC","UNKNOWN"]',entryGuide:guide}),["Trans-centered","All genders","QTBIPOC"]);
});

test("submission approval carries tags and notes without modifying the event category or admission fields", async () => {
  process.env.DATABASE_PATH=":memory:";
  const {storage} = await import("./storage");
  const user=storage.createUser({username:"localhoster",email:"localhoster@fixture.invalid",passwordHash:"disabled"});
  const input={type:"NEW_EVENT",title:"Guide fixture",description:"Test",venueName:"Fixture Venue",
    ageRequirement:"21_PLUS",eventTypes:'["KINK"]',admission:"DOOR_FEE",entryGuide:guide,
    dateStart:"2026-12-19T22:00",dateEnd:"2026-12-20T02:00",submitterName:user.username,submitterEmail:user.email};
  assert.ok(insertSubmissionSchema.safeParse({...input,entryGuide:undefined}).success);
  assert.ok(!insertSubmissionSchema.safeParse({...input,entryGuide:{...guide,tags:["Unknown"]}}).success);
  const sub=storage.createSubmission(insertSubmissionSchema.parse(input));
  assert.equal(sub.status,"PENDING");
  assert.deepEqual(sub.entryGuide,guide);
  const id=storage.approveSubmission(sub.id,"fixture")!.eventId!;
  const event=storage.getEvent(id)!;
  assert.equal(isDarkVenueListing(event),true);
  assert.equal(event.eventTypes,input.eventTypes);
  assert.equal(event.admission,input.admission);
  assert.deepEqual(event.entryGuide,guide);
  storage.updateEvent(id,{entryGuide:{...guide,showOnZayDark:false}});
  assert.equal(isDarkVenueListing(storage.getEvent(id)!),false);
});

test("uncertain historical authors remain masked after attendance loss or change, including moderator labels", async () => {
  process.env.DATABASE_PATH=":memory:";
  const {storage,sqlite:db,eventChatAccess}=await import("./storage");
  const user=(username:string)=>storage.createUser({username,email:username+"@fixture.invalid",passwordHash:"disabled"});
  const host=user("legacychathost"), guest=user("legacychatguest"), outsider=user("legacyoutsider");
  const date=new Date().toISOString();
  const sub=storage.createSubmission({type:"NEW_EVENT",title:"Legacy chat fixture",description:"Test",venueName:"Fixture Venue",
    dateStart:date,dateEnd:date,submitterName:host.username,submitterEmail:host.email});
  const id=storage.approveSubmission(sub.id,"fixture")!.eventId!;
  const old = db.prepare("INSERT INTO event_chat_messages(event_id,user_id,body,created_at,is_anonymous) VALUES(?,?,?,?,0)")
    .run(id,guest.id,"Unknown author choice",date).lastInsertRowid;
  const read=()=>storage.getEventChatMessages(id,host.id).messages;
  const masked = (msg:any) => {
    for (const key of ["userId","avatarChoice","avatarRing","photoUrl"]) assert.equal(msg[key],null);
    assert.equal(msg.isAnonymous,true);
    assert.equal(msg.displayName,"Anonymous");
    assert.equal(msg.username,"anonymous");
  };
  masked(read()[0]);
  storage.upsertAttendance(id,guest,"","anonymous");
  const anonymous=storage.postEventChatMessage(id,guest.id,"Explicitly anonymous");
  assert.equal(anonymous.userId,null);
  storage.upsertAttendance(id,guest,"","public");
  const named=storage.postEventChatMessage(id,guest.id,"New public message");
  const rows=read();
  masked(rows[0]);
  masked(rows[1]);
  assert.equal(rows[2].userId,guest.id);
  assert.equal(rows[2].id,named.id);
  masked(storage.getEventChatMessages(id,guest.id).messages[0]);
  assert.equal(storage.getEventChatMessages(id,outsider.id).messages.length,0);
  const chat={room:chatRooms.event(id),member:(u:number)=>eventChatAccess(id,u).open,blocked:()=>false};
  moderateChat(db,chat,host.id,{action:"claim"});
  const muted=moderateChat(db,chat,host.id,{action:"mute",message:Number(old)});
  assert.equal(muted.restrictions[0].name,"Anonymous");
  assert.equal(db.prepare("SELECT is_anonymous FROM event_chat_messages WHERE id=?").pluck().get(old),0);
});
