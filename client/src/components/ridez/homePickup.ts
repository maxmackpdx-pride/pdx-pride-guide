import {pacificCalendarDate, parsePacificDateTime} from "@shared/missedConnections";
import type {RidePickup} from "@shared/ridePickups";

export type RideHomeProps={eventId?:number;occurrence?:string;seatId?:string};
export type HomePoint=RidePickup & {kind:"home";driver:false;meeting:string;pointConfirmed:boolean};

const zone="America/Los_Angeles";
const date=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"short",month:"short",day:"numeric"});
const clock=new Intl.DateTimeFormat("en-US",{timeZone:zone,hour:"numeric",minute:"2-digit"});

// Only the approved rider projection can supply a private meeting point.
// Never fall back to the public board, the event pin or a prior seat.
export function homePickups(rows:RidePickup[],scope:RideHomeProps,now:number):HomePoint[]{
  const day=scope.occurrence===undefined ? undefined : pacificCalendarDate(scope.occurrence);
  return rows.filter((seat):seat is HomePoint=>
    seat.kind==="home" && seat.driver===false && typeof seat.meeting==="string" && !!seat.meeting.trim() &&
    typeof seat.pointConfirmed==="boolean" && !!seat.id && Number.isSafeInteger(seat.version) && seat.version>=0 &&
    Number.isFinite(seat.pickupAt) && seat.pickupAt>now && !!pacificCalendarDate(seat.day) &&
    (scope.eventId===undefined || seat.eventId===scope.eventId) &&
    (scope.seatId===undefined || seat.id===scope.seatId) &&
    (scope.occurrence===undefined || seat.day===day)
  ).sort((a,b)=>a.pickupAt-b.pickupAt);
}

export function homeLabels(seat:HomePoint){
  const destination=seat.area?.trim() || seat.destination?.trim();
  const origin=seat.venue?.trim() || seat.title;
  const eventDay=parsePacificDateTime(seat.day);
  const eventTime=seat.eventStartsAt && Number.isFinite(seat.eventStartsAt) ? " · "+clock.format(seat.eventStartsAt)+" PT" : "";
  return {
    route:destination ? origin+" to "+destination : "Ride home from "+origin,
    event:seat.title+(eventDay===null?"":" · "+date.format(eventDay))+eventTime,
    departure:date.format(seat.pickupAt)+" · "+clock.format(seat.pickupAt)+" PT",
    clock:clock.format(seat.pickupAt),
  };
}

// A previous review can never authorize a replacement point or a departure
// change. A pending proposal must be answered separately in Inbox.
export function homeAction(seat:HomePoint,reviewedVersion:number,now:number){
  if(seat.pickupAt<=now) return "expired";
  if(seat.proposedAt!==null) return "inbox";
  if(seat.pointConfirmed) return "confirmed";
  if(reviewedVersion!==seat.version) return "changed";
  return "confirm";
}

// R40, V8 pp.296–298. Count from the rider's effective departure, even if a
// separate proposal is pending. Recalculate from wall time after a sleeping tab.
export function homeCountdown(seat:HomePoint,now:number){
  const remaining=seat.pickupAt-now;
  if(!Number.isFinite(remaining)||remaining<=0)return null;
  const pad=(n:number)=>String(n).padStart(2,"0");
  if(remaining<60_000){
    const seconds=Math.ceil(remaining/1000);
    return {value:pad(seconds)+"S",label:seconds+(seconds===1?" second":" seconds"),
      nextAt:seat.pickupAt-(seconds-1)*1000};
  }
  const total=Math.ceil(remaining/60_000);
  const hours=Math.floor(total/60),minutes=total%60;
  return {
    value:pad(hours)+"H "+pad(minutes)+"M",
    label:[hours?hours+(hours===1?" hour":" hours"):"",minutes?minutes+(minutes===1?" minute":" minutes"):""].filter(Boolean).join(" "),
    nextAt:seat.pickupAt-(total===1?59_000:(total-1)*60_000),
  };
}
