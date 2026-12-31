import { useEffect, useState, type ReactNode } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowRight, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useOpenWorkItem, useWorkItems } from "@/components/hub/WorkActivity";
import { openPlan, usePlans } from "@/components/plans/FriendPlans";
import { useRidePickups, usePickupChange } from "@/components/plans/RidePickups";
import { useMyGatherings } from "@/components/demo-b/NightRooms";
import { parseApiError } from "@/lib/queryClient";
import { pickupReminderLead, type RidePickup } from "@shared/ridePickups";
import { decisionLanes, type InboxLane } from "./decisionLanes";
import "./InboxLanes.css";

const timeZone = "America/Los_Angeles";
const clock = new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit",timeZone});
const date = new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",timeZone});
const moment = (at:number) => date.format(at)+" · "+clock.format(at);
type Detail = {type:"pickup"; id:string; version:number} | {type:"work"; key:string};
type Props = {
  lane: InboxLane | null;
  select: (next:InboxLane) => void;
  close: () => void;
  find: boolean;
  children: ReactNode;
};

function PickupReview({seat,back}:{seat:RidePickup;back:()=>void}) {
  const change = usePickupChange(seat);
  const proposed = seat.proposedAt!;
  const sameDay = [seat.pickupAt,seat.reminderAt,proposed-pickupReminderLead].every(t=>date.format(proposed)===date.format(t));
  const fmt = sameDay ? (value:number)=>clock.format(value) : moment;
  return <div className="il-decision" data-inbox="U19">
    <button type="button" className="il-back" onClick={back}><ChevronLeft size={16}/>Back to inbox</button>
    <span className="il-kicker">@{seat.peer} / Ridez</span>
    <h3>{seat.driver ? "Waiting for a reply" : "Move pickup to "+fmt(proposed)+"?"}</h3>
    <p>{seat.title}{seat.eventStartsAt ? " starts "+moment(seat.eventStartsAt) : ""}</p>
    <div className="il-times">
      <span className="il-kicker">{sameDay ? date.format(proposed)+" / " : ""}Pacific time</span>
      {([["Pickup",seat.pickupAt,proposed],["Reminder",seat.reminderAt,proposed-pickupReminderLead]] as const).map(([name,from,to])=>
        <div key={name}><strong>{name}</strong><span>{fmt(from)}</span><ArrowRight aria-label="changes to" size={16}/><b>{fmt(to)}</b></div>)}
    </div>
    {seat.driver ? <p>The original time and reminder stay in place until @{seat.peer} accepts.</p> : <>
    <p>The original time and reminder stay in place until you accept.</p>
    {change.isError && <p role="alert">{parseApiError(change.error,"Couldn’t save the change. Try again.")}</p>}
    <button className="il-primary" type="button" disabled={change.isPending || proposed<=Date.now()}
      onClick={()=>change.mutate({action:"accept"})}>Accept {fmt(proposed)}</button>
    <button type="button" disabled={change.isPending} onClick={()=>change.mutate({action:"keep"})}>Keep {fmt(seat.pickupAt)}</button>
    </>}
  </div>;
}

export function InboxLanes({lane,select,find,children,close}:Props) {
  const {user} = useAuth();
  const [,navigate] = useLocation();
  const work = useWorkItems(), action = useOpenWorkItem(close);
  const plans = usePlans(), pickups = useRidePickups(), invites = useMyGatherings();
  const [detail,setDetail] = useState<Detail|null>(null);
  const sources = [work,plans,pickups,invites];
  const loading = sources.some(q=>q.isPending);
  const failed = sources.filter(q=>q.isError);
  const lanes = decisionLanes(user!.id,work.isError ? [] : work.data ?? [],plans.isError ? [] : plans.data ?? [],
    pickups.isError ? [] : pickups.data ?? [],invites.isError ? [] : invites.data ?? [],Date.now());
  const current = find ? "messages" : lane ?? (lanes.answer.length ? "answer" : "messages");
  // Once the initial requests resolve, background refreshes must not switch tabs.
  useEffect(()=>{
    if (!find && !loading && lane===null) select(current);
  },[current,find,lane,loading,select]);
  const back = () => {setDetail(null);action.reset();};
  const open = (item:Detail) => {select(current);setDetail(item);};
  const row = (key:string,label:string,title:string,subtitle:ReactNode,cta:string,run:()=>void,screen?:string,destination?:"gigz"|"houz"|"ridez"|"afterz") =>
    <button type="button" className="il-row" key={key} onClick={run} disabled={action.isPending} data-inbox={screen} data-destination={destination}>
      <span>
        <span className="il-kicker">{label}</span>
        <strong>{title}</strong>
        {subtitle && <span>{subtitle}</span>}
        <b>{cta}</b>
      </span><ChevronRight aria-hidden size={20}/>
    </button>;
  const errors = <>
    {failed.length > 0 && <div role="alert">Some requests couldn’t load.
      <button type="button" onClick={()=>failed.forEach(q=>void q.refetch())}>Try again</button></div>}
    {action.isError && <p role="alert">{parseApiError(action.error,"This request is no longer available.")}</p>}
  </>;

  function decision() {
    if (!detail) return null;
    if (detail.type==="pickup" && !pickups.isError) {
      const seat = pickups.data?.find(s=>s.id===detail.id);
      if (seat?.proposedAt && seat.version===detail.version) return <PickupReview seat={seat} back={back}/>;
      if (seat && !seat.proposedAt && seat.decision) return <div className="il-decision" role="status">
        <span className="il-kicker">Ridez / Saved</span>
        <h3>{seat.decision==="kept" ? "Original pickup kept" : "Pickup updated"}</h3>
        <p>Pickup at {clock.format(seat.pickupAt)}. Reminder at {clock.format(seat.reminderAt)} Pacific time.</p>
        <button type="button" onClick={back}>Back to inbox</button>
      </div>;
    }
    if (detail.type==="work" && !work.isError) {
      const item = work.data?.find(i=>i.key===detail.key && i.lane==="answer" && i.target==="applications");
      if (item) return <section className="il-decision" data-inbox="B18">
        <button type="button" className="il-back" onClick={back}><ChevronLeft size={16}/>Back to inbox</button>
        <span className="il-kicker">Administration / Pending</span>
        <h3>Approve a manager?</h3>
        <p>This is the same application you can open from Notifications or Platform Administration. Review the applicant and building before you decide.</p>
        <button className="il-primary" disabled={action.isPending} type="button"
          onClick={()=>action.mutate(item.key)}>Review application</button>
      </section>;
    }
    return <div className="il-decision">
      {!failed.length && <p role="status">{loading ? "Checking this request…" : "This request has changed or is no longer available."}</p>}
      <button type="button" onClick={back}>Back to inbox</button>
    </div>;
  }

  if (find) return <>{children}</>;
  return <Tabs.Root className="inbox-lanes" value={current} onValueChange={value=>{back();select(value as InboxLane);}}>
    <Tabs.List aria-label="Inbox views" className="il-tabs">
      <Tabs.Trigger value="answer">Needs your answer</Tabs.Trigger>
      <Tabs.Trigger value="asks">Your asks</Tabs.Trigger>
      <Tabs.Trigger value="messages">Messages</Tabs.Trigger>
    </Tabs.List>
    {(["answer","asks"] as const).map(id=><Tabs.Content value={id} key={id} data-inbox={id==="answer"?"U9":"U80"}>
      {errors}
      {detail && id===current ? decision() : <>
        {lanes[id].map(entry=>{
          if (entry.kind==="work") {
            const w=entry.item, review=w.target==="applications" && id==="answer";
            const area = w.target==="gigz" ? "Gigz" : review || w.target==="access" ? "Administration" : "Haüz";
            return row("work"+w.key,area+" / "+date.format(Date.parse(w.at)),review ? "Approve a manager?" : w.title,
              review ? "A property manager application is pending." : "",review ? "Open decision" : "View request",
              ()=>review ? open({type:"work",key:w.key}) : action.mutate(w.key),review ? "B16" : undefined,
              w.target==="gigz" ? "gigz" : area==="Haüz" ? "houz" : undefined);
          }
          if (entry.kind==="pickup") {
            const s=entry.item;
            return row("pickup"+s.id,"Ridez / @"+s.peer,s.title,
              (s.driver ? "Waiting for a reply about " : "Move pickup to ")+moment(s.proposedAt!)+(s.driver ? "." : "?"),
              s.driver ? "View proposal" : "Review pickup",
              ()=>open({type:"pickup",id:s.id,version:s.version}),undefined,"ridez");
          }
          if (entry.kind==="invite") {
            const g=entry.item;
            return row("invite"+g.id,"Afterz",g.title,
              g.role==="waitlisted" ? "On the waitlist" : g.role==="pending" ? "Waiting for the host" : "",
              id==="answer" ? "Open invitation" : "Review request",()=>{
                close();navigate("/b?drawer=afterz&tab=invites&gathering="+encodeURIComponent(g.id));
              },undefined,"afterz");
          }
          const p=entry.item, poll=p.poll, status=poll?.pick ? "The group picked a show." : "";
          const joined = p.members.filter(m=>m.status==="joined").length;
          const voted = poll?.closed && poll.choices.length && poll.choices.every(c=>c.votes!==null)
            ? poll.choices.reduce((total,c)=>total+(c.votes ?? 0),0) : null;
          const subtitle = p.invited ? "Invitation from "+p.creator.name : poll?.needsAnswer ? "Are you going?"
            : id==="answer" && poll ? "Vote by "+moment(poll.closesAt)
            : status || (voted!==null ? voted+" of "+joined+" voted" : poll?.myVote ? "Vote recorded" : moment(p.startsAt));
          // W339 uses only the shared stop already visible to this viewer.
          // Joining and voting remain sequential decisions on the same plan.
          const dinner = id==="answer" && (p.invited || (poll && !poll.closed && !poll.pick && !poll.needsAnswer))
            ? p.dinner : null;
          const details = dinner ? <>{subtitle}<br/>Dinner at {dinner.name} · {moment(dinner.startsAt)} PT</> : subtitle;
          return row("plan"+p.id,"Plan with friends",p.name,details,p.invited || !poll ? "Open plan"
            : poll.needsAnswer ? "Answer RSVP" : !poll.closed && !poll.pick ? "Open ballot" : "See results",()=>openPlan(p.id));
        })}
        {loading && <p role="status"><Clock3 size={16} aria-hidden/> Checking requests…</p>}
        {!loading && !failed.length && !lanes[id].length && <p role="status">{id==="answer"
          ? "Nothing needs your answer right now." : "You haven’t sent any requests yet."}</p>}
      </>}
    </Tabs.Content>)}
    <Tabs.Content value="messages">{children}</Tabs.Content>
  </Tabs.Root>;
}
