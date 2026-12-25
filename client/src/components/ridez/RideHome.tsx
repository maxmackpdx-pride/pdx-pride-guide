import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {Check,ChevronDown,ChevronLeft,ChevronRight,MapPin} from "lucide-react";
import {Link} from "wouter";
import {useAuth} from "@/context/AuthContext";
import {useInboxSheet} from "@/context/InboxSheetContext";
import {parseApiError} from "@/lib/queryClient";
import {usePickupChange,useRidePickups} from "../plans/RidePickups";
import {homeAction,homeCountdown,homeLabels,homePickups,type HomePoint,type RideHomeProps} from "./homePickup";
import "./RideHome.css";

function PickupFlag(){
  return <svg aria-hidden="true" className="rh-flag" viewBox="0 0 44 48" fill="none">
    <ellipse cx="16" cy="44" rx="14" ry="3" fill="var(--neon-cyan)" opacity=".2"/>
    <ellipse cx="16" cy="44" rx="8" ry="1.5" stroke="var(--neon-cyan)"/>
    <path d="M16 44V3" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M16 5C24 2 28 12 40 6V23C29 29 24 19 16 22Z" fill="var(--z-oled)" stroke="currentColor" strokeWidth="1.5"/>
    <circle cx="28" cy="15" r="3" fill="currentColor"/>
  </svg>;
}

function Departure({seat,now,open,toggle}:{seat:HomePoint;now:number;open:boolean;toggle:()=>void}){
  const id=useId();
  const timer=open ? homeCountdown(seat,now) : null;
  return <div className="rh-departure">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={toggle}>
      {open?"Hide time remaining":"See time remaining"} <ChevronDown aria-hidden="true" size={16}/>
    </button>
    <div id={id} hidden={!open}>
      {timer && <div className="rh-counter">
        <span>Leaves at {homeLabels(seat).clock} PT</span>
        <strong role="timer" aria-label={timer.label+" until departure"}>{timer.value}</strong>
      </div>}
    </div>
  </div>;
}

type Review={id:string;version:number};
function Point({seat,version,onBack,again,departure}:{
  seat:HomePoint;version:number;onBack:()=>void;again:()=>void;departure:ReactNode;
}){
  const {openSheet}=useInboxSheet();
  const change=usePickupChange(seat);
  const labels=homeLabels(seat);
  const action=homeAction(seat,version,Date.now());
  const done=action==="confirmed";
  const root=useRef<HTMLElement>(null);
  useEffect(()=>{
    root.current?.focus({preventScroll:true});
    root.current?.scrollIntoView({block:"nearest",behavior:"instant"});
  },[done]);
  return <article className="rh-card" ref={root} tabIndex={-1} aria-label="Review pickup" data-ridez={done?"U36":"U35"}>
    <header className="rh-row">
      <button type="button" className="rh-back" aria-label="Back to ride home" onClick={onBack} disabled={change.isPending}>
        <ChevronLeft size={20} aria-hidden="true"/>
      </button>
      <div><span className="rh-kicker">{seat.peer} / Ride home</span><h3>{seat.meeting}</h3></div>
    </header>
    <div className="rh-row rh-ticket">
      <PickupFlag/>
      <div><h4>{labels.route}</h4><p>{labels.event}</p><p>{labels.departure}</p></div>
    </div>
    {departure}
    <div className="rh-row rh-status" role="status">
      {done?<Check aria-hidden="true"/>:<MapPin aria-hidden="true"/>}
      <p>{done ? "Meeting point confirmed." : action==="inbox" ?
        "A new time is waiting for your answer. Your current departure stays in place." :
        "Seat confirmed. Check the pickup point."}</p>
    </div>
    {action==="confirm" && <p className="rh-privacy">Confirming this spot won’t share your live location.</p>}
    {change.isError && !done && <p role="alert">{parseApiError(change.error,"Couldn’t confirm the meeting point. Try again.")}</p>}
    {done ? <Link href="/b?drawer=hub" state={{fromDrawer:true}} className="rh-primary">Back to Hub</Link> :
      action==="inbox" ? <button type="button" className="rh-primary" onClick={e=>openSheet({
        view:"inbox",account:"personal",
      },e.currentTarget)}>Review time in Inbox</button> :
      action==="changed" ? <button type="button" className="rh-primary" onClick={again}>Review updated pickup</button> :
      <button type="button" className="rh-primary" disabled={change.isPending||action!=="confirm"} onClick={()=>{
        if(!change.isPending && homeAction(seat,version,Date.now())==="confirm") change.mutate({action:"confirm-point"});
      }}>{change.isPending?"Confirming…":"Confirm meeting point"}</button>}
  </article>;
}

function ApprovedRides({scope}:{scope:RideHomeProps}){
  const rides=useRidePickups();
  const [review,setReview]=useState<Review|null>(null);
  const [clock,tick]=useState(Date.now);
  const [expanded,setExpanded]=useState<string|null>(null);
  const now=Math.max(clock,Date.now());
  const seats=homePickups(rides.data??[],scope,now);
  const active=seats.find(seat=>seat.id===expanded);
  const next=Math.min(seats[0]?.pickupAt??Infinity,
    active ? homeCountdown(active,now)?.nextAt??Infinity : Infinity);
  useEffect(()=>{
    if(!Number.isFinite(next))return;
    const refresh=()=>tick(Date.now());
    const timer=window.setTimeout(refresh,Math.min(2147483647,Math.max(1,next-Date.now())));
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[next,clock]);
  const departure=(seat:HomePoint)=><Departure seat={seat} now={now} open={expanded===seat.id}
    toggle={()=>setExpanded(current=>current===seat.id?null:seat.id)}/>;

  // During re-entry, wait for a fresh account-scoped response before showing
  // a pickup. Errors and lost access must never leave cached instructions visible.
  if(rides.isError) return <div className="rh-card" role="alert">
    <p>Trip unavailable. Your place is saved.</p>
    <button type="button" className="rh-primary" onClick={()=>void rides.refetch()}>Try again</button>
  </div>;
  if(!rides.isFetchedAfterMount || rides.isPending) return <p role="status">Loading rides…</p>;
  if(review){
    const selected=seats.find(seat=>seat.id===review.id);
    if(!selected)return <div className="rh-card" role="alert">
      <p>This pickup is no longer available.</p>
      <button type="button" className="rh-primary" onClick={()=>setReview(null)}>Back to rides</button>
    </div>;
    return <Point key={selected.id+":"+review.version} seat={selected} version={review.version} departure={departure(selected)}
      onBack={()=>setReview(null)} again={()=>setReview({id:selected.id,version:selected.version})}/>;
  }
  return <>{seats.map(seat=>{
    const labels=homeLabels(seat);
    return <article className="rh-card" key={seat.id} data-ridez="U34" aria-label="Ride home">
      <header><h3>{labels.route}</h3><span className="rh-kicker">{seat.meeting}</span></header>
      <div className="rh-row rh-ticket">
        <PickupFlag/>
        <div><h4>{seat.peer} / {labels.clock}</h4><p>{labels.event}</p>
          <p>{seat.pointConfirmed ? "Meeting point confirmed." : "Seat confirmed"}</p>
        </div>
        <ChevronRight size={18} aria-hidden="true"/>
      </div>
      {departure(seat)}
      <button className="rh-primary" type="button" onClick={()=>{
        if(expanded!==seat.id)setExpanded(null);
        setReview({id:seat.id,version:seat.version});
      }}>Review pickup</button>
    </article>;
  })}</>;
}

export default function RideHome(scope:RideHomeProps={}){
  const {user}=useAuth();
  if(!user)return null;
  return <ApprovedRides key={[user.id,scope.eventId,scope.occurrence,scope.seatId].join("/")} scope={scope}/>;
}
