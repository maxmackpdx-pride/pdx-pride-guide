import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { findLocationArea, locationAreas } from "@shared/locationDisclosure";
import { parsePacificDateTime } from "@shared/missedConnections";
import "./RidezV9.css";

type Offer = {
  kind: "home" | "carpool";
  area: string; meeting: string; leaveBy: number | null;
  estimatedArrivalAt?: number;
  seats: number; oneWay: boolean; friendsOnly: boolean;
};
export type RideDraftGuard = (leave: () => void) => void;
const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone:"America/Los_Angeles",weekday:"long",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",
});

export default function RideOfferForm({direction,initialArea,eventTitle,venue,busy,send,offerGuard}:{
  offerGuard?: RefObject<RideDraftGuard | null>;
  direction:"arriving"|"departing"; initialArea:string; eventTitle?:string;venue?:string;
  eventId:number;checked:boolean;busy:boolean;send:(body:Offer)=>void;
}) {
  const home=direction==="departing";
  const [defaultArea]=useState(()=>findLocationArea(initialArea)?.label??"");
  const [area,setArea]=useState(defaultArea);
  const [meeting,setMeeting]=useState("");
  const [leave,setLeave]=useState("");
  const [arrival,setArrival]=useState("");
  const [seats,setSeats]=useState(2);
  const [oneWay,setOneWay]=useState(false);
  const [friendsOnly,setFriendsOnly]=useState(true);
  const [preview,setPreview]=useState<Offer|null>(null);
  const [error,setError]=useState("");
  const title=useRef<HTMLHeadingElement>(null);
  const moved=useRef(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const keep=useRef<HTMLButtonElement>(null);
  const pending=useRef<(() => void)|null>(null);
  const labelId=useId();
  const dirty=area!==defaultArea || !!(meeting || leave || arrival) || seats!==2 || oneWay || !friendsOnly;
  useImperativeHandle(offerGuard,()=> (next:()=>void)=>{
    if(busy)return;
    if(!dirty)return next();
    if(!dialog.current || dialog.current.open)return;
    pending.current=next;
    dialog.current.showModal();
    keep.current?.focus();
  });
  const dismiss=(discard:boolean)=>{
    const next=pending.current;
    pending.current=null;
    dialog.current?.close();
    if(discard && !busy)next?.();
  };
  useLayoutEffect(()=>{
    if(!moved.current){moved.current=true;return;}
    title.current?.scrollIntoView({block:"start"});
    title.current?.focus({preventScroll:true});
  },[preview]);
  const validate=(leaveBy:number|null,estimatedArrivalAt?:number|null)=>{
    if(meeting.trim().length<2)return "Add a public landmark where riders can find you.";
    if(leave && !leaveBy)return "Choose a valid Portland time.";
    if(leaveBy!==null && leaveBy<=Date.now())return "Choose a departure time in the future.";
    if(!home && arrival && (!estimatedArrivalAt || !leaveBy || estimatedArrivalAt<=leaveBy))
      return "Choose a departure time and an estimated arrival later than departure.";
    return "";
  };
  return <>
    <dialog className="ride-offer-v9" data-ridez="draft" ref={dialog} aria-labelledby={labelId}
      onCancel={e=>{e.preventDefault();e.stopPropagation();dismiss(false);}}
      onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation();}}>
      <h3 id={labelId}>Discard your trip edits?</h3>
      <p>Your changes to this trip haven’t been saved.</p>
      <button type="button" ref={keep} className="ride-commit" onClick={()=>dismiss(false)}>Keep editing</button>
      <button type="button" className="ride-discard" onClick={()=>dismiss(true)}>Discard</button>
    </dialog>
  {preview ? <section data-ridez="U57" className="ride-offer-v9" aria-label="Review offer">
    <small className="ride-label">Offer seats / {home?"Ride home":"Going"}</small>
    <h2 tabIndex={-1} ref={title}>{seats} seats {home?"from":"to"} {eventTitle||venue||"the event"}</h2>
    <div className="ride-summary">
      <strong>{preview.leaveBy?formatter.format(preview.leaveBy)+" PT":"One way"}</strong>
      {preview.estimatedArrivalAt && <p>Estimated arrival · {formatter.format(preview.estimatedArrivalAt)} PT</p>}
      <p>{home?[venue,area].filter(Boolean).join(" to "):[area,venue].filter(Boolean).join(" to ")}</p>
    </div>
    <div className="ride-summary">
      <h3>{friendsOnly?"Friends first":"Open offer"}</h3>
      <p>{friendsOnly?"Only mutual friends can request a seat.":"Eligible riders can request a seat."} You approve each rider separately.</p>
    </div>
    <div className="ride-summary"><h3>Approved riders only</h3><p>{meeting.trim()}</p></div>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="ride-commit" disabled={busy} onClick={()=>{
      const message=validate(preview.leaveBy,preview.estimatedArrivalAt);
      setError(message);
      if(!message && !busy)send(preview);
    }}>{busy?"Posting offer…":"Offer "+seats+" seats"}</button>
    <button type="button" disabled={busy} onClick={()=>{setError("");setPreview(null);}}>Back to offer</button>
  </section> : <form className="night-ride-offer ride-offer-v9" data-ridez="U54" onSubmit={e=>{
    e.preventDefault();
    const leaveBy=leave?parsePacificDateTime(leave):null;
    const estimatedArrivalAt=!home && arrival?parsePacificDateTime(arrival):null;
    const message=validate(leaveBy,estimatedArrivalAt);
    setError(message);
    if(!message && !busy)setPreview({kind:home?"home":"carpool",area,meeting:meeting.trim(),leaveBy,
      ...(estimatedArrivalAt ? {estimatedArrivalAt} : {}),seats,oneWay:!home&&oneWay,friendsOnly});
  }}>
    <h2 tabIndex={-1} ref={title}>Offer a ride</h2>
    <label className="ride-toggle"><input type="checkbox" checked={friendsOnly} onChange={e=>setFriendsOnly(e.target.checked)}/>Friends first</label>
    <p>{friendsOnly?"Only mutual friends can request a seat until you open the offer.":"Eligible riders can request a seat. You choose who rides."}</p>
    <label>{home?"Destination neighborhood":"Departure neighborhood"}
      <select name="area" required value={area} onChange={e=>setArea(e.target.value)}>
        <option value="">Choose a neighborhood</option>
        {locationAreas.map(item=><option key={item.id}>{item.label}</option>)}
      </select>
    </label>
    <label>Meeting instructions for approved riders
      <input name="meeting" value={meeting} onChange={e=>setMeeting(e.target.value)} required maxLength={100} placeholder="Public landmark or entrance"/>
    </label>
    {!home && <label className="ride-toggle"><input type="checkbox" checked={oneWay} onChange={e=>setOneWay(e.target.checked)}/>One-way trip</label>}
    <label>Leave by (Portland time)
      <input name="leaveBy" type="datetime-local" required={home||!oneWay||!!arrival} value={leave} onChange={e=>setLeave(e.target.value)}/>
    </label>
    {!home && <label>Estimated arrival · optional (Portland time)
      <input name="estimatedArrivalAt" type="datetime-local" value={arrival} onChange={e=>setArrival(e.target.value)}/>
    </label>}
    <label>Passenger seats · {seats}
      <input type="range" name="seats" min={2} max={8} value={seats} onChange={e=>setSeats(e.target.valueAsNumber)}/>
    </label>
    {error && <p role="alert">{error}</p>}
    <button type="submit" disabled={busy} className="ride-commit">Review offer</button>
  </form>}
  </>;
}
