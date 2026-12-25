import test from "node:test";
import assert from "node:assert/strict";
import {homeAction,homeCountdown,homeLabels,homePickups,type HomePoint} from "./homePickup";
import type {RidePickup} from "@shared/ridePickups";

const now=Date.parse("2026-12-27T00:55:00-08:00");
const pickupAt=Date.parse("2026-12-27T01:15:00-08:00");
const seat:HomePoint={id:"current",eventId:8,offerId:7,day:"2026-12-26",title:"Phase",
  kind:"home",driver:false,meeting:"Under the blue awning",area:"Kerns",venue:"Alder Hall",destination:"Kerns",
  peer:"Sam",eventStartsAt:Date.parse("2026-12-26T20:45:00-08:00"),pickupAt,reminderAt:pickupAt-600_000,version:3,decision:null,proposedAt:null,pointConfirmed:false};

test("U34 includes only approved current rider points with complete private context",()=>{
  const rows:RidePickup[]=[seat,{...seat,kind:"carpool"},{...seat,driver:true},{...seat,meeting:null},
    {...seat,meeting:"   "},{...seat,kind:undefined},{...seat,pickupAt:now},{...seat,pointConfirmed:undefined}];
  assert.deepEqual(homePickups(rows,{},now),[seat]);
  assert.deepEqual(homePickups([],{},now),[]);
  assert.deepEqual(homePickups([seat],{},pickupAt),[]);
});

test("U34 filters the original Pacific occurrence and exact seat, independent of the next-day departure",()=>{
  const query=(scope:Parameters<typeof homePickups>[1])=>homePickups([seat],scope,now);
  assert.deepEqual(query({eventId:8,occurrence:"2026-12-27T04:45:00Z",seatId:"current"}),[seat]);
  assert.deepEqual(query({eventId:8,occurrence:"2026-12-27"}),[]);
  assert.deepEqual(query({eventId:8,occurrence:"bad date"}),[]);
  assert.deepEqual(query({seatId:"released"}),[]);
  assert.deepEqual(query({eventId:9}),[]);
  assert.deepEqual(homeLabels(seat),{route:"Alder Hall to Kerns",event:"Phase · Sat, Dec 26 · 8:45 PM PT",
    clock:"1:15 AM",departure:"Sun, Dec 27 · 1:15 AM PT"});
});

test("U35–36 require review of the current version and a separate answer to a time change",()=>{
  const proposed={...seat,proposedAt:pickupAt+15*60_000};
  assert.equal(homeAction(proposed,seat.version,now),"inbox");
  assert.equal(homeLabels(proposed).clock,"1:15 AM");
  assert.equal(homeAction(seat,seat.version-1,now),"changed");
  assert.equal(homeAction(seat,seat.version,now),"confirm");
  assert.equal(homeAction({...seat,pointConfirmed:true},seat.version,now),"confirmed");
  assert.equal(homeAction({...seat,pointConfirmed:true},seat.version,pickupAt),"expired");
});

test("R40 countdown follows the effective seat across proposals, a changed pickup and sleep",()=>{
  const pending={...seat,proposedAt:pickupAt+15*60_000};
  assert.deepEqual(homeCountdown(pending,now),{value:"00H 20M",label:"20 minutes",nextAt:now+60_000});
  assert.equal(homeCountdown({...pending,decision:"kept",proposedAt:null},now)?.value,"00H 20M");
  const changed={...seat,pickupAt:pending.proposedAt};
  assert.equal(homeCountdown(changed,now)?.value,"00H 35M");
  assert.equal(homeCountdown(changed,now+32*60_000)?.value,"00H 03M");
  assert.equal(homeCountdown(seat,now-60*60_000)?.value,"01H 20M");
});

test("R40 countdown never shows zero minutes early and drops the expired pickup",()=>{
  assert.deepEqual(homeCountdown(seat,pickupAt-60_000),
    {value:"00H 01M",label:"1 minute",nextAt:pickupAt-59_000});
  assert.deepEqual(homeCountdown(seat,pickupAt-59_000),
    {value:"59S",label:"59 seconds",nextAt:pickupAt-58_000});
  assert.deepEqual(homeCountdown(seat,pickupAt-1),{value:"01S",label:"1 second",nextAt:pickupAt});
  assert.equal(homeCountdown(seat,pickupAt),null);
  assert.equal(homeCountdown(seat,pickupAt+1),null);
  assert.deepEqual(homePickups([seat],{},pickupAt),[]);
});
