import { assignmentTool, workAssignment } from "@/components/demo-b/hubDestinations";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import { roomPath } from "@shared/discoveryRooms";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, Redirect, useLocation, useSearch } from "wouter";
import { ArrowLeft, ChevronRight, Inbox } from "lucide-react";
import AuthModal from "@/components/AuthModal";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useHubAccess } from "@/components/hub/useHubAccess";
import { hubAdminHref, hubAdminNavItems } from "@/lib/hubAdminNav";
import PushComposer, { PushMemberships } from "@/components/zaylist/PushComposer";
import { PlanningOwnerDesk } from "@/components/zaylist/OrganizerPlanning";
import GuestSpots from "@/components/zaylist/GuestSpots";
import MemberDeck from "@/components/zaylist/MemberDeck";
import HubWeather from "@/components/zaylist/HubWeather";
import HostCard from "@/components/zaylist/HostCard";
import ZaylistPanel from "@/components/zaylist/ZaylistPanel";
import EventMode from "@/components/zaylist/EventMode";
import RosterChat, { RosterInvitations } from "@/components/zaylist/RosterChat";
import { EventTeam } from "@/components/zaylist/HostOperations";
import HubRolePreviewBar from "@/components/zaylist/HubRolePreviewBar";
import { hubLayersFor, hubRoleLabel, panelPermissionsFor, previewEventsForRole, type HubRole } from "@/lib/hubRolePreview";
import "@/components/zaylist/zaylist.css";
import "@/components/hub/workspace.css";

const VenueSection = lazy(() => import("@/components/dashboard/DashboardVenueSection"));

function Row({ label, href, onClick, hint }: {
  label: string;
  href?: string;
  onClick?: (button: HTMLButtonElement) => void;
  hint?: string;
}) {
  const body = <><span>{label}</span>{hint && <small>{hint}</small>}<ChevronRight size={16} aria-hidden /></>;
  return href
    ? <Link className="hw-row" href={href}>{body}</Link>
    : <button className="hw-row" type="button" onClick={e => onClick?.(e.currentTarget)}>{body}</button>;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="hw-group"><h2>{title}</h2>{children}</section>;
}

function guestInvitation() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("invite");
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export default function HostHub({ embedded = false }: { embedded?: boolean }) {
  const { user, loading } = useAuth();
  const { openSheet } = useInboxSheet();
  const { canAdmin, canWork, canPush, workspace, push } = useHubAccess();
  const [auth, setAuth] = useState(false);
  const [venuesOpen, setVenuesOpen] = useState(false);
  const [, navigate] = useLocation();
  const [scanner, setScanner] = useState<number | null>(null);
  const [previewRole, setPreviewRole] = useState<HubRole | null>(null);
  const [invited] = useState(() => !!(guestInvitation() || sessionStorage.getItem("guest-list-invitation")));
  const params = new URLSearchParams(useSearch());

  useEffect(() => {
    const token = guestInvitation();
    if (token) sessionStorage.setItem("guest-list-invitation", token);
  }, []);

  // Keep invite redemption and specific staff tools on their original routes.
  // A plain Hub bookmark opens the same drawer as the wheel and avatar menu.
  if (!invited && !window.location.hash && !params.has("tool") && !params.has("event") &&
      !params.has("from") && ["", "hub", "deck", "updates", "notifications", "admin", "work", "manage"].includes(params.get("tab") ?? "")) {
    if (params.get("tab") === "notifications") params.set("tab", "updates");
    return <Redirect replace to={roomPath("hub", params)} />;
  }
  if (loading) return <div className="zl-root"><div className="zl-wrap"><p role="status">Loading your Hub…</p></div></div>;
  if (!user) return <div className="zl-root"><div className="zl-wrap"><header className="zl-hub-head"><h1>Your Zaylist</h1>
    <p>Guest spots, passes and the nights you host.</p>
    <button className="zl-btn zl-btn--primary" onClick={() => setAuth(true)}>Sign in or join</button>
    <a className="zl-btn" href="/hub/help">How to use your Zaylist</a>
    {auth && <AuthModal onClose={() => setAuth(false)}/>}</header></div></div>;

  const owner = !!user.isPrimaryOwner;
  const preview = owner ? previewRole : null;
  const layers = preview ? hubLayersFor(preview) : null;
  const data = workspace.data;
  const events = data?.events || [];
  const viewed = preview ? previewEventsForRole(events, preview) : events;
  const event = workAssignment(viewed, params.get("event"));
  const showAdmin = canAdmin && (!layers || layers.administration);
  const showWork = canWork && (!layers || layers.hosting);
  const showPush = canPush && !preview;
  const fromInbox = params.get("from") === "inbox" && showAdmin;
  const account = owner && params.get("account") === "owner" ? "owner" : "admin";
  const returnPath = fromInbox ? "&from=inbox&account=" + account : "";
  const tabs = [
    ["hub", "Hub"], ["deck", "Deck"],
    ...(showWork ? [["work", "Work"]] : []),
    ...(showAdmin ? [["admin", "Admin"]] : []),
  ];
  const requested = params.get("tab") || (invited ? "deck" : "hub");
  const waiting = requested === "work" && !showWork && (workspace.isPending || push.isPending);
  const tab = tabs.some(([key]) => key === requested) ? requested : "hub";
  const selectedEventId = event?.id;
  const link = (name: string, tool?: string, selection = selectedEventId) =>
    "/hub?tab=" + name + (tool ? "&tool=" + tool : "") +
    (name === "work" && selection ? "&event=" + selection : "") + returnPath;
  const singleTool = embedded && !invited && !fromInbox && !preview &&
    ((requested === "work" && (params.has("event") || params.has("tool"))) ||
     (requested === "admin" && params.has("tool")));
  const tool = params.get("tool") ?? (singleTool && requested === "work" && params.has("event") && event ? assignmentTool(event) : null);
  // Older saved scanner links must resolve the same per-show role as My Events.
  if (tab==="work" && !preview && event && !event.canManageList && (!tool || ["event","team","door"].includes(tool))) {
    return <Redirect replace to={"/b?drawer=hub&tab=manage&section=events&event="+event.id+(event.night?"&night=1":"")}/>;
  }
  const adminNav = hubAdminNavItems(!!user.canManageTeam, owner, !!user.canViewUsers, !!user.canManageCatalog);
  const people = adminNav.filter(i => ["tbl-team","tbl-users","tbl-promoters"].includes(i.section));
  const records = adminNav.filter(i => ["tbl-events","tbl-werk","tbl-claims","tbl-ads"].includes(i.section));
  const showOwner = owner && showAdmin;
  const pushEvents = events.filter(e => e.canEditEvent || e.canManageTeam)
    .sort((a, b) => Number(b.id === event?.id) - Number(a.id === event?.id));
  const door = !preview && viewed.find(e => e.id === scanner);
  let detail: { title: string; body: ReactNode } | undefined;

  if (tab === "admin") {
    if (tool === "people") detail = { title: "People & access", body: <>
      {people.map(item => <Row key={item.section} href={hubAdminHref(item.section)}
        label={item.section === "tbl-promoters" ? "Promoters" : item.label}
        hint={item.section === "tbl-promoters" && user.canManageTeam ? "Add or manage" : undefined}/>)}
      {showOwner && <PushMemberships/>}
    </> };
    if (tool === "catalogue") detail = { title: "Listings & claims", body: <>
      {records.map(item => <Row key={item.section} href={hubAdminHref(item.section)} label={item.label}/>)}
      {showOwner && <Row label="Pair researcher" href="/admin?tab=qsearch"/>}
    </> };
    if (tool === "planning" && showOwner) detail = { title: "Planning requests", body: <PlanningOwnerDesk/> };
  }

  if (tab === "work") {
    if (tool === "push" && showPush) detail = { title: "Push notification", body:
      <PushComposer events={pushEvents} focused/> };
    if (tool === "list" && event) detail = { title: event.title, body:
      <ZaylistPanel key={event.id} eventId={event.id} preview={preview ? {
        roleLabel: hubRoleLabel(preview), permissions: panelPermissionsFor(preview),
      } : null}/> };
    if (tool === "venues" && !preview && data?.venues.length) detail = { title: "Manage venues", body:
      <Suspense fallback={<p>Loading venues…</p>}><VenueSection embedded open={venuesOpen} onToggle={() => setVenuesOpen(!venuesOpen)}/></Suspense> };
    if (tool === "event" && event && !preview) detail = { title: "Event details", body:
      <div className="zl-rail"><HostCard key={event.id} event={event} otherEvents={viewed}/></div> };
    if (event && !preview && (tool === "door" || (tool === "team" && assignmentTool(event) === "team"))) {
      detail = { title: event.title, body: <>
        {tool === "team" && <EventTeam key={"team-"+event.id} event={event} otherEvents={viewed}/>}
        <RosterChat key={"roster-"+event.id} kind="events" id={event.id}/>
        <Row label="Event Mode" hint="Door & bar" onClick={() => setScanner(event.id)}/>
        {door && door.id === event.id && <EventMode eventId={event.id} eventTitle={event.title} onClose={() => setScanner(null)}/>}
      </> };
    }
    if (!event && (tool === "list" || tool === "event" || tool === "team" || tool === "door")) {
      detail = { title: "My assignments", body: <p role="status">{workspace.isPending ? "Checking your assignments…" : "This assignment is unavailable."}</p> };
    }
  }

  if (singleTool) {
    const work = requested === "work";
    const fallback = "/b?drawer=hub&tab=" + requested + (work && event ? "&event=" + event.id : "");
    return <div className="zl-root hw-root"><div className="zl-wrap hw-wrap">
      <button className="hw-back" type="button" onClick={() => closeDrawerDestination(navigate, fallback)}>
        <ArrowLeft size={16} aria-hidden/>Back to {work ? "Work" : "Admin"}
      </button>
      {detail ? <Group title={detail.title}>{detail.body}</Group> :
        <p role="status">{waiting || (work && (workspace.isPending || push.isPending))
          ? "Checking your assignments…" : "This tool is unavailable."}</p>}
    </div></div>;
  }

  return <div className="zl-root hw-root"><div className="zl-wrap hw-wrap">
    <header className="hw-header">
      <div><h1>Hub</h1><HubWeather/></div>
      <button className="hw-inbox" type="button" onClick={e => openSheet(fromInbox
        ? {account,view:"inbox"} : {account:"personal",view:"inbox"},e.currentTarget)}>
        <Inbox size={18} aria-hidden/>{fromInbox ? "Back to Inbox" : "Inbox"}
      </button>
    </header>
    {preview && <button type="button" className="hw-back" onClick={() => setPreviewRole(null)}>Viewing as {hubRoleLabel(preview)} · Exit preview</button>}
    {detail ? <>
      <Link className="hw-back" href={link(tab)}><ArrowLeft size={16} aria-hidden/>Back to {tab === "work" ? "Work" : "Admin"}</Link>
      <Group title={detail.title}>{detail.body}</Group>
    </> : <>
      <nav className="hw-tabs" aria-label="Your Hub">
        {tabs.map(([key,label]) => <Link key={key} href={link(key)} aria-current={tab === key ? "page" : undefined}>{label}</Link>)}
      </nav>
      {waiting ? <p role="status">Checking your assignments…</p> : tab === "deck" ? <>
        <section className="hw-group" aria-labelledby="zl-pass-title"><h2 id="zl-pass-title">You’re on Zaylist</h2>
          <GuestSpots key={user.id}/>
        </section>
        <MemberDeck/>
      </> : tab === "work" ? <>
        {/* Push policy, Tucker Nov 19 2026: the collapsed composer sits at the top of the
            back-end Hub for accounts that can push, and nowhere for those that cannot. */}
        {showPush && !preview && <PushComposer events={pushEvents}/>}
        {event && <Group title="My assignments">
          <label className="hw-event">Event
            <select className="zl-select" value={event.id} onChange={e => navigate(link(tab, undefined, Number(e.target.value)), {replace:true})}>
              {viewed.map(e => <option key={e.id} value={e.id}>{e.title} · {e.dateStart.slice(0,10)}</option>)}
            </select>
          </label>
          <Row label={event.canManageList ? "Guest list & passes" : "My guest spots"} hint={event.role} href={link(tab,"list")}/>
          {!preview && <><EventTeam key={"team-"+event.id} event={event} otherEvents={viewed}/>
            <RosterChat key={"roster-"+event.id} kind="events" id={event.id}/>
            <Row label="Event Mode" hint="Door & bar" onClick={() => setScanner(event.id)}/>
            <Row label="Event details" href={link(tab,"event")}/></>}
          {door && <EventMode eventId={door.id} eventTitle={door.title} onClose={() => setScanner(null)}/>}
        </Group>}
        {!preview && <Group title="Organizer tools">
          {data?.venues.length ? <Row label="Manage venues" href={link(tab,"venues")}/> : null}
          <Row label="List an event" href="/submit"/>
          <Row label="My posts" href="/dashboard?view=posts"/>
        </Group>}
      </> : tab === "admin" ? <>
        <Group title="Inbox">
          <Row label="Review queue" onClick={el => openSheet({account:"admin",view:"inbox",queueFolder:"active"},el)}/>
          {showOwner && <Row label="Owner inbox" onClick={el => openSheet({account:"owner",view:"inbox"},el)}/>}
        </Group>
        <Group title="Administration">
          <Row label="People & access" href={link(tab,"people")}/>
          <Row label="Listings & claims" href={link(tab,"catalogue")}/>
          {user.canPush && <Row label="Broadcasts" href="/admin?tab=push"/>}
          <Row label="Analytics" onClick={el => openSheet({account:"admin",view:"stats"},el)}/>
          <Row label="Site overview" href="/admin?tab=overview"/>
          {showOwner && <Row label="Planning requests" href={link(tab,"planning")}/>}
        </Group>
        {showOwner && <details className="hw-preview"><summary>Preview another role</summary>
          <HubRolePreviewBar previewRole={preview} onPreview={setPreviewRole}/>
        </details>}
      </> : <>
        <Group title="Your activity">
          {data && <dl className="zl-stat-strip">
            <div><dt>Interested</dt><dd>{data.personal.interested}</dd></div>
            <div><dt>Going</dt><dd>{data.personal.going}</dd></div>
            <div><dt>Door entries</dt><dd>{data.personal.admitted}</dd></div>
          </dl>}
          <Row label="Deck" href={link("deck")} hint="Passes & saves"/>
          <Row label="My schedule" href="/schedule"/>
          <Row label="My stats" onClick={el => openSheet({account:"personal",view:"stats"},el)}/>
          <Row label="Chats" onClick={el => openSheet({account:"personal",view:"chats"},el)}/>
          <Row label="Notifications" href="/settings/notifications"/>
        </Group>
        <RosterInvitations/>
        <Row label="How to use your Zaylist" href="/hub/help"/>
      </>}
    </>}
    {workspace.isError && <p role="alert">Assignments unavailable. <button className="zl-btn" onClick={() => workspace.refetch()}>Try again</button></p>}
    {push.isError && requested === "work" && <p role="alert">Push access unavailable. <button className="zl-btn" onClick={() => push.refetch()}>Try again</button></p>}
  </div></div>;
}
