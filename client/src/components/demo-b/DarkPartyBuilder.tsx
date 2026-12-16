import { locationAreas, locationDisclosureLabel } from "@shared/locationDisclosure";
import { useState } from "react";
import { Building2, Hotel, House, MapPin } from "lucide-react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { afterzClosesAt } from "@shared/afterzWindow";
import { parsePacificDateTime } from "@shared/missedConnections";
import { capHint, placeMax, placeTypes, type PlaceType } from "@shared/partyDoor";
import {
  darkPartyPath, darkPartyRules, darkPartyTypes, partyBounds, partyLocalTime,
} from "@shared/zaydarkParties";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { builderHref } from "./builders";

const placeIcons = { apartment: Building2, house: House, hotel: Hotel };

// Initial suggestions are all local Pacific wall times, even on a phone
// travelling in another time zone or a night spanning a DST change.
function suggestTimes(start: string) {
  const instant = parsePacificDateTime(start);
  if (!instant) return { start, end:"", arriveFrom:"", arriveBy:"", entryCutoff:"" };
  const limit = afterzClosesAt(instant);
  return {
    start, end:partyLocalTime(Math.min(instant + 3*3600000,limit)),
    arriveFrom:start, arriveBy:partyLocalTime(Math.min(instant + 3600000,limit)), entryCutoff:"",
  };
}

export default function DarkPartyBuilder({ account, name, onCreated }: {
  account: number; name: string; onCreated: (id:string)=>void;
}) {
  const client=useQueryClient();
  const [requestId]=useState(()=>crypto.randomUUID());
  const [place,setPlace]=useState<PlaceType>();
  const [capacity,setCapacity]=useState("12");
  const [types,setTypes]=useState<string[]>([]);
  const [times,setTimes]=useState(()=>suggestTimes(""));
  const create=useMutation({
    mutationFn: (data:FormData) => apiRequest("POST",darkPartyPath,{
      ...Object.fromEntries(data),placeType:place,types,requestId,viewerId:account,
    }).then(r=>r.json() as Promise<{id:string}>),
    onSuccess: ({id})=>{
      void client.invalidateQueries({queryKey:[darkPartyPath]});
      onCreated(id);
    },
  });
  const bounds=partyBounds(Date.now());
  const closes=times.start ? parsePacificDateTime(times.start) : null;
  const hint=place && capHint(place,Number(capacity));
  return <>
    <h2>Host a private night</h2>
    <div className="dn-places" role="group" aria-label="Place type">
      {placeTypes.map(value=>{
        const Icon=placeIcons[value];
        return <button key={value} type="button" className="bn-btn" aria-pressed={value===place}
          onClick={()=>{setPlace(value); if(Number(capacity)>placeMax(value)) setCapacity(String(placeMax(value)));}}>
          <Icon aria-hidden/>{value}
        </button>;
      })}
    </div>
    <div className="dn-places dn-places--public">
      <Link className="bn-btn" href={builderHref("eventz")+"&source=zaydark"} state={{builderFromBrowse:true}}>
        <MapPin aria-hidden/>Venue · Public Eventz
      </Link>
    </div>
    {!place ? <p>Choose a private place to set your guest cap. Venue opens the public Eventz submission.</p> :
      <form onSubmit={e=>{ e.preventDefault(); if(!create.isPending) create.mutate(new FormData(e.currentTarget)); }}>
        <label>Max guests · up to {placeMax(place)}<input type="number" inputMode="numeric" min={1} step={1}
          max={placeMax(place)} required name="maxGuests" value={capacity} onChange={e=>setCapacity(e.target.value)}/></label>
        <small role="status">{hint || "Guests you approve after the cap join the waitlist."}</small>
        <label>Party name<input name="title" maxLength={80} required /></label>
        <label>Neighborhood<select name="neighborhood" aria-label="Neighborhood" required defaultValue="">
          <option value="" disabled>Choose an area</option>
          {locationAreas.map(area => <option key={area.id}>{area.label}</option>)}
        </select></label>
        <small>Invitees see the name, neighborhood and rules right away. Keep street, unit and door details private below.</small>
        <div className="dn-types" role="group" aria-label="Party types">
          {darkPartyTypes.map(tag=><button type="button" key={tag} aria-pressed={types.includes(tag)}
            onClick={()=>setTypes(types.includes(tag) ? types.filter(t=>t!==tag) : [...types,tag])}>{tag}</button>)}
        </div>
        <label>Starts · Pacific time<input name="start" type="datetime-local" {...bounds} required value={times.start}
          onChange={e=>setTimes(suggestTimes(e.target.value))}/></label>
        <label>Ends<input name="end" type="datetime-local" min={times.start} max={closes ? partyLocalTime(afterzClosesAt(closes)) : undefined}
          required value={times.end} onChange={e=>setTimes({...times,end:e.target.value})}/></label>
        <small>Up to 10 days ahead. The room and chat close at the first 6 AM Pacific after the start.</small>
        <label>Arrive from<input name="arriveFrom" type="datetime-local" required min={times.start} max={times.end}
          value={times.arriveFrom} onChange={e=>setTimes({...times,arriveFrom:e.target.value})}/></label>
        <label>Arrive by<input name="arriveBy" type="datetime-local" required min={times.arriveFrom} max={times.end}
          value={times.arriveBy} onChange={e=>setTimes({...times,arriveBy:e.target.value})}/></label>
        <label>No more entry after · optional<input name="entryCutoff" type="datetime-local" min={times.arriveBy} max={times.end}
          value={times.entryCutoff} onChange={e=>setTimes({...times,entryCutoff:e.target.value})}/></label>
        <small>The window suggests when to arrive. Set a cutoff to stop entry before the party ends.</small>
        <label>House rules<textarea name="rules" defaultValue={darkPartyRules} maxLength={600} rows={3} required/></label>
        <label>Private address · optional<input name="address" autoComplete="off" maxLength={240} /></label>
        <label>Door instructions · optional<textarea name="doorNotes" autoComplete="off" maxLength={500} rows={2}/></label>
        <small>{locationDisclosureLabel["authorized-exact"]}. An accepted cohost can also see these details starting 24 hours before the party.</small>
        <label>Cohost · optional<input name="cohost" placeholder="@username" autoCapitalize="none" autoComplete="off" maxLength={80} /></label>
        <small>Your cohost can invite, greet and remove guests. You approve requests.</small>
        <label><input type="checkbox" required name="shareName" value={name}/>
          <span>Show my Zaylist display name <b>{name}</b> to everyone invited, including by my cohost, and on my party messages.</span>
        </label>
        <small>Only people you or your cohost invite can see this party.</small>
        {create.isError && <p role="alert">{parseApiError(create.error,"Couldn’t create this party.")}</p>}
        <button type="submit" className="bn-btn bn-primary" disabled={create.isPending}>{create.isPending?"Creating…":"Create private night"}</button>
      </form>}
  </>;
}
