import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ChevronRight, RefreshCw, Ellipsis, SquarePen } from "lucide-react";
import * as Tabs from "@radix-ui/react-tabs";
import { Link } from "wouter";
import { isGuideSystemUsername } from "@shared/peopleHub";
import type { GroupChatRow } from "@/components/inbox/panel/PersonalView";
import type { Folder, Thread } from "@/components/inbox/types";
import { visibleThreads } from "@/components/inbox/visibleThreads";
import { ReportReceipts } from "@/components/inbox/ReportReceipts";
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
        <h2>{titles[channel]}</h2>
        <div className="wi-head__actions">
          {compose && !more && <button type="button" onClick={compose} aria-label="New message" title="New message"><SquarePen size={17}/></button>}
          {more && refreshButton}
          {moreButton}
          {closeButton}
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
        <Tabs.Trigger value="alerts">Notifications</Tabs.Trigger>
        <Tabs.Trigger value="inbox">Chats</Tabs.Trigger>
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
  if (worldOf(t) === "ZayDark") return "Private message";
  if (t.anonymous) return t.name === "Anonymous" ? "Anonymous conversation" : t.name;
  if (worldOf(t) !== "Hub") return t.contextLabel || (t.subject !== "(no subject)" && t.subject) || t.name;
  return t.name;
}
function preview(t:Thread) {
  if (worldOf(t) === "ZayDark") return "Open to view";
  return t.messages.at(-1)?.body || t.subject || "";
}

// Counts and results use the same folder and permissions projection. Only search
// the text the member can already see, never the concealed counterparty record.
export type MailFolder = Folder | "all";
export function memberRows(threads:Thread[],folder:MailFolder,category:string,query:string) {
  const term = query.trim().toLowerCase();
  const source = folder === "all"
    ? threads.filter(t=>!t.archived && (category==="all" || t.cat===category))
    : visibleThreads(threads,folder,category,"");
  const rows = source.filter(t=>{
    if(!term) return true;
    const fields = [worldOf(t),worldTitle(t),preview(t)];
    if(worldOf(t)!=="ZayDark") fields.push(t.name,t.subject,t.anonymous ? "" : t.handle);
    return fields.some(value=>value.toLowerCase().includes(term));
  });
  // Sent and received previews can match separately. Show one result per
  // conversation, keeping the matching preview and any unread flag.
  return folder === "all" || folder === "deleted" ? conversations(rows,folder==="deleted") : rows;
}

export function conversations(threads:Thread[],archived=false) {
  const byId=new Map<string,Thread>();
  const recent=threads.filter(t=>t.archived===archived).sort((a,b)=>(b.latestMessageId??0)-(a.latestMessageId??0));
  for(const t of recent){
    const prev=byId.get(t.id);
    if(!prev)byId.set(t.id,t);
    else if(t.unread && !prev.unread)byId.set(t.id,{...prev,unread:true});
  }
  return [...byId.values()];
}

const worldInk: Record<string,string> = {
  Afterz: "--room-afterz", Eventz: "--room-eventz", Gigz: "--room-gigz-ink", Glitz: "--room-glitz",
  Hub: "--room-hub", Mizzed: "--room-mizzed", Needz: "--green-acid", Outzide: "--neon-orange",
  "Our Haüz": "--room-hauz", Placez: "--placez-label", Ridez: "--neon-orange",
  Scenez: "--neon-blue", ZayDark: "--room-zaydark",
};
function rowInk(world:string) {
  return { "--wi-row-ink": `var(${worldInk[world] || "--text-hi"})` } as CSSProperties;
}

const groupOrigin = {ZAYDARK_GROUP:"ZayDark",SCENE_GROUP:"Scenez",ZAYDARK_PARTY:"ZayDark",AFTERZ:"Afterz",BEACH:"Outzide",OUTZ:"Outzide",COMMUNITY:"Scenez",EVENT:"Eventz"} as const;
export function groupMatches(row:GroupChatRow,query:string) {
  const term=query.trim().toLowerCase();
  return !term || [row.title,groupOrigin[row.kind],"group chat"].some(text=>text.toLowerCase().includes(term));
}
export function renderMemberGroup(row:GroupChatRow, status:string, open:()=>void) {
  const world = groupOrigin[row.kind];
  const unread = row.unreadCount ?? 0;
  const initial = row.title.trim()[0]?.toUpperCase() || world[0];
  return <button className="wi-row wi-row--group" type="button" style={rowInk(world)}
    key={`${row.kind}-${row.id}-${row.calendarDate || ""}`} onClick={open}>
    <span className="wi-mark" aria-hidden="true">{initial}</span>
    <span className="wi-copy">
      <strong>{row.title}</strong>
      {row.kind === "COMMUNITY" || row.kind === "SCENE_GROUP" || row.kind === "ZAYDARK_GROUP"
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
  if (!rows.length) return <p role="status">{filtered ? "No matching direct messages." : "No direct messages yet."}</p>;
  return <div className="wi-conversations">{rows.map(t=>{
    const world = worldOf(t);
    // Use only the projected counterparty name and context label, never member identity fields.
    const title = worldTitle(t);
    const lastMessage = world === "ZayDark" ? "Open to view" : t.messages.at(-1)?.body || "";
    return <button className="wi-row" type="button" key={t.folder+":"+t.id} onClick={()=>open(t.id)}
      style={worldPanel ? rowInk(world) : undefined}>
      {worldPanel && <span className="wi-mark" aria-hidden="true">{world[0]}</span>}
      <span className="wi-copy">
        {worldPanel ? <>
          <span className="wi-world">{world}</span>
          <strong>{title}</strong>
          {lastMessage && <span className="wi-preview">{world!=="ZayDark" && t.messages.at(-1)?.self && "You · "}{lastMessage}</span>}
        </> : <>
          <strong>{t.name}</strong>
          <span>{world}{t.at && " · "+t.at}{preview(t) && " · "+preview(t)}</span>
        </>}
      </span>
      {worldPanel && !t.unread && <i aria-hidden="true">›</i>}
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
      !["","DIRECT","DM","PROFILE","THREAD","EVENT_SHARE","MISSED_CONNECTION"].includes(thread.contextType || "") ||
      name.toLowerCase()==="anonymous" || isGuideSystemUsername(name)) return <>{thread.handle}</>;
  return <MemberProfile username={name}>{thread.handle}</MemberProfile>;
}

// Only personal mail and private report receipts live here. Followed card and
// community updates have a single owner in Hub → Updates.
export function MemberAlerts({close,unread,openDirect,failed,loading,retry}:{
  close:()=>void;unread:Thread[];openDirect:(id:string)=>void;
  failed:boolean;loading:boolean;retry:()=>void;
}) {
  return <div className="wi-alerts">
    {failed ? <p role="alert">Message alerts unavailable. <button type="button" onClick={retry}>Retry</button></p> :
      loading ? <p role="status">Loading message alerts…</p> :
      !unread.length ? <p>No unread direct messages.</p> :
      unread.map(t=><button key={t.id} type="button" onClick={()=>openDirect(t.id)}>
        <strong>{worldTitle(t)}</strong><span>New message</span>
      </button>)}
    <ReportReceipts/>
    <Link href="/b?drawer=hub&tab=updates" state={{fromDrawer:true}} onClick={close}>Hub updates<ChevronRight size={18}/></Link>
    <Link href="/settings/notifications" state={{fromDrawer:true}} onClick={close}>Notification settings<ChevronRight size={18}/></Link>
  </div>;
}
