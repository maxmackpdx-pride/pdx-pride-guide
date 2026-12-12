import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CalendarDays, Heart, MessagesSquare, Ticket } from "lucide-react";
import { eventPath } from "@shared/eventSlug";
import { parsePacificDateTime } from "@shared/missedConnections";
import { formatCardCountdown } from "@shared/drawerTop";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useHubAccess } from "@/components/hub/useHubAccess";
import { useHearts } from "@/hooks/useHearts";
import { usePlacezDrawerPlans } from "@/hooks/usePlacezDrawerPlans";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { zaylistApi } from "@/lib/zaylistApi";
import HubWeather from "@/components/zaylist/HubWeather";
import "@/components/zaylist/zaylist.css";
import "@/components/hub/workspace.css";
import "./mobile-hub-body.css";

const MemberHub = lazy(() => import("../demo-b/MemberHub"));
const MemberDeck = lazy(() => import("@/components/zaylist/MemberDeck"));
const GuestSpots = lazy(() => import("@/components/zaylist/GuestSpots"));
type Props = { demoB?: boolean; tab: "hub" | "deck"; onTab: (tab: "hub" | "deck") => void };
const when = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

function Doors({ start }: { start: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  return <b className="mh-doors">{start > now ? formatCardCountdown(start - now) : "Started"}</b>;
}

function Overview({ onTab, passes }: Pick<Props, "onTab"> & { passes?: number }) {
  const { openSheet } = useInboxSheet();
  const { upcoming, loading, error, retry } = usePlacezDrawerPlans();
  const hearts = useHearts();
  const unread = useUnreadCount();
  const next = upcoming[0]?.event;
  const start = next ? parsePacificDateTime(next.dateStart) : null;
  return <div className="mh-grid">
    {error ? <button type="button" className="mh-tile mh-hero" onClick={() => void retry()}>Schedule unavailable. Retry</button>
      : <Link className="mh-tile mh-hero" href={next ? eventPath(next.id, next.title) : "/events"}>
        <small>Up next{start != null && " · " + when.format(start)}</small>
        <strong>{loading ? "Loading…" : next?.title || "Find your next event"}</strong>
        {next && <span>{next.venueName}</span>}
        {start != null && <Doors start={start}/>}
        {!next && !loading && <span>Browse Eventz <ArrowUpRight aria-hidden size={16}/></span>}
      </Link>}
    <button type="button" className="mh-tile" onClick={() => onTab("deck")}>
      <small>Hearted</small>
      <span className="mh-stack" aria-hidden>{hearts.data?.length ? hearts.data.slice(0, 3).map(card =>
        <i key={card.kind + card.ref}>{card.image && <img alt="" referrerPolicy="no-referrer" src={card.image} />}</i>) : <Heart/>}</span>
      <span><b>{hearts.data?.length}</b> {hearts.data ? "saved" : "Open Deck"}</span>
    </button>
    <Link className="mh-tile" href="/schedule">
      <small>Schedule</small>
      {upcoming.length ? upcoming.slice(0, 3).map(({event, occurrenceDate}) =>
        <span className="mh-line" key={event.id + occurrenceDate}>{event.title}</span>) : <CalendarDays aria-hidden/>}
      <span>My schedule</span>
    </Link>
    <button type="button" className="mh-tile mh-inbox" onClick={e => openSheet({view:"inbox", account:"personal"}, e.currentTarget)}>
      <small>Inbox</small><strong>{unread ? unread + " unread" : "View messages"}</strong>
    </button>
    <button type="button" className="mh-tile" onClick={e => openSheet({view:"chats", account:"personal"}, e.currentTarget)}>
      <small>Rooms</small><MessagesSquare aria-hidden/><strong>Chats</strong>
    </button>
    <button type="button" className="mh-tile mh-passes" onClick={() => onTab("deck")}>
      <small>Deck</small><Ticket aria-hidden/><strong>{passes ? passes + (passes === 1 ? " pass" : " passes") : "Passes & saves"}</strong>
    </button>
  </div>;
}

export default function MobileHubBody({ tab, onTab, demoB }: Props) {
  const { user, loading } = useAuth();
  const { canAdmin, canWork } = useHubAccess();
  const spots = useQuery({
    queryKey: ["/api/me/zaylist", user?.id], queryFn: zaylistApi.mine, enabled: !!user,
  });
  const passes = spots.data?.entries.filter(e => e.state === "accepted" || e.state === "pending").length;
  if (!user || loading) return null;
  if (demoB) return <Suspense fallback={<p role="status">Loading Hub…</p>}>
    <MemberHub key={user.id} tab={tab} onTab={onTab} entries={spots.data?.entries} />
  </Suspense>;
  return <div className="mh-body zl-root">
    <HubWeather/>
    <nav className="mh-tabs" aria-label="Your Hub">
      <button type="button" aria-pressed={tab === "hub"} onClick={() => onTab("hub")}>Hub</button>
      <button type="button" aria-pressed={tab === "deck"} onClick={() => onTab("deck")}>Deck{passes ? " " + passes : ""}</button>
      {canWork && <Link href="/hub?tab=work">Work</Link>}
      {canAdmin && <Link href="/hub?tab=admin">Admin</Link>}
    </nav>
    {tab === "hub" ? <Overview onTab={onTab} passes={passes}/> :
      <Suspense fallback={<p role="status">Loading your Deck…</p>}>
        <section className="hw-group"><h2>You’re on Zay’list</h2><GuestSpots key={user.id}/></section>
        <MemberDeck/>
      </Suspense>}
    <div className="mh-links">
      {user && <Link href="/hub">All Hub tools</Link>}
      <Link href="/hub/help">Help</Link>
      <Link href="/about">About</Link>
    </div>
  </div>;
}
