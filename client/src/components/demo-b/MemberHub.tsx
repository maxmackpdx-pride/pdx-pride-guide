import { assignmentTool, workAssignment } from "./hubDestinations";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { BarChart3, ChevronRight, ClipboardList, ShieldCheck, Users } from "lucide-react";
import { eventPath } from "@shared/eventSlug";
import { parsePacificDateTime } from "@shared/missedConnections";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useHubPanel } from "@/context/HubPanelContext";
import { useHubAccess } from "@/components/hub/useHubAccess";
import { useInboxThreads } from "@/components/inbox/useInboxThreads";
import { visibleThreads } from "@/components/inbox/visibleThreads";
import HubWeather from "@/components/zaylist/HubWeather";
import { usePlacezDrawerPlans } from "@/hooks/usePlacezDrawerPlans";
import { useMyGroupChats } from "@/hooks/useMyGroupChats";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { zaylistApi, type MyZaylistEntry, type ZaylistPass } from "@/lib/zaylistApi";
import QrPass from "@/components/zaylist/QrPass";
import { hubAdminHref, hubAdminNavItems } from "@/lib/hubAdminNav";
import { MemberDeck, useMemberDeck } from "./MemberDeck";
import MemberProfile from "./MemberProfile";
import MemberBuilders from "./MemberBuilders";
import { builderHref } from "./builders";
import { PlanHub } from "@/components/plans/FriendPlans";
import "./MemberHub.css";

const Mizzed = lazy(()=>import("./WorldBody"));
const PersonalSchedule = lazy(()=>import("../plans/PersonalSchedule"));
const PickForMe = lazy(()=>import("../hub/PickForMe"));
const Manage = lazy(()=>import("@/components/hub/Manage"));
const StatsView = lazy(()=>import("@/components/inbox/panel/StatsView"));

const HubReader = lazy(() => import("@/components/hub/HubReader"));
const RosterInvitations = lazy(() => import("@/components/zaylist/RosterChat").then(m => ({default: m.RosterInvitations})));

type Tab = "hub" | "deck" | "updates" | "mizzed" | "manage" | "schedule";
type Props = {tab:Tab; onTab:(tab:Tab)=>void; entries?:MyZaylistEntry[]};
const when = new Intl.DateTimeFormat("en-US", {timeZone:"America/Los_Angeles",weekday:"short",hour:"numeric",minute:"2-digit"});
const day = new Intl.DateTimeFormat("en-US", {timeZone:"America/Los_Angeles",weekday:"short"});

function Recent() {
  const {openSheet} = useInboxSheet();
  const unread = useUnreadCount();
  const {threads, loading, inboxError, archiveQuery} = useInboxThreads(null);
  const rows = inboxError || archiveQuery.isError || loading ? [] : visibleThreads(threads,"inbox","all","").slice(0,2);
  return <section className="hb-tile hb-activity hb-wide" aria-label="Recent messages">
    <button className="hb-row hb-recent" type="button" onClick={e=>openSheet({view:"inbox",account:"personal"},e.currentTarget)}>
      <span className="hb-k">Recent</span>
      {unread>0 ? <span className="hb-badge">{unread} new</span> : <span>Inbox <ChevronRight size={14} aria-hidden/></span>}
    </button>
    {rows.map(t=><button key={t.id} className="hb-line" type="button"
      onClick={e=>openSheet({view:"inbox",account:"personal",threadId:t.id},e.currentTarget)}>
      <b>{t.name}</b><span>{t.subject && t.subject!=="(no subject)" ? t.subject : "Message"}</span><small>{t.at}</small>
    </button>)}
    {!rows.length && <button type="button" className="hb-line hb-open-inbox" onClick={e=>openSheet({view:"inbox",account:"personal"},e.currentTarget)}>
      {loading?"Loading messages…":"Open your inbox"}
    </button>}
  </section>;
}

function Overview({deck,onTab,entries,passes,now}:Pick<Props,"onTab"|"entries"> & {deck:ReturnType<typeof useMemberDeck>;passes:string;now:number}) {
  const {openSheet} = useInboxSheet();
  const {upcoming,loading,error,retry} = usePlacezDrawerPlans();
  const rooms = useMyGroupChats();
  const count = rooms.data?.reduce((total,r)=>total+(r.unreadCount ?? 0),0);
  const next = upcoming[0]?.event;
  const start = next ? parsePacificDateTime(next.dateStart) : null;
  const ms = start==null ? null : start-now;
  const ready = next && entries?.find(e=>e.state==="accepted" && e.eventId===next.id);
  const [pass,setPass] = useState<ZaylistPass | null>(null);
  const [gettingPass,setGettingPass] = useState(false);
  const [passError,setPassError] = useState(false);
  async function showPass(entryId: number) {
    setGettingPass(true);
    setPassError(false);
    try { setPass(await zaylistApi.getPass(entryId)); }
    catch { setPassError(true); }
    setGettingPass(false);
  }
  return <div className="hb-grid">
    <Suspense fallback={<p role="status">Finding open places…</p>}><PickForMe/></Suspense>
    <PlanHub/>
    {error ? <button type="button" className="hb-tile hb-next" onClick={()=>void retry()}>Schedule unavailable. Retry</button> :
      <Link className="hb-tile hb-next" state={next ? {eventFromBrowse:true} : {fromDrawer:true}}
        href={next ? eventPath(next.id,next.title,next.dayOfWeek,upcoming[0].occurrenceDate) : "/b?drawer=eventz"}>
        <span className="hb-k">Up next{start!=null && " · "+when.format(start)}</span>
        <span className="hb-t">{loading ? "Loading…" : next?.title || "Find your next event"}</span>
        <span className="hb-m">{next ? next.venueName : !loading && "Browse Eventz"}</span>
        {ms!=null && <span className="hb-cd">{ms>0 ? <>{Math.floor(ms/3600000)}:{String(Math.floor(ms%3600000/60000)).padStart(2,"0")}<small>HRS</small></> : "DOORS"}</span>}
      </Link>}
    {ready && <section className="hb-tile hb-pass" aria-label="Pass for your next event">
      {pass?.entryId === ready.id && pass.token ? <>
        <span className="hb-k">{ready.eventTitle}</span>
        <QrPass token={pass.token} label={"Entry code for " + ready.eventTitle}/>
        <button className="zl-btn" type="button" onClick={()=>setPass(null)}>Hide pass</button>
      </> : <button type="button" className="zl-btn" data-ui-cue={pass ? undefined : "pass"} disabled={gettingPass} onClick={()=>void showPass(ready.id)}>
        {gettingPass ? "Opening pass…" : "Show pass"}
      </button>}
      {passError && <span role="alert">Couldn’t open the pass. Try again.</span>}
    </section>}
    <button type="button" className="hb-tile hb-hearts" onClick={()=>onTab("deck")}>
      <span className="hb-k">Hearted</span>
      <span className="hb-fan" aria-hidden><i/><i/><i/></span>
      <span className="hb-n">{deck.failed || deck.loading ? <small>Open saves</small> : <>{deck.cards.length}<small>saved</small></>}</span>
    </button>
    {/* Each plan opens its own date, so weekly repeats are told apart. The heading and count open the full schedule. */}
    {/* Tucker (Dec 20 2026): the schedule lives by the ticket, so both links open the Eventz drawer's schedule. */}
    <section className="hb-tile hb-sched" aria-label="Schedule">
      <Link className="hb-k" state={{fromDrawer:true}} href={upcoming.length ? "/b?drawer=eventz&view=schedule" : "/b?drawer=eventz"}>Schedule</Link>
      <span className="hb-list">{upcoming.slice(0,3).map(({event,occurrenceDate})=>{
        const date = parsePacificDateTime(event.dateStart);
        const wd = date!=null ? day.format(date) : "";
        return <Link key={event.id+":"+occurrenceDate} state={{eventFromBrowse:true}}
          href={eventPath(event.id,event.title,event.dayOfWeek,occurrenceDate)}><em data-day={wd}>{wd}</em> {event.title}</Link>;
      })}</span>
      <Link className="hb-m" state={{fromDrawer:true}} href={upcoming.length ? "/b?drawer=eventz&view=schedule" : "/b?drawer=eventz"}>{upcoming.length ? upcoming.length+" upcoming" : "Browse Eventz"}</Link>
    </section>
    <MemberBuilders/>
    <Recent/>
    <button type="button" className="hb-tile hb-rooms" onClick={e=>openSheet({view:"chats",account:"personal"},e.currentTarget)}>
      <span className="hb-k">Rooms</span><span className="hb-dots" aria-hidden><i/><i/><i/></span>
      <span className="hb-n">{count && !rooms.isError ? <>{count}<small>unread</small></> : <small>Open chats</small>}</span>
    </button>
    <button type="button" className="hb-tile hb-night" onClick={()=>onTab("deck")}>
      <span className="hb-k">Passes</span>
      <span className="hb-t sm">{passes || "Passes & saves"}</span>
      <span className="hb-k">Open <ChevronRight size={13} aria-hidden/></span>
    </button>
  </div>;
}

function Work() {
  const {canWork,canPush,workspace} = useHubAccess();
  const {openSheet} = useInboxSheet();
  const [,navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  if (!canWork) return null;
  const events = workspace.data?.events || [];
  const event = workAssignment(events, params.get("event"));
  function choose(id: string) {
    params.set("event",id);
    navigate("/b?"+params, {replace:true, state:window.history.state});
  }
  return <div className="hb-grid">
    {events.length > 0 && <section className="hb-work"><h3>My assignments</h3>
      <select value={event?.id ?? ""} aria-label="Event" onChange={e=>choose(e.target.value)}>
        {!event && <option disabled value="">Assignment unavailable. Select another event</option>}
        {events.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}
      </select>
      {event && <div className="hb-actions">
        <Link state={{fromDrawer:true}} href={"/hub?tab=work&tool=list&event="+event.id}>{event.canManageList?"Guest list & passes":"My guest spots"}</Link>
        <Link state={{fromDrawer:true}} href={"/hub?tab=work&tool=event&event="+event.id}>Event details</Link>
        <Link state={{fromDrawer:true}} href={"/hub?tab=work&tool="+assignmentTool(event)+"&event="+event.id}>
          {assignmentTool(event)==="team" ? "Team & door tools" : "Door & bar"}
        </Link>
      </div>}
    </section>}
    <section className="hb-work"><h3>Organizer tools</h3><div className="hb-actions">
      {canPush && <Link state={{fromDrawer:true}} href={"/hub?tab=work&tool=push"+(event?"&event="+event.id:"")}>Push notification</Link>}
      {!!workspace.data?.venues.length && <Link state={{fromDrawer:true}} href="/hub?tab=work&tool=venues">Manage venues</Link>}
      <Link href={builderHref("eventz")} state={{builderFromBrowse:true}}>List an event</Link>
      <Link href={builderHref("placez")}>Add a place</Link>
      <button type="button" onClick={e=>openSheet({account:"personal",view:"posts"},e.currentTarget)}>My posts</button>
    </div></section>
  </div>;
}

function Staff() {
  const {user} = useAuth();
  const {canAdmin} = useHubAccess();
  const {openSheet} = useInboxSheet();
  const [report,setReport] = useState(false);
  if (!user || !canAdmin) return null;
  const owner = !!user.isPrimaryOwner;
  const items = hubAdminNavItems(!!user.canManageTeam,owner,!!user.canViewUsers,!!user.canManageCatalog);
  const group = (ids:string[])=>items.filter(i=>ids.includes(i.section)).map(i=>
    <Link key={i.section} state={{fromDrawer:true}} href={hubAdminHref(i.section)}>{i.label}</Link>);
  return <div className="hb-staff">
    <details><summary><ShieldCheck/>Inbox & reviews<ChevronRight/></summary>
      <button type="button" onClick={e=>openSheet({account:"admin",view:"inbox",queueFolder:"inbox"},e.currentTarget)}>Staff messages</button>
      <button type="button" onClick={e=>openSheet({account:"admin",view:"inbox",queueFolder:"active"},e.currentTarget)}>Review queue</button>
      {owner && <button type="button" onClick={e=>openSheet({account:"owner",view:"inbox"},e.currentTarget)}>Owner inbox</button>}
    </details>
    <details><summary><Users/>People & access<ChevronRight/></summary>
      {group(["tbl-team","tbl-users","tbl-promoters"])}
      {owner && <Link state={{fromDrawer:true}} href="/hub?tab=admin&tool=people">Push memberships</Link>}
    </details>
    <details><summary><ClipboardList/>Listings & claims<ChevronRight/></summary>
      {group(["tbl-events","tbl-werk","tbl-claims","tbl-ads"])}
      {owner && <Link state={{fromDrawer:true}} href="/admin?tab=push">Broadcasts</Link>}
      {owner && <Link state={{fromDrawer:true}} href="/hub?tab=admin&tool=planning">Planning requests</Link>}
    </details>
    <details onToggle={e=>setReport(e.currentTarget.open)}><summary><BarChart3/>Insights<ChevronRight/></summary>
      <button type="button" onClick={e=>openSheet({account:"admin",view:"stats"},e.currentTarget)}>Analytics</button>
      <Link state={{fromDrawer:true}} href="/admin?tab=overview">Site overview</Link>
      {report && (owner || user.canViewUsers) && <div className="hb-report">
        <Suspense fallback={<p role="status">Loading reports…</p>}><StatsView/></Suspense>
      </div>}
    </details>
  </div>;
}

export default function MemberHub({tab,onTab,entries}:Props) {
  const {user} = useAuth();
  const {canWork,canAdmin} = useHubAccess();
  const {hasNewActivity} = useHubPanel();
  const {openSheet} = useInboxSheet();
  const search = new URLSearchParams(useSearch());
  const tools = search.get("drawer")==="hub" ? search.get("tab") : null;
  const [filter,setFilter] = useState("All");
  const [now,tick] = useState(()=>Date.now());
  useEffect(()=>{
    const timer = window.setInterval(()=>tick(Date.now()),30000);
    return ()=>window.clearInterval(timer);
  },[]);
  const deck = useMemberDeck(now);
  const passCount = entries?.filter(e=>e.state==="accepted").length;
  const pending = entries?.filter(e=>e.state==="pending").length;
  const passes = passCount ? passCount+(passCount===1?" pass ready":" passes ready") : pending ? pending+" pending" : "";
  const current = search.get("drawer")==="mizzed" || tools==="mizzed" ? "mizzed" : tools==="schedule" ? "schedule" : tools==="manage" ? "manage" : tab!=="hub" ? tab : tools==="work" && canWork ? "work" : tools==="admin" && canAdmin ? "admin" : tab;
  if (!user) return null;
  return <div className="mh-body zl-root b-member">
    <HubWeather/>
    <nav className="hb-tabs" aria-label="Your Hub">
      <button type="button" aria-pressed={current==="hub"} onClick={()=>onTab("hub")}>Hub</button>
      <button type="button" className="hb-calendar" aria-pressed={current==="schedule"} onClick={()=>onTab("schedule")}>Schedule</button>
      <button type="button" aria-pressed={current==="mizzed"} onClick={()=>onTab("mizzed")}>Mizzed</button>
      <button type="button" aria-pressed={["manage","work","admin"].includes(current)} onClick={()=>onTab("manage")}>Manage</button>
    </nav>
    {current==="schedule" ? <Suspense fallback={<p role="status">Loading schedule…</p>}><PersonalSchedule/></Suspense>
      : current==="mizzed" ? <Suspense fallback={<p role="status">Opening Mizzed…</p>}><Mizzed key={search.toString()} room="mizzed" collapsed={false}/></Suspense> : current==="manage" ? <Suspense fallback={<p role="status">Opening Manage…</p>}><Manage work={<Work/>} admin={<Staff/>}/></Suspense> : current==="updates" ?
      <Suspense fallback={<p role="status">Loading updates…</p>}><HubReader embedded/></Suspense>
      : current==="deck" ? <MemberDeck deck={deck} passes={passes} filter={filter} setFilter={setFilter}/> : current==="work" ? <Work/> : current==="admin" ? <Staff/> :
      <Overview deck={deck} entries={entries} onTab={onTab} passes={passes} now={now}/>}
    {current==="hub" && <Suspense fallback={null}><RosterInvitations/></Suspense>}
    <div className="hb-links">
      <button type="button" aria-pressed={current==="updates"} onClick={()=>onTab("updates")}>{hasNewActivity ? "New updates" : "Updates"}</button>
      <button type="button" aria-pressed={current==="deck"} onClick={()=>onTab("deck")}>Hearted &amp; passes</button>
      <MemberProfile username={user.username}>My profile</MemberProfile>
      <button type="button" onClick={e=>openSheet({account:"personal",view:"stats"},e.currentTarget)}>My stats</button>
      <Link state={{fromDrawer:true}} href="/settings/notifications">Alert settings</Link>
      <Link state={{fromDrawer:true}} href="/hub/help">Help</Link>
      <Link state={{fromDrawer:true}} href="/about">About</Link>
    </div>
  </div>;
}
