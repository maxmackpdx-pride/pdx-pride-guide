import test from "node:test";
import assert from "node:assert/strict";
import type {CalendarItem} from "./EventzCalendar";
import {canCompare, dateAfter, eveningLabel, groupShows, upcoming} from "./eventDayModel";
import {dedupeEvents} from "@shared/eventDedupe";
const today="2026-11-01";
const row=(n:number,id=n+1,roomName="Room "+id)=>({
  event:{id,venueName:"Alder Hall",address:"123 Sample St",title:"Dance",roomName,dateStart:dateAfter(today,n)+"T21:00",
    isPublic:true,isPrivate:false,status:"LIVE"},day:dateAfter(today,n),start:Date.parse(dateAfter(today,n)+"T21:00-08:00"),past:false,
} as CalendarItem);
test("the Portland label changes at 4 PM after the fall clock change",()=>{
  assert.equal(eveningLabel(today,Date.parse("2026-11-01T23:59:59Z")),"Today");
  assert.equal(eveningLabel(today,Date.parse("2026-11-02T00:00:00Z")),"Tonight");
  assert.equal(eveningLabel("2026-03-08",Date.parse("2026-03-08T23:00:00Z")),"Tonight");
});
test("Sunday through Saturday is seven dates, regardless of DST",()=>{
  const items=Array.from({length:9},(_,i)=>row(i));
  assert.deepEqual(upcoming(items,today,"week"),items.slice(0,7));
  assert.deepEqual(upcoming(items,today,"tomorrow"),[items[1]]);
  assert.equal(dateAfter("2026-12-31",1),"2027-01-01");
  assert.equal(dateAfter("2026-03-07",2),"2026-03-09");
});
test("different rooms survive deduplication and pair only at the same public address and date",()=>{
  const a=row(0), b=row(0,2), c=row(0,3,"  ROOM  2 "), d=row(1);
  assert.deepEqual(dedupeEvents([a.event,b.event,c.event]).map(v=>v.id),[1,2]);
  assert.equal(groupShows([a,b,d]).length,2);
  assert.equal(canCompare(a,b,0),true);
  assert.equal(canCompare(a,b,a.start),false);
  assert.equal(canCompare(a,d,0),false);
  for(const change of [{address:"Elsewhere"},{isPrivate:true},{status:"PENDING"},{id:1},{isHouseParty:true}])
    assert.equal(canCompare(a,{...b,event:{...b.event,...change}} as CalendarItem,0),false);
});
