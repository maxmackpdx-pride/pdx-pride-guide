import { weekdayStyle } from "@/lib/dsColors";
import { fullMapHref } from "@/components/demo-b/fullMap";
import { MapShortcut } from "@/components/demo-b/WorldMap";
import { useContext, useState } from "react";
import { RidezMapSelection } from "./sharedMapWorld";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { ArrowUpRight, ChevronRight, MapPin } from "lucide-react";
import { Link, useLocation } from "wouter";
import { RidezPage, type RideChoice, type EventOffer, type RideSelection } from "@/components/map-drawers/RidezPages";

import RideHome from "../ridez/RideHome";
import "../ridez/RidezV9.css";

type Waypoint = EventOffer & {
  id: number; title: string; eventId: number; lat: number | null; lng: number | null;
  estimatedArrivalAt?: number | null;
  leaveBy: number | null; remaining: number; kind: "carpool" | "home" | "afterz";
};
const arrivalClock = new Intl.DateTimeFormat("en-US", { hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles" });
const waypoints = "/api/night/ride-waypoints";
const time = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

// The ride board owns polling and permissions. Share its account-scoped result,
// and map only the public event. A pickup or private destination never enters a URL.
function RideVenues() {
  "use memo";
  const { user } = useAuth();
  const offers = useQuery<Waypoint[]>({
    queryKey: [waypoints, user?.id], enabled: !!user, gcTime: 0, staleTime: 15_000,
    queryFn: () => apiRequest("GET", waypoints).then(r => r.json()),
  });
  if (!user || !offers.isSuccess) return null;
  const mapped = offers.data.filter(o => o.remaining > 0 && Number.isSafeInteger(o.eventId) && o.eventId > 0 &&
    Number.isFinite(o.lat) && Number.isFinite(o.lng)).slice(0, 12);
  if (!mapped.length) return null;
  return <section className="bn-list" aria-label="Map a ride">
    <h3>Map a ride</h3>
    <div className="bn-rail">
      {mapped.map(o => <Link key={o.id} href={fullMapHref("ridez", "/placez/map?mode=mapz&event=" + o.eventId)}>
        <small>{o.kind === "carpool" ? "Going" : "Departing"} · {o.remaining} {o.remaining === 1 ? "seat" : "seats"}</small>
        <strong>{o.title}</strong>
        {o.leaveBy != null && Number.isFinite(o.leaveBy) && <small className="ride-window" style={weekdayStyle(time.format(o.leaveBy)) as React.CSSProperties}>Leave by {time.format(o.leaveBy)} PT</small>}
        <span><MapPin aria-hidden size={16}/> Event map</span>
      </Link>)}
    </div>
  </section>;
}

function AvailableRides({openRide,timing}:{
  openRide:(ride:RideSelection)=>void; timing?:RideChoice["timing"];
}) {
  const { user }=useAuth();
  const query=useQuery<Waypoint[]>({
    queryKey:[waypoints,user?.id],enabled:!!user,staleTime:0,gcTime:0,retry:false,
    queryFn:()=>apiRequest("GET",waypoints).then(r=>r.json()),
  });
  const [limit,setLimit]=useState(4);
  if(!user)return null;
  if(query.isPending)return <p role="status">Loading rides…</p>;
  if(query.isError)return <div role="alert">Matching unavailable. Your place is saved.
    <button type="button" onClick={()=>void query.refetch()}>Try again</button></div>;
  const now=Date.now();
  const rows=query.data.filter(o=>{
    if(o.kind!=="carpool" || o.mine || o.declined || o.myRequest===1 || o.myRequest===0 || o.remaining<1) return false;
    const start=o.leaveBy ?? o.eventStartsAt;
    if(!start)return true;
    return start>now && (timing!=="now" || start<=now+3*3600000);
  }).sort((a,b)=>(a.leaveBy??a.eventStartsAt??Infinity)-(b.leaveBy??b.eventStartsAt??Infinity));
  const groups=new Map<string,Waypoint[]>();
  for(const o of rows){
    const key=o.eventId+"/"+o.occurrence;
    groups.set(key,[...groups.get(key)??[],o]);
  }
  if(!groups.size)return <p role="status">No rides in this direction yet. Choose an event to ask for one.</p>;
  return <div className="ride-routes" data-ridez="U14">
    {[...groups].slice(0,limit).map(([key,group])=>{
      const first=group[0];
      return <section key={key} className="ride-route">
        <h2>{first.title}</h2>
        {first.eventStartsAt && <small className="ride-label" style={weekdayStyle(time.format(first.eventStartsAt)) as React.CSSProperties}>Show starts {time.format(first.eventStartsAt)}</small>}
        {group.map(o=><button className="ride-option" type="button" key={o.id}
          onClick={()=>openRide({rideId:o.id,eventId:o.eventId,occurrence:o.occurrence,title:o.title,kind:o.kind,intent:"need"})}>
          <span className="ride-initial" aria-hidden>{o.driver?.slice(0,1)||"•"}</span>
          <span className="ride-person"><strong>{o.driver || "Driver"}</strong>
            <small className="ride-label">{o.remaining} {o.remaining===1?"seat":"seats"}</small></span>
          <span className="ride-leave"><strong style={o.leaveBy ? weekdayStyle(time.format(o.leaveBy)) as React.CSSProperties : undefined}>{o.leaveBy?time.format(o.leaveBy):"One way"}</strong>
            <span>{o.estimatedArrivalAt
              ? "Est. arrival " + arrivalClock.format(o.estimatedArrivalAt)
              : [o.area,o.destination].filter(Boolean).join(" to ") || "View route"}</span></span>
          <ChevronRight aria-hidden size={16}/>
        </button>)}
      </section>;
    })}
    {groups.size>limit && <button type="button" onClick={()=>setLimit(limit+4)}>More rides</button>}
  </div>;
}

function RideLaunch({ choice, choose, openRide }: {
  choice:RideChoice|null; choose:(next:RideChoice|null)=>void;openRide:(ride:RideSelection)=>void;
}) {
  const {user}=useAuth();
  const intent=choice?.intent??"need";
  const mode=choice?.home?"home":intent;
  const scope=choice?.scope??"events";
  const select=(key:"need"|"offer"|"home")=>choose({
    intent:key==="offer"?"offer":"need",home:key==="home",timing:key==="home"?"now":choice?.timing??"now",scope:"events",
  });
  return <>
    <nav className="ride-modes" aria-label="Ride type">
      {([["need","Need a ride"],["offer","Offer seats"],["home","Ride home"]] as const).map(([key,label])=>
        <button key={key} type="button" aria-pressed={mode===key} onClick={()=>select(key)}>{label}</button>)}
    </nav>
    {mode==="home" ? <>
      {user && <RideHome/>}
      <p>Choose the event you’re leaving. Ride matching requires check-in at the venue.</p>
    </> : <>
      {mode==="need" && scope==="events" && <AvailableRides openRide={openRide} timing={choice?.timing}/>}
      <div className="ride-times" role="group" aria-label="Departure">
        {(["now","later"] as const).map(timing=><button type="button" key={timing}
          aria-label={(mode==="need"?"I need a ride ":"I’m offering a ride ")+timing}
          aria-pressed={choice?.timing===timing}
          onClick={()=>choose({intent,timing,scope:timing==="later"&&scope==="nearby"?"events":scope})}>
          {timing==="now"?"Now":"Later"}</button>)}
      </div>
      {choice && <div className="ride-times" role="group" aria-label="Ride destination">
        {(["events","outzide","nearby"] as const).map(value=>value==="nearby"&&choice.timing!=="now"?null:
          <button type="button" key={value} aria-pressed={scope===value} onClick={()=>choose({...choice,scope:value})}>
            {value==="events"?"Events":value==="nearby"?"Nearby":"Outzide"}
          </button>)}
      </div>}
      {scope==="outzide" && <p>Ride posts appear on the public destination wall.</p>}
      {choice && scope!=="outzide" && <p>Meet in public. Only share pickup details after approval.</p>}
    </>}
  </>;
}

export default function NightRidez() {
  "use memo";
  const [path] = useLocation();
  const selected = useContext(RidezMapSelection);
  return <>
    <RidezPage launcher={RideLaunch} selection={selected ? { ...selected.selection, kind:"carpool" } : undefined} onSelectionClose={selected?.onClose}/>
    {!selected && <RideVenues/>}
    {!["/map","/placez/map"].includes(path) && <MapShortcut room="ridez" className="bn-row">
      <MapPin aria-hidden />Open Ridez on the map<ArrowUpRight aria-hidden />
    </MapShortcut>}
  </>;
}
