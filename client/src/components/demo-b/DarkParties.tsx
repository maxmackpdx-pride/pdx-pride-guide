import { useState } from "react";
import { ChevronLeft, ChevronRight, House, Mail, MessageCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { GatheringReport, privateRead } from "@/components/afterz/AfterzInvitations";
import {
  darkPartyPath as base, partyBounds, partyMember, type DarkParty, type PartyDetail, type PartyRole,
} from "@shared/zaydarkParties";

const status: Record<PartyRole, string> = {
  host: "Hosting", cohost: "Cohost", guest: "Going", invited: "Invited", "cohost-invite": "Cohost invite",
};
const time = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const fresh = { gcTime: 0, retry: false, refetchOnMount: "always", refetchInterval: 15_000 } as const;

type Identity = {account:number; name:string};

export default function DarkParties({ account, name }: Identity) {
  const [view, setView] = useState<string | null>(null);
  const list = useQuery<DarkParty[]>({
    queryKey: [base, account], queryFn: ({signal}) => privateRead(base,signal), ...fresh,
  });
  if (view) return <section className="bn-host" aria-label="Private night">
    <button type="button" className="bn-row" onClick={() => setView(null)}>
      <ChevronLeft aria-hidden /> Back to Nights
    </button>
    {view === "new" ? <Build account={account} name={name} onCreated={setView}/> :
      <Party key={view} account={account} name={name} id={view} back={()=>setView(null)}/>}
  </section>;
  return <>
    <button type="button" className="bn-row" onClick={()=>setView("new")}>
      <House aria-hidden/><span>Host a private night<small>Invite a cohost and guests up to 10 days ahead</small></span><ChevronRight aria-hidden />
    </button>
    {list.isError ? <button className="bn-btn" type="button" onClick={()=>void list.refetch()}>Retry invitations</button> :
      list.isFetchedAfterMount && list.data?.map(room=>
        <button type="button" className="bn-row" key={room.id} onClick={()=>setView(room.id)}>
          <Mail aria-hidden/><span>{room.title}<small>{status[room.role]} · {time.format(room.startsAt)} PT</small></span>
          <ChevronRight aria-hidden/>
        </button>)}
  </>;
}

function Build({ account, name, onCreated }: Identity & { onCreated: (id:string)=>void }) {
  const client=useQueryClient();
  const [requestId]=useState(()=>crypto.randomUUID());
  const create=useMutation({
    mutationFn: (data:FormData) => apiRequest("POST",base,{...Object.fromEntries(data),requestId,viewerId:account})
      .then(r=>r.json() as Promise<{id:string}>),
    onSuccess: ({id})=>{
      void client.invalidateQueries({queryKey:[base]});
      onCreated(id);
    },
  });
  const bounds=partyBounds(Date.now());
  return <form onSubmit={e=>{ e.preventDefault(); if(!create.isPending) create.mutate(new FormData(e.currentTarget)); }}>
    <h2>Host a private night</h2>
    <label>Party name<input name="title" maxLength={80} required /></label>
    <label>Starts · Pacific time<input name="start" type="datetime-local" {...bounds} required /></label>
    <small>Up to 10 days ahead. The room and chat close at the first 6 AM Pacific after the party starts.</small>
    <label>Private address · optional<input name="address" autoComplete="off" maxLength={240} /></label>
    <small>Only people you invite who accept can see the address and enter chat. Keep the address out of the party name.</small>
    <label>Cohost · optional<input name="cohost" placeholder="@username" autoCapitalize="none" autoComplete="off" maxLength={80} /></label>
    <small>Your cohost can invite and remove guests after accepting. Invitations appear in ZayDark under Nights.</small>
    <label><input type="checkbox" required name="shareName" value={name}/>
      <span>Show my Zaylist display name <b>{name}</b> to everyone invited, including by my cohost, and on my party messages.</span>
    </label>
    {create.isError && <p role="alert">{parseApiError(create.error,"Couldn’t create this party.")}</p>}
    <button type="submit" className="bn-btn bn-primary" disabled={create.isPending}>{create.isPending?"Creating…":"Create private night"}</button>
  </form>;
}

function Party({ account, name, id, back }: Identity & { id:string; back:()=>void }) {
  const {openSheet}=useInboxSheet();
  const [closing,setClosing]=useState(false);
  const [changingAddress,setChangingAddress]=useState(false);
  const [username,setUsername]=useState("");
  const [cohost,setCohost]=useState(false);
  const [agree,setAgree]=useState(false);
  const client=useQueryClient();
  const url=base+"/"+encodeURIComponent(id);
  const details=useQuery<PartyDetail>({
    queryKey:[base,account,id],queryFn:({signal})=>privateRead(url,signal), ...fresh,
  });
  const act=useMutation({
    mutationFn: (body:{action:string;memberKey?:string;username?:string;cohost?:boolean;address?:string;shareName?:string}) =>
      apiRequest("POST",url,{...body,viewerId:account}),
    onSuccess: async (_,body)=>{
      if (body.action==="leave" || body.action==="close") back();
      if (body.action==="invite") { setUsername(""); setCohost(false); }
      await client.invalidateQueries({queryKey:[base]});
      if (body.action==="address") setChangingAddress(false);
    },
    onError: ()=>void details.refetch(),
  });
  if (details.isError) return <p role="alert">Party unavailable. <button type="button" onClick={()=>void details.refetch()}>Retry</button></p>;
  if (!details.data || !details.isFetchedAfterMount) return <p role="status">Opening night…</p>;
  const room=details.data, owner=room.role==="host", inside=partyMember(room.role);
  const canInviteCohost=owner && !room.members?.some(m=>m.role==="cohost" || m.role==="cohost-invite");
  return <>
    <h2>{room.title}</h2>
    <p>{time.format(room.startsAt)} PT · Hosted by {room.hostName}</p>
    <small>{status[room.role]} · Closes {time.format(room.closesAt)} PT</small>
    {inside ? <>
      {owner && changingAddress ? <form onSubmit={e=>{
        e.preventDefault();
        if(!act.isPending) act.mutate({action:"address",address:String(new FormData(e.currentTarget).get("address") ?? "")});
      }}>
        <label>Private address<input name="address" defaultValue={room.address} autoComplete="off" maxLength={240}/></label>
        <small>Accepted members can see this. Leave it blank to remove it.</small>
        <div className="bn-actions">
          <button type="button" className="bn-btn" disabled={act.isPending} onClick={()=>setChangingAddress(false)}>Cancel</button>
          <button type="submit" className="bn-btn" disabled={act.isPending}>Save address</button>
        </div>
      </form> : <>
        <p><b>Private address</b><br/>{room.address || "To be shared by the host"}</p>
        {owner && <button type="button" className="bn-btn" onClick={()=>setChangingAddress(true)}>{room.address?"Edit address":"Add address"}</button>}
      </>}
      <button type="button" className="bn-btn bn-primary" onClick={e=>openSheet({
        account:"personal",view:"chats",group:{kind:"ZAYDARK_PARTY",id,title:"Private night"},
      },e.currentTarget)}><MessageCircle aria-hidden/>Party chat in Inbox</button>
    </> : <>
      <p>{room.role==="cohost-invite"?"As cohost you can invite and remove guests. ":""}Accept to see the private address and join group chat.</p>
      <label><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)}/>
        <span>Show my Zaylist display name <b>{name}</b> to the hosts and on my party messages.</span>
      </label>
      <button type="button" className="bn-btn bn-primary" disabled={act.isPending || !agree}
        onClick={()=>act.mutate({action:"accept",shareName:name})}>{room.role==="cohost-invite"?"Accept cohost role":"Accept invitation"}</button>
    </>}
    {room.members && <>
      <form onSubmit={e=>{e.preventDefault(); if(!act.isPending) act.mutate({action:"invite",username,cohost:canInviteCohost && cohost});}}>
        <label>Invite by username<input placeholder="@username" autoCapitalize="none" autoComplete="off"
          maxLength={80} required value={username} onChange={e=>setUsername(e.target.value)}/></label>
        {canInviteCohost && <label><input type="checkbox" checked={cohost} onChange={e=>setCohost(e.target.checked)}/>Invite as cohost</label>}
        <button type="submit" className="bn-btn" disabled={act.isPending || !username.trim()}>Send invitation</button>
        <small>Invitations appear in ZayDark under Nights.</small>
      </form>
      {room.members.map(m=><div className="bn-status" key={m.key}>
        <span>{m.name || "Pending"}<small>{status[m.role]}</small></span>
        {(owner || m.role==="invited" || m.role==="guest") && <button type="button" className="bn-btn"
          disabled={act.isPending} onClick={()=>act.mutate({action:"remove",memberKey:m.key})}>Remove</button>}
      </div>)}
    </>}
    {act.isError && <p role="alert">{parseApiError(act.error,"Couldn’t update the guest list.")}</p>}
    {!inside ? <button type="button" className="bn-btn" disabled={act.isPending} onClick={()=>act.mutate({action:"leave"})}>Decline</button>
      : closing ? <>
        <p>{owner?"Close this party and erase its address, invites and chat for everyone?":"Leave this party and lose access to the address and chat?"}</p>
        <div className="bn-actions">
          <button type="button" className="bn-btn" disabled={act.isPending} onClick={()=>setClosing(false)}>Cancel</button>
          <button type="button" className="bn-btn" disabled={act.isPending} onClick={()=>act.mutate({action:owner?"close":"leave"})}>Confirm</button>
        </div>
      </> : <button type="button" className="bn-btn" onClick={()=>setClosing(true)}>{owner?"Close party":"Leave party"}</button>}
    <GatheringReport id={id} zaydark/>
  </>;
}
