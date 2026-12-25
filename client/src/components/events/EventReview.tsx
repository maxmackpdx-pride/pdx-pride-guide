import { useLayoutEffect, useRef } from "react";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { eventDateLabel, eventTimeLabel } from "@/lib/eventDisplay";
import { eventAge, eventPrice } from "@/lib/eventFacts";
import { EntryGuideSummary } from "./EntryGuide";
import type { EventEntryGuide } from "@shared/eventEntryGuide";
import { publicHttpUrl } from "@shared/safeHttpUrl";
import "./EventReview.css";

type Show = {
  title:string; venueName:string; roomName?:string|null; description:string;
  address?:string|null; neighborhood?:string|null; dateStart:string; dateEnd:string;
  admission:string; ageRequirement:string; ticketUrl?:string|null; posterImageUrl?:string|null;
  entryGuide?:EventEntryGuide|null; isHouseParty?:boolean; isSexPositive?:boolean; nudityOk?:boolean;
  selectedTypes?:string[]; eventTypes?:string;
};
export type ReviewItem = Show & {
  id:number;
  potentialMatches?: Array<{title:string; roomName?:string|null; venueName:string; dateStart:string; confidence:string}>;
};
const when=(date:string)=>eventDateLabel(date)+" at "+eventTimeLabel(date).replace(":00 "," ");
export function ShowSummary({event}: {event:Show}) {
  const flags = [...(event.selectedTypes||[]), event.isHouseParty && "House party",
    event.isSexPositive && "Sex positive", event.nudityOk && "Nudity OK"].filter(Boolean);
  return <>
    <article><h3>{event.title}</h3>
      <p>{[event.venueName, event.roomName].filter(Boolean).join(" · ")}</p>
      {(event.address || event.neighborhood) && <p>{event.address || event.neighborhood}</p>}
    </article>
    <article><h3>Start and end</h3><p>{when(event.dateStart)} to {when(event.dateEnd)} PT</p></article>
    <article><h3>Admission</h3><p>{eventPrice(event.admission)} · {eventAge(event.ageRequirement)}</p>
      {event.ticketUrl && publicHttpUrl(event.ticketUrl) && <a href={publicHttpUrl(event.ticketUrl)!} target="_blank"
        rel="noopener noreferrer">Check ticket link</a>}</article>
    <details><summary>Check description and details</summary>
      {event.posterImageUrl && <img src={event.posterImageUrl} alt="Event flyer"/>}
      <p>{event.description}</p>
      {flags.length>0 && <p>{flags.join(" · ")}</p>}
      {event.entryGuide?.showOnZayDark && <p>Also shown on ZayDark</p>}
      <EntryGuideSummary guide={event.entryGuide} eventTypes={event.eventTypes}/>
    </details>
  </>;
}

export function EventReceipt({event,id,onClose,onAnother}: {event:Show; id:number; onClose:()=>void; onAnother:()=>void}) {
  const {openSheet}=useInboxSheet();
  return <section className="ev-publish" data-eventz="EV4" aria-label="Event submission receipt">
    <header role="status"><div>Eventz / Your posts</div><h2>Event submitted</h2>
      <p>Your event is waiting for review. Check its status in My Posts.</p></header>
    <article><h3>{event.title}</h3><p>{when(event.dateStart)} PT</p></article>
    <article><h3>Publication</h3><p>Pending review · Request #{id}</p></article>
    <div className="ev-actions">
      <button type="button" className="ev-main" onClick={()=>openSheet({account:"personal",view:"posts"})}>My Posts</button>
      <button type="button" onClick={onClose}>Back to Eventz</button>
      <button type="button" className="ev-text" onClick={onAnother}>Create another event</button>
    </div>
  </section>;
}

export function EventReview({event,approve,back,decline,pending,error}: {
  event: ReviewItem; approve:()=>void; back:()=>void; decline:()=>void; pending:boolean; error?:string;
}) {
  const heading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});heading.current?.scrollIntoView({block:"nearest"});},[event.id]);
  return <section className="ev-publish" data-eventz="EV5" aria-label="Event review">
    <header><div>Authorized review / Eventz</div><h2 ref={heading} tabIndex={-1}>Event review</h2>
      <p>Publishing grants no management access.</p></header>
    <ShowSummary event={event}/>
    {event.potentialMatches?.filter(m=>m.confidence==="high").map((match,i)=>
      <article key={i}><h3>Possible duplicate</h3><p>{match.title} · {match.venueName} {match.roomName} · {when(match.dateStart)} PT</p></article>)}
    {error && <p role="alert">{error}</p>}
    <div className="ev-actions">
      <button type="button" disabled={pending} className="ev-main" onClick={approve}>Approve and publish</button>
      <button type="button" disabled={pending} onClick={back}>Back to queue</button>
      <button type="button" disabled={pending} className="ev-text" onClick={decline}>Decline</button>
    </div>
  </section>;
}
