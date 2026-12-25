import {useEffect, useRef, useState} from "react";
import {Link} from "wouter";
import {ChevronRight} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import {searchBuildings} from "@shared/searchBuildings";
import {parsePacificDateTime} from "@shared/missedConnections";
import type {Listing} from "./discoveryListing";

type Room = {eventIds?:number[];id:number;name:string;type:string;entrance:string};
type Mode = "place" | "building" | "compare" | number;
const stamp = new Intl.DateTimeFormat("en-US",{
  weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles",
});

// Only confirmed public street matches can link independent listings. An
// editor's room assignment never implies ownership of a co-located business.
function neighbors(item:Listing,items:Listing[]) {
  const group=searchBuildings([item,...items.filter(other=>other.place.id!==item.place.id)]
    .filter(other=>other.locations.length<=1)
    .map(row=>({type:"place",name:row.place.name,id:String(row.place.id),address:row.place.address,row})))
    .find(building=>building.rooms.some(room=>room.row===item));
  return group?.rooms.map(r=>r.row) ?? [item];
}

export function BuildingDirectory({item,items,onSelect,art,loading,refresh,children}:{
  item:Listing;items:Listing[];onSelect:(id:number)=>void;
  loading:boolean;refresh:()=>void;art:React.ReactNode;children:React.ReactNode;
}) {
  const [mode,setMode]=useState<Mode>("place");
  const heading=useRef<HTMLHeadingElement>(null);
  const {place}=item;
  const roomQuery=useQuery<Room[]>({
    queryKey:["/api/directory",place.id,"rooms"],staleTime:0,retry:1,refetchOnWindowFocus:true,
    queryFn:async({signal})=>{
      const response=await fetch("/api/directory/"+place.id+"/rooms",{signal,cache:"no-store"});
      if (!response.ok) throw Error("Directory unavailable");
      const {rooms}=await response.json();
      if (!Array.isArray(rooms)) throw Error("Invalid room list");
      return rooms;
    },
  });
  const rooms=roomQuery.isError ? [] : roomQuery.data ?? [];
  const venues=neighbors(item,items);
  const active=rooms.find(r=>r.id===mode);
  const hasBuilding=venues.length>1 || !!rooms.length;
  const title=active?.name ?? (mode==="compare" ? "Compare shows" : mode==="building" ? place.buildingName || place.name : place.name);
  const shows=venues.flatMap(({place:p})=>(p.upcomingEvents??[]).flatMap(event=>{
    const at=parsePacificDateTime(event.dateStart);
    if(!at || event.previewExample || event.id<=0) return [];
    return [{at,source:p.name,id:event.id,title:event.title}];
  })).sort((a,b)=>a.at-b.at).filter((e,i,list)=>list.findIndex(x=>x.id===e.id && x.at===e.at)===i);
  const roomShows=(room:Room)=>shows.filter(e=>room.eventIds?.includes(e.id) && e.source===place.name);
  const displayRoom=(id:number)=>rooms.find(r=>r.eventIds?.includes(id))?.name;
  const gigs=venues.flatMap(({place:p})=>(p.gigs??[]).map(g=>({...g,venue:p.name})));
  const state=roomQuery.isPending ? <p role="status">Loading directory records…</p>
    : roomQuery.isError ? <div role="alert">Directory unavailable.
      <button type="button" className="pzr-btn" onClick={()=>void roomQuery.refetch()}>Try again</button></div> : null;
  useEffect(()=>{
    const node=heading.current;
    if(!node) return;
    node.closest(".pzr-sheet")?.scrollTo(0,0);
    node.focus({preventScroll:true});
  },[mode]);
  if(mode==="place") return <>
    <div className="pzr-venue-title">
      <p className="pzr-d-kick">Placez / {item.area || "Portland"}</p>
      <h2 className="pzr-d-name" id="pzrDName">{place.name}</h2>
    </div>
    {art}
    <div className="pzr-d-main">
      {place.entrance && <p className="pzr-fact">{[place.buildingName,place.entrance].filter(Boolean).join(" · ")}</p>}
      {hasBuilding && <button type="button" className="pzr-route" onClick={()=>setMode("building")}>
        Building directory<ChevronRight aria-hidden size={18}/></button>}
      {state}
      {children}
      <section className="pzr-upcoming" aria-label="Upcoming at this venue">
        <h3>Upcoming at {place.name}</h3>
        {loading ? <p role="status">Loading upcoming shows…</p>
          : place.upcomingEvents===undefined ? <div role="alert">Show listings unavailable.
            <button type="button" className="pzr-btn" onClick={refresh}>Try again</button></div>
          : !place.upcomingEvents.length ? <p>No upcoming events listed.</p>
          : <button type="button" className="pzr-route" onClick={()=>setMode("compare")}>Compare shows<ChevronRight aria-hidden size={18}/></button>}
      </section>
    </div>
  </>;
  const gallery=typeof mode==="number";
  return <section className="pzr-building" data-placez={gallery?"U75":"U76"}>
    <div className="pzr-venue-title">
      <p className="pzr-d-kick">Placez / {gallery?"Room":mode==="building"?"Building directory":place.name}</p>
      <h2 ref={heading} tabIndex={-1} className="pzr-d-name" id="pzrDName">{title}</h2>
    </div>
    {gallery && active && art}
    <div className="pzr-d-main">
      {state}
      {gallery ? active ? <>
        <h3>{active.type}</h3>
        <p className="pzr-fact">{active.entrance}</p>
        <p>{place.name}</p>
        {roomShows(active).map(e=><Link className="pzr-room" key={e.id+"-"+e.at}
          href={"/events/"+e.id} state={{fromDrawer:true}}>
          <span><strong>{e.title}</strong>{stamp.format(e.at)}</span><ChevronRight aria-hidden/>
        </Link>)}
        {place.address && <p>{place.address}</p>}
      </> : !state && <p role="status">This room is no longer listed.</p>
      : mode==="compare" ? <>
        {!shows.length && <p>No upcoming events listed.</p>}
        {shows.map(e=><Link key={e.id+"-"+e.at} className="pzr-room" state={{fromDrawer:true}} href={"/events/"+e.id}>
          <span><strong>{e.title}</strong>{displayRoom(e.id) || e.source} · {stamp.format(e.at)}</span><ChevronRight aria-hidden/>
        </Link>)}
      </> : <>
        {!hasBuilding && !state && <p role="status">No matching records.</p>}
        {rooms.map(r=><button type="button" className="pzr-room" key={r.id} onClick={()=>setMode(r.id)}>
          <span><strong>{r.name}</strong>{r.type} · {r.entrance}
          {roomShows(r).slice(0,1).map(e=><span key={e.id}>{e.title} · {stamp.format(e.at)}</span>)}</span><ChevronRight aria-hidden/>
        </button>)}
        {venues.length>1 && venues.map(({place:p})=><button type="button" key={p.id} className="pzr-room"
          onClick={()=>p.id===place.id ? setMode("place") : onSelect(p.id)}>
          <span><strong>{p.name}</strong>{p.entrance || p.type}
          {shows.filter(e=>e.source===p.name).slice(0,1).map(e=><span key={e.id}>{e.title} · {stamp.format(e.at)}</span>)}</span>
          <ChevronRight aria-hidden/></button>)}
        {gigs.map(g=><Link key={g.id+"-"+g.venue} className="pzr-room" state={{fromDrawer:true}}
          href={"/b?drawer=gigz&board=gigz&post=gigz%3A"+g.id+"&listing=1"}>
          <span><strong>{g.title}</strong>Gigz · {g.venue}</span><ChevronRight aria-hidden/></Link>)}
        {!!shows.length && <button className="pzr-route" type="button" onClick={()=>setMode("compare")}>Compare shows</button>}
      </>}
      <button className="pzr-route" type="button" onClick={()=>setMode(mode==="building" || !hasBuilding?"place":"building")}>
        {mode==="building" || !hasBuilding ? "Back to "+place.name : "Building directory"}</button>
    </div>
  </section>;
}
