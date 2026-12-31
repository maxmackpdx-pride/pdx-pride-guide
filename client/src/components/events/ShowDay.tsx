import { weekdayStyle } from "@/lib/dsColors";
import {useContext, useLayoutEffect, useRef, useState, type CSSProperties} from "react";
import { CalendarDays, ChevronRight, Search } from "lucide-react";
import { Link } from "wouter";
import type {CalendarItem as Item} from "./EventzCalendar";
import { EventzMapFilter } from "../demo-b/sharedMapWorld";
import { builderHref } from "../demo-b/builders";
import { roomPath } from "@shared/discoveryRooms";
import { openShowVote } from "../plans/FriendPlans";
import { EventFrontHeart } from "./EventParticipation";
import { Art } from "./DemoBEventCards";
import { dateAfter, eveningLabel, groupShows, upcoming, canCompare, type WindowId } from "./eventDayModel";
import "./ShowDay.css";

const named=(day:string)=>new Date(day+"T12:00Z");
const stamp=(day:string)=>named(day).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});
const dayTone=(day:string)=>{
  const tone=weekdayStyle(named(day).toLocaleDateString("en-US",{weekday:"short",timeZone:"UTC"}));
  return {...tone,"--show-color":tone["--weekday"]} as CSSProperties;
};
export function VoteForBoth({first,second,signedIn,signIn}:{
  first:Item;second:Item;signedIn:boolean;signIn:()=>void;
}){
  return <button type="button" className="ez-pair" onClick={()=>signedIn?
    openShowVote(first.day,Math.min(first.start,second.start),[first.event.id,second.event.id]):signIn()}>Add both to vote</button>;
}
type Props={
  items:Item[];today:string;now?:number;onOpen:(event:Item["event"],el:HTMLButtonElement)=>void;
  loading:boolean;error:boolean;retry:()=>void;signedIn:boolean;onSignIn:()=>void;all:()=>void;
};
export default function ShowDay({today,now,items,onOpen,loading,error,retry,signedIn,onSignIn,all}:Props){
  const [section,setSection]=useState<WindowId>("today");
  const [limit,setLimit]=useState(9);
  const [dates,setDates]=useState(false);
  const [custom,setCustom]=useState("");
  const clock=now??Date.now();
  const dayStamp = (day:string) => <span style={dayTone(day)}>{stamp(day)}</span>;
  const range = <>{dayStamp(today)} to {dayStamp(dateAfter(today,6))}</>;
  const choices=[
    {id:"today",label:eveningLabel(today,clock),date:dayStamp(today)},
    {id:"tomorrow",label:"Tomorrow",date:dayStamp(dateAfter(today,1))},
    {id:"week",label:"This week",date:range},
  ] as const;
  const list=upcoming(items,custom||today,custom?"today":section).filter(r=>!custom||r.day===custom);
  const rows=groupShows(list);
  const target=useRef<HTMLDivElement>(null);
  function switchTab(next:WindowId,customDate=""){
    setSection(next);setLimit(9);setDates(false);setCustom(customDate);
    const body=target.current?.closest(".mobile-home__body");
    if(body) body.scrollTop=0;
  }
  const setMap=useContext(EventzMapFilter);
  const ids=list.map(row=>row.event.id).join(",");
  useLayoutEffect(()=>{
    if(!loading && !error) setMap?.(new Set(ids?ids.split(","):[]));
    return ()=>setMap?.(null);
  },[ids,loading,error,setMap]);
  const choose= <button aria-label="Choose a date" className="ez-date-pick" type="button" onClick={()=>setDates(true)}><CalendarDays aria-hidden size={18}/></button>;
  function show(r:Item,compact=false){
    return <div className="ez-show-card" key={r.key} style={dayTone(r.day)}>
      <button className="ez-show-open" type="button" onClick={e=>onOpen(r.event,e.currentTarget)}
        aria-label={"Open "+r.event.title+" at "+r.time+", "+r.event.venueName}>
        <Art row={r}/>
        <span className="ez-show-copy"><strong>{r.event.title}</strong>
        <span>{[compact?r.event.venueName:null,r.event.roomName,r.time.replace(":00 ", " ").replace(" ","\u00a0")].filter(Boolean).join(" · ")}</span></span>
        {compact && <time dateTime={r.day}>{stamp(r.day)}</time>}
      </button>
      {!compact && <EventFrontHeart className="ez-day-heart" listing={r.event}/>}
    </div>;
  }
  return <section className="ez-home ezb ez-shows" aria-label="Eventz directory" data-eventz={dates?"U49":section==="week"?"U47":section==="tomorrow"?"U46":"U5"}>
    <div ref={target}/>
    {dates ? <div className="ez-choose">
      <p className="ez-tech">Eventz / Portland</p><h2>Choose a date</h2>
      {choices.map(c=><button key={c.id} type="button" onClick={()=>switchTab(c.id)}>
        <span>{c.label}<small>{c.date}</small></span><ChevronRight size={20}/></button>)}
      <label>Another date<input type="date" min={today} value={custom} onChange={e=>{if(e.target.value && e.target.validity.valid)switchTab("today",e.target.value);}}/></label>
      <button type="button" className="ez-pair" onClick={()=>setDates(false)}>Back to Eventz</button>
    </div> : <>
    <div className="ez-days-top" role="group" aria-label="Show dates">
      {choices.map(c=><button key={c.id} type="button" aria-pressed={!custom && section===c.id}
        onClick={()=>switchTab(c.id)}>{c.label}</button>)}
    </div>
    {loading?<p role="status">Loading shows…</p>:error?<div role="alert"><p>Shows couldn’t load.</p>
      <button className="ez-pair" type="button" onClick={retry}>Try again</button></div>:
    section==="week"? <section className="ez-brief">
      <header><h2>Portland</h2>{choose}<span>{range}</span></header>
      {list.slice(0,limit).map(r=>show(r,true))}
      <Link className="ez-pair" href="/flyer-wall" state={{flyerFromZaylist:true}}>Open Flyer Wall</Link>
    </section>:rows.slice(0,limit).map(([a,b],i)=>
      <section key={a.key} className="ez-brief" style={dayTone(a.day)}>
        <header><h2>{a.event.venueName}</h2>{i===0 && choose}<span>{stamp(a.day)}</span></header>
        <div className="ez-day-cards">{show(a)}{b && show(b)}</div>
        {b && canCompare(a,b,clock) && <VoteForBoth first={a} second={b} signedIn={signedIn} signIn={onSignIn}/>}
      </section>)}
    {!loading && !error && !list.length && <div role="status">
      <h2>{custom?stamp(custom):choices.find(c=>c.id===section)?.label}</h2><p>No shows listed for these dates.</p>
      <button type="button" className="ez-pair" onClick={()=>setDates(true)}>Choose a date</button></div>}
    {!loading && !error && (section==="week"?list:rows).length>limit &&
      <button className="ez-more" type="button" onClick={()=>setLimit(limit+9)}>More shows</button>}
    </>}
    <nav className="ez-day-links" aria-label="Eventz shortcuts">
      <button type="button" onClick={all}><Search size={16}/>All events</button>
      <Link href={builderHref("eventz")} state={{builderFromBrowse:true}}>Post event</Link>
      <Link href={roomPath("eventz")+"&view=schedule"}>My schedule</Link>
      {section!=="week" && <Link href="/flyer-wall" state={{flyerFromZaylist:true}}>Flyer Wall</Link>}
      <Link href={roomPath("mizzed")}>Mizzed</Link>
    </nav>
  </section>;
}
