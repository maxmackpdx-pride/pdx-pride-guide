import {useEffect,useRef,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {parsePacificDateTime} from "@shared/missedConnections";
import {useAuth} from "@/context/AuthContext";
import {apiRequest,parseApiError} from "@/lib/queryClient";
import type {HostEvent} from "../zaylist/HostCard";
import "./VenueDesk.css";

type Scope = "one"|"future";
type Schedule = {dateStart:string;dateEnd:string;future:boolean;multiDay:boolean};
type Impact = {scope:Scope;attendees:number;bookings:number;
  dates:{id:number;title:string;venue:string;start:number;end:number;next:number}[]};
type Preview = Impact & {token:string};
const timeZone="America/Los_Angeles";
const clock=new Intl.DateTimeFormat("en-US",{timeZone,hour:"numeric",minute:"2-digit"});
const day=new Intl.DateTimeFormat("en-US",{timeZone,month:"short",day:"numeric",weekday:"short",year:"numeric"});
const inputTime=new Intl.DateTimeFormat("en-GB",{timeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const dates=(n:number)=>n+(n===1 ? " date" : " dates");

function DateSummary({rows}:{rows:Impact["dates"]}){
  const first=rows[0];
  // Show a repeated run once, retaining a separate row whenever the show,
  // venue or Pacific times differ (including overnight shows).
  const same=rows.every(row=>row.title===first.title && row.venue===first.venue &&
    clock.format(row.start)===clock.format(first.start) && clock.format(row.end)===clock.format(first.end) &&
    clock.format(row.next)===clock.format(first.next) &&
    (day.format(row.end)===day.format(row.start))===(day.format(first.end)===day.format(first.start)));
  const groups=same ? [rows] : rows.map(row=>[row]);
  return <>{groups.map(group=>{
    const row=group[0];
    const overnight=day.format(row.end)!==day.format(row.start);
    return <div key={row.id}>
      <h4>{row.title} · {row.venue}</h4>
      {group.map(date=><p key={date.id}>{day.format(date.start)}</p>)}
      <p>{clock.format(row.start)} → {clock.format(row.next)}</p>
      <small>End stays at {clock.format(row.end)}{overnight ? " the next day" : ""} Pacific.</small>
    </div>;
  })}</>;
}

export default function EventTimeEditor({event,onBack}:{event:HostEvent;onBack:()=>void}) {
  const {user}=useAuth();
  const cache=useQueryClient();
  const path="/api/hub/workspace/events/"+event.id+"/time";
  const [chosen,setChosen]=useState<string|null>(null);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [receipt,setReceipt]=useState<Impact|null>(null);
  const ref=useRef<HTMLElement>(null);
  const current=useQuery({
    queryKey:[path,user?.id],enabled:!!user && event.canEditEvent && !receipt,retry:false,gcTime:0,
    queryFn:async()=>(await apiRequest("GET",path)).json() as Promise<Schedule>,
  });
  const start=parsePacificDateTime(current.data?.dateStart);
  const end=parsePacificDateTime(current.data?.dateEnd);
  const time=chosen ?? (start===null ? "" : inputTime.format(start));
  const review=useMutation({
    mutationFn:async(scope:Scope)=>(await apiRequest("POST",path+"/preview",{scope,time})).json() as Promise<Preview>,
    onSuccess:setPreview,
  });
  const publish=useMutation({
    mutationFn:async(token:string)=>(await apiRequest("POST",path+"/publish",{token})).json() as Promise<Impact>,
    onSuccess:result=>{
      setReceipt(result);
      // These readers share the edited event records. Invalidate the cache even
      // if the organizer left the editor while the request was completing.
      const keys=["/api/events","/api/directory","/api/hub/workspace","/api/hub/deck","/api/hub/feed",
        "/api/friend-plans","/api/missed-connections","/api/missed-connections/postable-events","site-search",
        "/api/events/mine/drawer-plans","/api/events/mine/claimed","/api/events/mine/talent","/api/events/mine/check-ins"];
      void cache.invalidateQueries({predicate:q=>keys.includes(String(q.queryKey[0]))});
    },
  });
  const busy=review.isPending || publish.isPending;
  const code=receipt ? (receipt.scope==="one" ? "H63":"H65") : preview ? (preview.scope==="one" ? "H62":"H64") : "H61";
  const error=publish.error || review.error;
  const impact=receipt ?? preview;
  const title=receipt ? "Change recorded" : preview ? "Review impact" : "Change show time";
  useEffect(()=>{
    ref.current?.focus({preventScroll:true});
    ref.current?.scrollIntoView({block:"start",behavior:"instant"});
  },[code]);

  return <section ref={ref} tabIndex={-1} data-event-time={code} className="venue-desk" aria-label={title}>
    <header><span>Organizer / Eventz</span><h3>{title}</h3></header>
    {impact ? <>
      <div className="venue-block">
        <span>{receipt ? "Published" : "Pacific time"}</span>
        <h4>{dates(impact.dates.length)} {receipt ? "updated" : "selected"}</h4>
        <DateSummary rows={impact.dates}/>
      </div>
      <div className="venue-block">
        <h4>{receipt ? "Four views updated" : "Update four views"}</h4>
        <p>Venue, Flyer Wall, search and schedule.</p>
        <h4>{receipt ? "Inbox updates" : "Tell attendees once"}</h4>
        <p>{impact.attendees===0 ? "No eligible attendees." :
          impact.attendees+(impact.attendees===1 ? " attendee" : " attendees")+
          (receipt ? " received" : " will receive")+" one Inbox update each."}</p>
      </div>
      {!!impact.bookings && <div className="venue-block">
        <h4>{impact.bookings===1?"One booking stays unchanged":impact.bookings+" bookings stay unchanged"}</h4>
        <p>Both parties must confirm any new call time in Gigz.</p>
      </div>}
    </> : !user || !event.canEditEvent ? <p role="alert">You can’t edit this show.</p>
      : current.isLoading ? <p role="status">Checking show dates…</p>
      : current.isError || start===null || end===null ? <>
        <p role="alert">{parseApiError(current.error,"Show time unavailable.")}</p>
        <button type="button" onClick={()=>void current.refetch()}>Try again</button>
      </> : current.data?.multiDay ? <p>Use the full event editor for a multi-day schedule.</p>
      : <>
        <div className="venue-block">
          <span>{day.format(start)}</span>
          <h4>{event.title}</h4>
          <p>{event.venueName}</p>
          <p>Starts at {clock.format(start)} Pacific. End stays at {clock.format(end)}{day.format(end)!==day.format(start) ? " the next day" : ""}.</p>
          <label>Proposed start
            <input aria-label="Proposed start" type="time" required value={time} disabled={busy}
              onChange={e=>{setChosen(e.target.value);review.reset();}}/>
          </label>
        </div>
        <p>Review affected dates and attendee counts before publishing.</p>
        <button type="button" className="primary" disabled={busy||!time} onClick={()=>review.mutate("one")}>This date only</button>
        {current.data?.future ?
          <button type="button" disabled={busy||!time} onClick={()=>review.mutate("future")}>This and future dates</button>
          : <p>Only this date is available. Future dates need confirmed links and editing access.</p>}
      </>}
    {error && <p role="alert">{parseApiError(error,"Couldn’t save this update. Try again.")}</p>}
    {preview && !receipt ? <>
      {!/^(403|409|422):/.test(publish.error?.message ?? "") &&
        <button type="button" className="primary" disabled={busy} onClick={()=>publish.mutate(preview.token)}>
          {publish.isPending ? "Publishing…" : "Publish "+dates(preview.dates.length)}
        </button>}
      <button type="button" disabled={busy} onClick={()=>{
        setPreview(null);review.reset();publish.reset();void current.refetch();
      }}>Change dates</button>
    </> : <button type="button" disabled={busy} onClick={onBack}>Back to my events</button>}
  </section>;
}
