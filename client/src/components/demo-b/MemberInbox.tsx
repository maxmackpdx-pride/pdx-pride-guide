import { useQuery } from "@tanstack/react-query";
import { ChevronRight, RefreshCw } from "lucide-react";
import * as Tabs from "@radix-ui/react-tabs";
import { Link } from "wouter";
import { isGuideSystemUsername } from "@shared/peopleHub";
import type { Folder, Thread } from "@/components/inbox/types";
import { visibleThreads } from "@/components/inbox/visibleThreads";
import { ReportReceipts } from "@/components/inbox/ReportReceipts";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import MemberProfile from "./MemberProfile";
import "./MemberInbox.css";

const tabs = [["inbox","Messages"],["alerts","Notifications"],["chats","Chats"],["posts","Posts"],["stats","Stats"]] as const;
export function MemberInboxHeader({close,refresh,refreshing}:{close:()=>void;refresh:()=>void;refreshing:boolean}) {
  return <header className="wi-head">
    <div><button type="button" onClick={close} aria-label="Close inbox">Close</button>
      <h2>Inbox</h2>
      <button type="button" onClick={refresh} disabled={refreshing} aria-label="Refresh inbox"><RefreshCw size={18}/></button>
    </div>
    <Tabs.List className="wi-tabs" aria-label="Inbox views">
      {tabs.map(([id,label])=><Tabs.Trigger value={id} key={id} aria-label={label}>
        {id==="alerts" ? <><span className="wi-wide">{label}</span><span className="wi-small">Alerts</span></> : label}
      </Tabs.Trigger>)}
    </Tabs.List>
  </header>;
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
function preview(t:Thread) {
  return t.messages.at(-1)?.body || t.subject || "";
}

// Counts and results use the same folder and permissions projection. Only search
// the text the member can already see, never the concealed counterparty record.
export function memberRows(threads:Thread[],folder:Folder,category:string,query:string) {
  const term = query.trim().toLowerCase();
  return visibleThreads(threads,folder,category,"").filter(t=>!term ||
    [worldOf(t),t.name,t.subject,preview(t),t.anonymous ? "" : t.handle].some(value=>value.toLowerCase().includes(term)));
}

export function MemberMessages({rows,open,loading,failed,retry}:{
  rows:Thread[];open:(id:string)=>void;loading:boolean;failed:boolean;retry:()=>void;
}) {
  if (failed) return <p role="alert">Conversations unavailable. <button type="button" onClick={retry}>Retry</button></p>;
  if (loading) return <p role="status">Loading conversations…</p>;
  if (!rows.length) return <p role="status">No conversations found.</p>;
  return <div className="wi-conversations">{rows.map(t=>{
    const world = worldOf(t);
    return <button className="wi-row" type="button" key={t.folder+":"+t.id} data-world={world} onClick={()=>open(t.id)}>
      <span className="wi-mark" aria-hidden="true">{world[0]}</span>
      <span className="wi-copy">
        <small>{world}{t.at && " · "+t.at}</small>
        <strong>{t.name}</strong>
        <span>{preview(t)}</span>
      </span>
      {t.unread ? <b>New</b> : <ChevronRight size={18} aria-hidden/>}
    </button>;
  })}</div>;
}

export function PeerHandle({thread}:{thread:Thread}) {
  const name = thread.party.username;
  // A public profile is never inferred from aliases, masked names or staff mail.
  if (!name || thread.anonymous || thread.archived || thread.handle!=="@"+name ||
      !["","DIRECT","DM","PROFILE","EVENT_SHARE"].includes(thread.contextType || "") ||
      name.toLowerCase()==="anonymous" || isGuideSystemUsername(name)) return <>{thread.handle}</>;
  return <MemberProfile username={name}>{thread.handle}</MemberProfile>;
}

type Update = {id:string;title:string;href:string;unreadCount:number;muted?:boolean};
type Activity = {outzide:Update[];scenez:Update[];placez?:Update[];scenezBoards?:Update[]};
export function MemberAlerts({chats,close}:{chats:()=>void;close:()=>void}) {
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
    <h3>New activity</h3>
    {activity.isError ? <p role="alert">Updates unavailable. <button type="button" onClick={()=>void activity.refetch()}>Retry</button></p> :
     activity.isPending ? <p role="status">Loading updates…</p> :
     !updates.length && !rooms.length && <p>No new board or room activity.</p>}
    {updates.map(r=><Link key={r.href} href={r.href} onClick={close}>{r.title}<span>{r.unreadCount} new</span></Link>)}
    {rooms.map(r=><button key={r.id} type="button" onClick={event=>{
      chats();
      openSheet({view:"chats",account:"personal",group:{kind:"COMMUNITY",id:r.id,title:r.title}},event.currentTarget);
    }}>{r.title}<span>{r.unreadCount} unread{r.muted?" · muted":""}</span></button>)}
    <ReportReceipts/>
    <Link href="/settings/notifications" onClick={close}>Notification settings<ChevronRight size={18}/></Link>
  </div>;
}
