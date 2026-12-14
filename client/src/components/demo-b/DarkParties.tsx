import { useState } from "react";
import { ChevronLeft, ChevronRight, House, Mail, MessageCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { GatheringReport, privateRead } from "@/components/afterz/AfterzInvitations";
import { ArrivalAlerts, GatheringLocation } from "@/components/GatheringLocation";
import { useDrawerClock } from "@/components/drawers/useDrawerClock";
import {
  darkPartyPath as base, partyMember, type DarkParty, type PartyDetail, type PartyMember, type PartyRole,
} from "@shared/zaydarkParties";
import DarkPartyBuilder from "./DarkPartyBuilder";
import DarkPartyVault from "./DarkPartyVault";
import "./DarkParties.css";

const status: Record<PartyRole, string> = {
  host:"Hosting", cohost:"Cohost", guest:"Going", invited:"Invited", "cohost-invite":"Cohost invite",
  requested:"Waiting for host approval", waitlisted:"On the waitlist",
};
const time = new Intl.DateTimeFormat("en-US", {
  timeZone:"America/Los_Angeles", weekday:"short", month:"short", day:"numeric", hour:"numeric", minute:"2-digit",
});
const hour = new Intl.DateTimeFormat("en-US", {
  timeZone:"America/Los_Angeles", hour:"numeric", minute:"2-digit",
});
const fresh = { gcTime:0, staleTime:0, retry:false, refetchOnMount:"always", refetchInterval:15_000 } as const;
const filling = (room:DarkParty) => room.going >= .75*room.maxGuests && room.going<room.maxGuests;
type Identity = {account:number; name:string};
type Action = {
  action:string; memberKey?:string; username?:string; cohost?:boolean; address?:string;
  doorNotes?:string; shareName?:string; agreeRules?:boolean;
};

export default function DarkParties({ account, name }: Identity) {
  const [path,navigate]=useLocation();
  const params=new URLSearchParams(useSearch());
  const view=params.get("night");
  const setView=(id:string|null)=>{
    const next=new URLSearchParams(params);
    next.delete("share");
    if (id) next.set("night",id);
    else { next.delete("night"); next.set("tab","nights"); }
    navigate(path+(next.size?"?"+next:""),{replace:!!view,state:window.history.state});
  };
  const list = useQuery<DarkParty[]>({
    queryKey:[base,account],queryFn:({signal})=>privateRead(base,signal),enabled:!view,...fresh,
  });
  if (view) return <section className="bn-host dn-night" aria-label="Private night">
    <button type="button" className="bn-row" onClick={()=>setView(null)}>
      <ChevronLeft aria-hidden/> Back to Nights
    </button>
    {view==="new" ? <DarkPartyBuilder account={account} name={name} onCreated={setView}/> :
      <Party key={view} account={account} name={name} id={view} back={()=>setView(null)}/>}
  </section>;
  return <>
    <button type="button" className="bn-row" onClick={()=>setView("new")}>
      <House aria-hidden/><span>Host a private night<small>Invite a cohost and guests up to 10 days ahead</small></span><ChevronRight aria-hidden />
    </button>
    {list.isError ? <button className="bn-btn" type="button" onClick={()=>void list.refetch()}>Retry invitations</button> :
      list.isFetchedAfterMount && list.data?.map(room=>
        <button type="button" className="bn-row" data-filling={filling(room)} key={room.id} onClick={()=>setView(room.id)}>
          <Mail aria-hidden/><span>{room.title}
            <small>{status[room.role]} · {time.format(room.startsAt)} PT</small>
            <small>{room.neighborhood && room.neighborhood+" · "}{room.going} going{room.going>=room.maxGuests?" · Full":filling(room)?" · Filling up":""}</small>
          </span><ChevronRight aria-hidden/>
        </button>)}
  </>;
}

function Party({ account, name, id, back }: Identity & { id:string; back:()=>void }) {
  const {openSheet}=useInboxSheet();
  const [closing,setClosing]=useState(false);
  const [changingAddress,setChangingAddress]=useState(false);
  const [agree,setAgree]=useState(false);
  const [rules,setRules]=useState(false);
  const now=useDrawerClock();
  const client=useQueryClient();
  const url=base+"/"+encodeURIComponent(id);
  const details=useQuery<PartyDetail>({
    queryKey:[base,account,id],queryFn:({signal})=>privateRead(url,signal),...fresh,
  });
  const act=useMutation({
    mutationFn:(body:Action)=>apiRequest("POST",url,{...body,viewerId:account}),
    onSuccess:async (_,body)=>{
      if (body.action==="leave" || body.action==="close") back();
      await client.invalidateQueries({queryKey:[base]});
      if (body.action==="address") setChangingAddress(false);
    },
    onError:()=>void details.refetch(),
  });
  if (details.isError) return <p role="alert">Party unavailable. <button type="button" onClick={()=>void details.refetch()}>Retry</button></p>;
  if (!details.data || !details.isFetchedAfterMount) return <p role="status">Opening night…</p>;
  const room=details.data, owner=room.role==="host", inside=partyMember(room.role);
  const entryClosed=now>=(room.entryCutoff ?? room.endsAt);
  const cohostInvite=room.role==="cohost-invite", guest=room.role==="guest";
  const early=now<room.startsAt-30*60_000;
  const busy=act.isPending;
  return <>
    <div className="dn-cover" data-filling={filling(room)}>
      <small>{status[room.role]} · {room.going} going{filling(room)?" · Filling up":""}</small>
      <h2>{room.title}</h2>
      <p>{room.neighborhood || "Neighborhood pending"} · <span className="dn-place">{room.placeType}</span></p>
      <p>{time.format(room.startsAt)} to {hour.format(room.endsAt)} PT</p>
      {room.types.length>0 && <p>{room.types.join(" · ")}</p>}
      <small>Hosted by {room.hostName}</small>
    </div>
    {guest && !early && !entryClosed && !room.arrivedAt &&
      <div className="dn-response">
        {room.confirmedAt ? <strong>You're confirmed</strong> : <>
          <b>Still coming?</b>
          <button className="bn-btn bn-primary" disabled={busy} onClick={()=>act.mutate({action:"confirm"})}>Yes, I'm coming</button>
        </>}
        <button type="button" className="bn-btn" disabled={busy} onClick={()=>act.mutate({action:"arrive"})}>I'm here</button>
      </div>}
    {guest && !!room.arrivedAt && <p role="status">Checked in at {hour.format(room.arrivedAt)} PT</p>}
    {!entryClosed && (room.role==="requested" || room.role==="waitlisted") && <ArrivalAlerts/>}
    {inside && !entryClosed && !room.arrivedAt && <GatheringLocation kind="zd" roomId={id} viewer={guest?"guest":"host"}/>}
    <p>Arrive between {hour.format(room.arriveFrom)} and {hour.format(room.arriveBy)} PT.
      {room.entryCutoff && <><br/><strong>No more entry after {hour.format(room.entryCutoff)} PT.</strong></>}</p>
    {entryClosed && <p>Entry has ended.</p>}
    <div><b>House rules</b><p className="dn-rules">{room.rules}</p></div>
    {inside ? <>
      {owner && changingAddress ? <form onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        if(!busy) act.mutate({action:"address",address:String(data.get("address")??""),doorNotes:String(data.get("doorNotes")??"")});
      }}>
        <label>Private address<input name="address" defaultValue={room.address} autoComplete="off" maxLength={240}/></label>
        <label>Door instructions<textarea name="doorNotes" defaultValue={room.doorNotes} autoComplete="off" maxLength={500}/></label>
        <small>Only approved guests and your cohost can see these, starting 24 hours before the party.</small>
        <div className="bn-actions">
          <button type="button" className="bn-btn" disabled={busy} onClick={()=>setChangingAddress(false)}>Cancel</button>
          <button type="submit" className="bn-btn" disabled={busy}>Save address</button>
        </div>
      </form> : <>
        {room.address!==undefined ? <>
          <p><b>Private address</b><br/>{room.address || "To be shared by the host"}</p>
          {room.doorNotes && <p className="dn-rules"><b>At the door</b><br/>{room.doorNotes}</p>}
        </> : now<room.unlocksAt && <p>Address and door instructions unlock {time.format(room.unlocksAt)} PT.</p>}
        {owner && <button type="button" className="bn-btn" onClick={()=>setChangingAddress(true)}>{room.address?"Edit address":"Add address"}</button>}
      </>}
      <button type="button" className="bn-btn bn-primary" onClick={e=>openSheet({
        account:"personal",view:"chats",group:{kind:"ZAYDARK_PARTY",id,title:"Private night"},
      },e.currentTarget)}><MessageCircle aria-hidden/>Party chat in Inbox</button>
      <small>Chat closes {time.format(room.closesAt)} PT. Reported messages are kept for review.</small>
      {now<room.endsAt && <DarkPartyVault roomUrl={url} account={account}/>}
    </> : room.role==="requested" ? <p>Your request is with the host. Check back here for approval.</p> :
      room.role==="waitlisted" ? <p>The host approved your request. You’ll move onto the guest list when a spot opens.</p> :
      !entryClosed && <>
        <p>{cohostInvite?"As cohost you can invite, greet and remove guests.":"Request a spot. The host approves each guest."}
          {" "}The address unlocks for approved guests and the cohost 24 hours before the party.</p>
        <label><input type="checkbox" checked={rules} onChange={e=>setRules(e.target.checked)}/>I agree to the house rules.</label>
        <label><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)}/>
          <span>Show my Zaylist display name <b>{name}</b> to the hosts and on my party messages.</span>
        </label>
        <button type="button" className="bn-btn bn-primary" disabled={busy || !agree || !rules}
          onClick={()=>act.mutate({action:cohostInvite?"accept":"request",shareName:name,agreeRules:rules})}>
          {cohostInvite?"Accept cohost role":room.going>=room.maxGuests?"Request waitlist spot":"Request to join"}
        </button>
      </>}
    {room.members && <GuestList room={room} busy={busy} submit={(body,onDone)=>act.mutate(body,{onSuccess:onDone})} canGreet={!early && !entryClosed} entryClosed={entryClosed}/>}
    {act.isError && <p role="alert">{parseApiError(act.error,"Couldn’t update this party.")}</p>}
    {!inside ? <button type="button" className="bn-btn" disabled={busy} onClick={()=>act.mutate({action:"leave"})}>
      {room.role==="requested"?"Withdraw request":room.role==="waitlisted"?"Leave waitlist":"Decline"}</button>
      : closing ? <>
        <p role="alert">{owner?`Close ${room.title || "this party"} for everyone? Its address, invitations, photos and chat are erased and can't come back. Reported messages stay with the owner for review.`:"Leave and lose access to the address, photos and chat?"}</p>
        <div className="bn-actions">
          <button type="button" className="bn-btn" disabled={busy} onClick={()=>setClosing(false)}>{owner?"Keep it open":"Stay"}</button>
          <button type="button" className="bn-btn" disabled={busy} onClick={()=>act.mutate({action:owner?"close":"leave"})}>{owner?"Close and erase":"Leave party"}</button>
        </div>
      </> : <button type="button" className="bn-btn" onClick={()=>setClosing(true)}>{owner?"Close party":"Leave party"}</button>}
    <GatheringReport id={id} zaydark/>
  </>;
}

function GuestList({room,busy,submit,canGreet,entryClosed}:{
  room:PartyDetail; busy:boolean; submit:(action:Action,onDone?:()=>void)=>void; canGreet:boolean; entryClosed:boolean;
}) {
  const [username,setUsername]=useState("");
  const [cohost,setCohost]=useState(false);
  const [removing,setRemoving]=useState<string>();
  const owner=room.role==="host";
  const members=room.members ?? [], pending=room.invitations ?? [];
  const canInviteCohost=owner && ![...members,...pending].some(m=>m.role==="cohost" || m.role==="cohost-invite");
  const confirmed=members.filter(m=>m.role==="guest" && m.confirmedAt).length;
  const forecast=confirmed+Math.round((room.going-confirmed)/2);
  function list(label:string,rows:PartyMember[] = []) {
    if (!rows.length) return null;
    return <section className="dn-list">
      <h3>{label} · {rows.length}</h3>
      {rows.map((m,i)=><div className="dn-person" key={m.key}>
        <span>{m.name || "Invite "+(i+1)}
          <small>{m.arrivedAt?"Here":m.confirmedAt?"Confirmed":status[m.role]}</small>
        </span>
        {m.role==="requested" && owner && !entryClosed &&
          <button type="button" className="bn-btn bn-primary" disabled={busy} onClick={()=>submit({action:"approve",memberKey:m.key})}>
            {room.going>=room.maxGuests?"Waitlist":"Approve"}
          </button>}
        {m.role==="guest" && canGreet && !m.arrivedAt && <button type="button" className="bn-btn" disabled={busy}
          onClick={()=>submit({action:"arrive",memberKey:m.key})}>Check in</button>}
        {(owner || (m.role!=="cohost" && m.role!=="cohost-invite")) && (removing===m.key ? <>
          <button type="button" className="bn-btn" onClick={()=>setRemoving(undefined)}>Cancel</button>
          <button type="button" className="bn-btn" disabled={busy}
            onClick={()=>submit({action:"remove",memberKey:m.key})}>Confirm removal</button>
        </> : <button type="button" className="bn-btn" disabled={busy} onClick={()=>setRemoving(m.key)}>Remove</button>)}
      </div>)}
    </section>;
  }
  return <>
    <div className="dn-headcount">
      <h3>{room.going} of {room.maxGuests} spots</h3>
      <p>{confirmed} confirmed · About {forecast} likely if half the others come.</p>
      {!entryClosed && <small>Invite a few extra. Once full, approved guests move up from the waitlist as spots open.</small>}
    </div>
    {!entryClosed && <form onSubmit={e=>{
      e.preventDefault();
      if (!busy) submit({action:"invite",username,cohost:canInviteCohost && cohost},()=>{setUsername("");setCohost(false);});
    }}>
      <label>Invite by username<input placeholder="@username" autoCapitalize="none" autoComplete="off"
        maxLength={80} required value={username} onChange={e=>setUsername(e.target.value)}/></label>
      {canInviteCohost && <label><input type="checkbox" checked={cohost} onChange={e=>setCohost(e.target.checked)}/>Invite as cohost</label>}
      <button type="submit" className="bn-btn" disabled={busy || !username.trim()}>Send invitation</button>
      <small>Only selected members can see the invitation in ZayDark under Nights.</small>
    </form>}
    {list("Requests",room.requests)}
    {list("Guest list",members.filter(m=>m.role==="guest"))}
    {list("Cohost",members.filter(m=>m.role==="cohost"))}
    {list("Waitlist",room.waitlist)}
    {list("Pending invites",pending)}
  </>;
}
