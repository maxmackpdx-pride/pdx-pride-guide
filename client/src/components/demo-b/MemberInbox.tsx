import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ChevronRight, RefreshCw, Ellipsis, SquarePen } from "lucide-react";
import * as Tabs from "@radix-ui/react-tabs";
import { Link } from "wouter";
import { isGuideSystemUsername } from "@shared/peopleHub";
import type { GroupChatRow } from "@/components/inbox/panel/PersonalView";
import type { Folder, Thread } from "@/components/inbox/types";
import { visibleThreads } from "@/components/inbox/visibleThreads";
import { ReportReceipts } from "@/components/inbox/ReportReceipts";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import MemberProfile from "./MemberProfile";
import "./MemberInbox.css";

type Channel = "alerts" | "inbox" | "posts" | "stats";
const titles = { inbox: "Chats", alerts: "Notifications", posts: "Posts", stats: "Stats" };

export function MemberInboxHeader({close,refresh,refreshing,channel,worldPanel,compose}:{
  close:()=>void;refresh?:()=>void;refreshing?:boolean;channel:Channel;worldPanel?:boolean;compose?:()=>void;
}) {
  const [more,setMore] = useState(false);
  const secondary=channel==="posts" || channel==="stats";
  const closeButton=<button type="button" onClick={close} aria-label="Close inbox">Close</button>;
  const refreshButton=refresh && <button type="button" onClick={refresh} disabled={refreshing} aria-label="Refresh inbox"><RefreshCw size={17}/></button>;
  const moreButton=refresh && !secondary && <button type="button" onClick={()=>setMore(!more)} aria-label="More inbox views" aria-expanded={more}><Ellipsis size={20}/></button>;
  return <header className="wi-head">
    <div className="dock-inbox-head">
      {worldPanel ? <>
        {closeButton}
        <h2>Inbox</h2>
        <div className="wi-head__actions">
          {compose && !more && <button type="button" onClick={compose} aria-label="New message" title="New message"><SquarePen size={17}/></button>}
          {more && refreshButton}
          {moreButton}
        </div>
      </> : <>
        <h2>{titles[channel]}</h2>
        {refreshButton}
        {moreButton}
        {closeButton}
      </>}
    </div>
    <Tabs.List className="wi-tabs" aria-label="Inbox panels" onClick={()=>setMore(false)}>
      {worldPanel ? <>
        <Tabs.Trigger value="inbox">Messages</Tabs.Trigger>
        <Tabs.Trigger value="alerts">Notifications</Tabs.Trigger>
      </> : <>
        <Tabs.Trigger value="alerts">Notifications</Tabs.Trigger>
        <Tabs.Trigger value="inbox">Chats</Tabs.Trigger>
      </>}
      {more || secondary ? <>
        <Tabs.Trigger value="posts">Posts</Tabs.Trigger>
        <Tabs.Trigger value="stats">Stats</Tabs.Trigger>
      </> : null}
    </Tabs.List>
  </header>;
}

export function NewMessage({cancel,sent}:{cancel:()=>void;sent:()=>void}) {
  const [handle,setHandle]=useState("");
  const [body,setBody]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const peer=handle.trim().replace(/^@/,"");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(submitting.current || !peer || !body.trim())return;
    const form=event.currentTarget;
    submitting.current=true;
    setBusy(true);
    setError("");
    try {
      await apiRequest("POST","/api/users/"+encodeURIComponent(peer)+"/message",{body:body.trim()});
      if(form.isConnected)sent();
    }catch(err){
      submitting.current=false;
      setBusy(false);
      setError(parseApiError(err,"Couldn't send your message. Try again."));
    }
  }
  return <form className="wi-compose" onSubmit={submit}>
    <button type="button" onClick={cancel} disabled={busy}>Back to conversations</button>
    <h3>New message</h3>
    <label>Member handle<input required placeholder="@handle" autoCapitalize="none" autoComplete="off"
      autoCorrect="off" spellCheck={false} value={handle} disabled={busy} onChange={e=>setHandle(e.target.value)}/></label>
    <label>Message<textarea required rows={4} maxLength={2000} value={body} disabled={busy} onChange={e=>setBody(e.target.value)}/></label>
    {error && <p role="alert">{error}</p>}
    <button type="submit" disabled={busy || !peer || !body.trim()}>{busy ? "Sending…" : "Send message"}</button>
  </form>;
}

const origins = {spotted:"Mizzed",gigs:"Gigz",gifting:"Glitz",sellz:"Glitz",housing:"Our Haüz",hosts:"Eventz",checkins:"Outzide",messages:"Hub"};
function worldOf(t:Thread) {
  const kind = t.contextType?.toUpperCase() || "";
  if (kind.startsWith("PLACE") || kind.startsWith("VENUE")) return "Placez";
  if (kind.startsWith("RESOURCE") || kind.startsWith("NEEDZ")) return "Needz";
  if (kind.startsWith("AFTERZ")) return "Afterz";
  if (kind.startsWith("RIDE") || kind.includes("CARPOOL")) return "Ridez";
  if (kind.startsWith("ZAYDARK")) return "ZayDark";
  if (kind.startsWith("COMMUNITY")) return "Scenez";
  if (kind.startsWith("OUTZ")) return "Outzide";
  if (kind==="EVENT_SHARE" || kind==="ZAYLIST_SPOT") return "Eventz";
  return origins[t.cat] || "Hub";
}
function worldTitle(t:Thread) {
  if (t.anonymous) return t.name === "Anonymous" ? "Anonymous conversation" : t.name;
  if (worldOf(t) !== "Hub") return t.contextLabel || (t.subject !== "(no subject)" && t.subject) || t.name;
  return t.name;
}
function preview(t:Thread) {
  return t.messages.at(-1)?.body || t.subject || "";
}

// Counts and results use the same folder and permissions projection. Only search
// the text the member can already see, never the concealed counterparty record.
export function memberRows(threads:Thread[],folder:Folder,category:string,query:string) {
  const term = query.trim().toLowerCase();
  return visibleThreads(threads,folder,category,"").filter(t=>!term ||
    [worldOf(t),worldTitle(t),t.name,t.subject,preview(t),t.anonymous ? "" : t.handle].some(value=>value.toLowerCase().includes(term)));
}

// The inbox and sent endpoints can return different previews for the same
// conversation. Show the latest one once and keep any outstanding unread flag.
export function conversations(threads:Thread[]) {
  const byId=new Map<string,Thread>();
  const recent=threads.filter(t=>!t.archived).sort((a,b)=>(b.latestMessageId??0)-(a.latestMessageId??0));
  for(const t of recent){
    const prev=byId.get(t.id);
    if(!prev)byId.set(t.id,t);
    else if(t.unread && !prev.unread)byId.set(t.id,{...prev,unread:true});
  }
  return [...byId.values()];
}

const worldInk: Record<string,string> = {
  Afterz: "--yellow", Eventz: "--room-eventz", Gigz: "--room-gigz-ink", Glitz: "--yellow",
  Hub: "--text-hi", Mizzed: "--room-mizzed", Needz: "--green-acid", Outzide: "--neon-orange",
  "Our Haüz": "--room-hauz", Placez: "--room-placez", Ridez: "--neon-orange",
  Scenez: "--neon-blue", ZayDark: "--room-zaydark",
};
function rowInk(world:string) {
  return { "--wi-row-ink": `var(${worldInk[world] || "--text-hi"})` } as CSSProperties;
}

const groupOrigin = {AFTERZ:"Afterz",BEACH:"Outzide",OUTZ:"Outzide",COMMUNITY:"Scenez",EVENT:"Eventz"} as const;
export function renderMemberGroup(row:GroupChatRow, status:string, open:()=>void) {
  const world = groupOrigin[row.kind];
  const unread = row.unreadCount ?? 0;
  const initial = row.title.trim()[0]?.toUpperCase() || world[0];
  return <button className="wi-row wi-row--group" type="button" style={rowInk(world)}
    key={`${row.kind}-${row.id}-${row.calendarDate || ""}`} onClick={open}>
    <span className="wi-mark" aria-hidden="true">{initial}</span>
    <span className="wi-copy">
      <strong>{row.title}</strong>
      {row.kind === "COMMUNITY"
        ? (row.muted && <span className="wi-preview">Muted</span>)
        : <span className="wi-preview">{status}</span>}
      <span className="wi-world">From {world} · Group chat</span>
    </span>
    {unread > 0 && <>
      <span className="wi-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
      <span className="sr-only">{unread} unread {unread === 1 ? "message" : "messages"}</span>
    </>}
  </button>;
}

export function MemberMessages({rows,open,loading,failed,retry,filtered,worldPanel}:{
  rows:Thread[];open:(id:string)=>void;loading:boolean;failed:boolean;retry:()=>void;filtered:boolean;worldPanel?:boolean;
}) {
  if (failed) return <p role="alert">Conversations unavailable. <button type="button" onClick={retry}>Retry</button></p>;
  if (loading && !rows.length) return <p role="status">Loading conversations…</p>;
  if (!rows.length) return <p role="status">{filtered ? "No conversations found." : "No direct messages yet."}</p>;
  return <div className="wi-conversations">{rows.map(t=>{
    const world = worldOf(t);
    // Use only the projected counterparty name and context label, never member identity fields.
    const title = worldTitle(t);
    const lastMessage = t.messages.at(-1)?.body || "";
    return <button className="wi-row" type="button" key={t.folder+":"+t.id} onClick={()=>open(t.id)}
      style={worldPanel ? rowInk(world) : undefined}>
      {worldPanel && <span className="wi-mark" aria-hidden="true">{world[0]}</span>}
      <span className="wi-copy">
        {worldPanel ? <>
          <span className="wi-world">{world}</span>
          <strong>{title}</strong>
          {lastMessage && <span className="wi-preview">{lastMessage}</span>}
        </> : <>
          <strong>{t.name}</strong>
          <span>{world}{t.at && " · "+t.at}{preview(t) && " · "+preview(t)}</span>
        </>}
      </span>
      {t.unread && (worldPanel
        ? <><span className="wi-unread" aria-hidden="true"/><span className="sr-only">Unread conversation</span></>
        : <b>New</b>)}
    </button>;
  })}</div>;
}

export function PeerHandle({thread}:{thread:Thread}) {
  const name = thread.party.username;
  // A public profile is never inferred from aliases, masked names or staff mail.
  if (!name || thread.anonymous || thread.archived || thread.handle!=="@"+name ||
      !["","DIRECT","DM","PROFILE","THREAD","EVENT_SHARE"].includes(thread.contextType || "") ||
      name.toLowerCase()==="anonymous" || isGuideSystemUsername(name)) return <>{thread.handle}</>;
  return <MemberProfile username={name}>{thread.handle}</MemberProfile>;
}

type Update = {id:string;title:string;href:string;unreadCount:number;muted?:boolean};
type Activity = {outzide:Update[];scenez:Update[];placez?:Update[];scenezBoards?:Update[]};
export function MemberAlerts({chats,close,unread,openDirect}:{
  chats:()=>void;close:()=>void;unread:Thread[];openDirect:(id:string)=>void;
}) {
  const {user} = useAuth();
  const {openSheet} = useInboxSheet();
  const activity = useQuery<Activity>({
    queryKey:["/api/card-notifications",user?.id], enabled:!!user,
    queryFn:async()=> (await apiRequest("GET","/api/card-notifications")).json(), refetchInterval:30000,
  });
  const data = activity.isError ? undefined : activity.data;
  const updates = [...(data?.outzide || []),...(data?.placez || []),...(data?.scenezBoards || [])].filter(r=>r.unreadCount>0);
  const rooms = data?.scenez.filter(r=>r.unreadCount>0) || [];
  return <div className="wi-alerts">
    {unread.map(t=><button key={t.id} type="button" onClick={()=>openDirect(t.id)}>
      <strong>{t.name}</strong><span>New message</span>
    </button>)}
    {activity.isError ? <p role="alert">Updates unavailable. <button type="button" onClick={()=>void activity.refetch()}>Retry</button></p> :
     activity.isPending ? <p role="status">Loading updates…</p> :
     !updates.length && !rooms.length && !unread.length && <p>No new notifications.</p>}
    {updates.map(r=><Link key={r.href} href={r.href} onClick={close}>{r.title}<span>{r.unreadCount} new</span></Link>)}
    {rooms.map(r=><button key={r.id} type="button" onClick={event=>{
      chats();
      openSheet({view:"chats",account:"personal",group:{kind:"COMMUNITY",id:r.id,title:r.title}},event.currentTarget);
    }}>{r.title}<span>{r.unreadCount} unread{r.muted?" · muted":""}</span></button>)}
    <ReportReceipts/>
    <Link href="/settings/notifications" onClick={close}>Notification settings<ChevronRight size={18}/></Link>
  </div>;
}
