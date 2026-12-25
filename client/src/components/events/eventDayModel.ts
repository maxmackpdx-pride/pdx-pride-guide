import type { CalendarItem } from "./EventzCalendar";
import { parsePacificDateTime } from "@shared/missedConnections";

export function dateAfter(day:string, n:number) {
  const d=new Date(day+"T12:00:00Z");
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function eveningLabel(today:string, now:number) {
  return now >= (parsePacificDateTime(today+"T16:00") ?? Infinity) ? "Tonight" : "Today";
}
export type WindowId="today"|"tomorrow"|"week";
export function upcoming(items:CalendarItem[], date:string, window:WindowId) {
  const first=window==="tomorrow"?dateAfter(date,1):date;
  const last=window==="week"?dateAfter(date,6):first;
  return items.filter(i=>!i.past && ((i.day>=first && i.day<=last) ||
    (i.live && i.day<first && window!=="tomorrow"))).sort((a,b)=>a.start-b.start||a.event.id-b.event.id);
}
const normalize=(s:string|null|undefined)=>s?.toLowerCase().trim().replace(/\s+/g," ")||"";
export function sameBuilding(a:CalendarItem,b:CalendarItem) {
  const name=normalize(a.event.venueName), street=normalize(a.event.address);
  return a.event.id!==b.event.id && a.day===b.day && !a.event.isHouseParty && !b.event.isHouseParty &&
    !!street && !!name && !/private|register|tba|tbd|withheld|rsvp/.test(name+" "+street) &&
    name===normalize(b.event.venueName) && street===normalize(b.event.address);
}
export function groupShows(items:CalendarItem[]) {
  const groups:CalendarItem[][]=[];
  for(const item of items){
    const group=groups.find(g=>g.length===1 && sameBuilding(g[0],item));
    if(group) group.push(item); else groups.push([item]);
  }
  return groups;
}
export function canCompare(a:CalendarItem,b:CalendarItem,now:number) {
  return sameBuilding(a,b) && [a,b].every(r=>r.event.id>0 && !r.past && r.start>now && r.event.status==="LIVE" &&
    r.event.isPublic && !r.event.isPrivate);
}
