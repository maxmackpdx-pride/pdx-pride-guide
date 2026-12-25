import assert from "node:assert/strict";
import test from "node:test";
import type { FriendPlan } from "@shared/friendPlans";
import type { RidePickup } from "@shared/ridePickups";
import type { WorkItem } from "@shared/workInbox";
import type { Gathering } from "@/components/afterz/AfterzInvitations";
import { decisionLanes } from "./decisionLanes";

const when = Date.UTC(2030, 4, 20, 2);
const plan: FriendPlan = {
  id:"p",name:"Dinner",city:"Portland",startsAt:when+3600000,creator:{id:1,name:"Alex"},
  invited:false,members:[],privateStops:[],poll:{
    closed:false,closesAt:when+10000,revision:1,myVote:null,choices:[],pick:null,confirmedBy:null,needsAnswer:false,
  },
};
const work: WorkItem = {key:"r",title:"Review",target:"applications",focus:"application-1",lane:"answer",at:new Date(when).toISOString(),read:true};
const seat: RidePickup = {id:"s",version:2,offerId:3,eventId:4,day:"2030-05-19",title:"Phase",peer:"Sam",driver:false,
  pickupAt:when+900000,proposedAt:when+1200000,reminderAt:when+300000,decision:null};
const invite: Gathering = {id:"after",title:"After the show",hostName:"Lee",closesAt:when+7200000,role:"guest"};

test("reading a work alert leaves the action open until the authorized feed removes it",()=>{
  const lanes=decisionLanes(1,[work,{...work,key:"my",lane:"asked"}],[],[],[],when);
  assert.deepEqual(lanes.answer,[{kind:"work",item:work}]);
  assert.equal(lanes.asks.length,1);
  assert.equal(decisionLanes(1,[],[],[],[],when).answer.length,0);
});
test("plan owner may have a ballot to answer and an outgoing ask. Other voters see their own result",()=>{
  const owner=decisionLanes(1,[],[plan],[],[],when);
  assert.equal(owner.answer.length,1);
  assert.equal(owner.asks.length,1);
  const vote={...plan,poll:{...plan.poll!,myVote:12}};
  const member=decisionLanes(2,[],[vote],[],[],when);
  assert.equal(member.answer.length,0);
  assert.equal(member.asks.length,1);
  const chosen={...plan,poll:{...vote.poll,pick:12,confirmedBy:3,needsAnswer:true}};
  assert.equal(decisionLanes(2,[],[chosen],[],[],when).answer.length,1);
  assert.equal(decisionLanes(2,[],[{...chosen,poll:{...chosen.poll,needsAnswer:false}}],[],[],when).answer.length,0);
});
test("W339 dinner context never adds another decision before or after joining",()=>{
  const dinner={placeId:9,name:"Sidecar",startsAt:when+5000,partySize:3,revision:1,notifyFailed:false};
  const invited={...plan,dinner,invited:true,poll:null};
  const joined={...plan,dinner};
  const pending=(item:FriendPlan)=>decisionLanes(2,[],[item],[],[],when).answer;
  assert.deepEqual(pending(invited),[{kind:"plan",item:invited}]);
  assert.deepEqual(pending(joined),[{kind:"plan",item:joined}]);
  assert.deepEqual(pending({...joined,poll:{...plan.poll!,myVote:12}}),[]);
  assert.deepEqual(pending({...joined,poll:null}),[]);
});
test("only a pending pickup appears, on different sides for the driver and passenger",()=>{
  const driver={...seat,driver:true},done={...seat,proposedAt:null};
  const lanes=decisionLanes(1,[],[],[seat,driver,done],[],when);
  assert.deepEqual(lanes.answer,[{kind:"pickup",item:seat}]);
  assert.deepEqual(lanes.asks,[{kind:"pickup",item:driver}]);
});
test("private requests and invites stay in separate lists and expired or revoked records disappear",()=>{
  const pending:Gathering={...invite,role:"pending"};
  const lanes=decisionLanes(1,[],[],[],[invite,pending,{...invite,role:"revoked"},{...invite,closesAt:when}],when);
  assert.deepEqual(lanes.answer,[{kind:"invite",item:invite}]);
  assert.deepEqual(lanes.asks,[{kind:"invite",item:pending}]);
});
