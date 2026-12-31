import { useHistoryState } from "wouter/use-browser-location";
import { ActiveDrawer } from "../home/DrawerHistory";
import { useContext, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { Redirect, useLocation, useRoute, useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import { useSavedEvents } from "@/hooks/useSavedEvents";
import { useEventRsvp } from "@/hooks/useEventRsvp";
import { useHearts } from "@/hooks/useHearts";
import { usePageSeo } from "@/hooks/usePageSeo";
import { roomTitle } from "@/lib/rooms";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import { apiRequest } from "@/lib/queryClient";
import { listingPosterUrl } from "@/lib/dsEvent";
import { eventAge, eventPrice } from "@/lib/eventFacts";
import { eventTimeLabel } from "@/lib/eventDisplay";
import { isEventTonight } from "@shared/eventsTonight";
import { EVENT_TYPE_PICKER_LABELS, getEventTypeTagsForEvent, jsonTagsToSubmitLabels } from "@shared/eventTypeTags";
import { createEventSearch } from "@shared/eventSearch";
import { listingKey, type EventListing } from "@shared/multiDayEvents";
import { getMissedConnectionWindow, pacificCalendarDate, pacificTodayDate } from "@shared/missedConnections";
import { canSharePublicEvent, hasPublicEventFlags } from "@shared/publicEventVisibility";
import { eventPath, eventShareImagePath } from "@shared/eventSlug";
import EventzCalendar, { type CalendarItem } from "./EventzCalendar";
import { DemoBEventCards, DemoBEventDetail, EventCardRsvp } from "./DemoBEventCards";
import ShowDay, { VoteForBoth } from "./ShowDay";
import {canCompare} from "./eventDayModel";
import { calendarTiming, relatedEvents } from "./eventzSchedule";

const Expanded = lazy(() => import("./EventzExpanded"));

function tags(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? jsonTagsToSubmitLabels(parsed.map(String)) : [];
  } catch { return []; }
}

/** Resolve a shared occurrence without ever adding a private or archived record to the public calendar. */
function EventSuggestions({row, items, today, onRelated, signedIn, onSignIn}: {
  row: CalendarItem; items: CalendarItem[]; today: string; onRelated: (event: EventListing) => void;
  signedIn: boolean; onSignIn: () => void;
}) {
  const suggestions = relatedEvents(items, row, today);
  const other = items.find(item => canCompare(row, item, Date.now()));
  return <>
    {other && <VoteForBoth first={row} second={other} signedIn={signedIn} signIn={onSignIn} />}
    {!!suggestions.length && <>
      <h3 className="evz-x__sech">More Eventz</h3>
      <DemoBEventCards view="Posters" rows={suggestions} onOpen={onRelated} />
    </>}
  </>;
}

function LinkedEvent({ rawId, params, items, today, loading, reload, makeItem }: {
  makeItem: (event: EventListing, linked?: boolean) => CalendarItem | null;
  today: string;
  rawId: string; params: URLSearchParams; items: CalendarItem[]; loading: boolean; reload: () => void;
}) {
  const { user } = useAuth();
  const [path, navigate] = useLocation();
  const active = useContext(ActiveDrawer);
  const [tool, setTool] = useState<"chat" | "tools" | null>(null);
  const id = Number(rawId);
  const date = params.get("date") || "";
  const day = date ? "" : params.get("day")?.toUpperCase() || "";
  // Negative IDs identify hosted archive listings, served by the same permission-checked endpoint.
  const valid = /^-?\d+$/.test(rawId) && Number.isSafeInteger(id) && id !== 0 &&
    (!date || /^\d{4}-\d{2}-\d{2}$/.test(date)) && (!day || /^(SUN|MON|TUE|WED|THU|FRI|SAT)$/.test(day));
  const matches = items.filter(row => row.event.id === id);
  const match = date ? matches.find(row => row.day === date) : day ? matches.find(row => row.event.dayOfWeek === day)
    : matches.length === 1 ? matches[0] : undefined;
  const scope = date ? "?date=" + date : day ? "?day=" + day : "";
  const detail = useQuery<EventListing>({
    queryKey: ["/api/events", id, day, date, user?.id ?? null],
    queryFn: () => apiRequest("GET", "/api/events/" + id + scope).then(r => r.json()),
    enabled: valid && !match && !loading, retry: false, gcTime: 0,
  });
  const resolved = !valid ? undefined : match?.event ?? (detail.isError ? undefined : detail.data);
  const event = resolved?.id === id && (!date || pacificCalendarDate(resolved.dateStart) === date) &&
    (!day || resolved.dayOfWeek === day) ? resolved : undefined;
  const share = event && canSharePublicEvent(event) ? event : null;
  // A shared listing can arrive before the next catalogue refresh. Give its
  // exact public occurrence the same card without inserting it into the feed.
  const row = match ?? (event && (share || id < 0) ? makeItem(event, true) : null);
  usePageSeo(roomTitle("eventz", share?.title),
    (share?.description || share?.venueName || "Browse Eventz in Portland.").replace(/\s+/g," ").trim().slice(0,160),
    share ? {
      url: "https://www.zaylist.com" + eventPath(share.id,share.title,share.dayOfWeek,pacificCalendarDate(share.dateStart)),
      image: "https://www.zaylist.com" + eventShareImagePath(share.id), imageAlt: share.title, type: "article",
    } : {skip:true});

  function back() {
    const view = params.get("view");
    const suffix = view === "posters" || view === "schedule" ? "&view=" + view : "";
    closeDrawerDestination(navigate, (path === "/" ? "/" : "/b") + "?drawer=eventz" + suffix);
  }
  function related(next: EventListing) {
    navigate(eventPath(next.id,next.title,next.dayOfWeek,pacificCalendarDate(next.dateStart)), {state:{eventFromBrowse:true}});
  }
  if (!active) return null;
  if (!event) {
    if (valid && (loading || detail.isPending)) return <p role="status">Opening event…</p>;
    const retryable = valid && detail.isError && !/^(400|401|403|404|410):/.test(detail.error.message);
    return <section className="ez-home" aria-label="Eventz">
      <p role="alert">{retryable ? "Couldn’t load this event." : "This event is unavailable."}</p>
      <div className="ez-modes">
        {retryable && <button type="button" onClick={() => void detail.refetch()}>Try again</button>}
        <button type="button" onClick={back}>Back to Eventz</button>
      </div>
    </section>;
  }
  const chat = params.get("chat") === "1";
  const planning = ["rides", "safety"].includes(params.get("night") || "");
  const primary = id < 0 && row;
  return <>
    {primary && <DemoBEventDetail row={primary} related={relatedEvents(items, primary, today)} onBack={back}
      onRelated={related} onTools={() => setTool("tools")} onChat={() => setTool("chat")} />}
    {(!primary || tool) && <Suspense fallback={<p role="status">Opening event…</p>}>
      <Expanded event={event}
        suggestions={row && id > 0 ? <DemoBEventCards view="Posters" rows={relatedEvents(items,row,today)} onOpen={related} /> : null}
        openChat={chat || tool === "chat"} openPlanning={planning} documentMeta={false}
        onClose={primary ? () => setTool(null) : back} onOpenEvent={related}
        onEventUpdated={match ? reload : () => void detail.refetch()} />
    </Suspense>}
  </>;
}

/** Keep the calendar mounted while reading a listing so Back restores the exact filters and scroll position. */
function DiscoveryCalendar(props: ComponentProps<typeof EventzCalendar>) {
  "use memo";
  const hearts = useHearts();
  const interested = new Set((hearts.data ?? []).filter(h => h.kind === "event").map(h => h.ref));
  const items = props.items.map(row => ({...row, interested: interested.has(String(row.event.id))}));
  const active = useContext(ActiveDrawer);
  const [, navigate] = useLocation();
  const relatedLink = (event: EventListing) => navigate(
    eventPath(event.id,event.title,event.dayOfWeek,pacificCalendarDate(event.dateStart)), {state:{eventFromBrowse:true}});
  const state = useHistoryState<{eventOverlay?: string} | null>();
  const [overlay, setOverlay] = useState<{token: string; key: string} | null>(null);
  const current = active && overlay && state?.eventOverlay === overlay.token
    ? items.find(row => row.key === overlay.key) : undefined;
  const [all,setAll]=useState(false);
  const [trail, setTrail] = useState<string[]>([]);
  const key = trail.at(-1);
  const selected = items.find(row => row.key === key);
  const related = selected ? relatedEvents(items, selected, props.today, trail) : [];
  const origin = useRef<{button: HTMLButtonElement; scroll: HTMLElement | null; top: number} | null>(null);
  const open = (event: EventListing, button?: HTMLButtonElement) => {
    if (button) {
      const scroll = button.closest<HTMLElement>(".mobile-home__body");
      origin.current = {button, scroll, top: scroll?.scrollTop ?? 0};
    }
    if (event.id > 0) {
      // Keep the same mounted visit. Only an opaque token enters browser history.
      const token = crypto.randomUUID();
      window.history.pushState({...window.history.state, eventOverlay: token}, "", window.location.href);
      setOverlay({token, key: listingKey(event)});
      return;
    }
    setTrail([listingKey(event)]);
  };
  const reading = !!selected || !!current;
  const params=new URLSearchParams(useSearch());
  const featured=!all && !props.schedule && !["q","period","date","day","sort","type","window","tags","past","view"].some(k=>params.has(k));
  useLayoutEffect(() => {
    const previous = origin.current;
    if (!active || reading || !previous) return;
    if (previous.scroll) previous.scroll.scrollTop = previous.top;
    (previous.button.isConnected ? previous.button : previous.scroll)?.focus({preventScroll:true});
    origin.current = null;
  }, [active, reading]);
  return <>
    {current && <Suspense fallback={<span className="sr-only" role="status">Opening event…</span>}>
      <Expanded event={current.event} documentMeta={false} onOpenEvent={relatedLink}
        suggestions={<EventSuggestions row={current} items={items} today={props.today}
          signedIn={props.signedIn} onSignIn={props.onSignIn} onRelated={relatedLink} />}
        onClose={() => {
          if (window.history.state?.eventOverlay === overlay?.token) window.history.back();
        }} />
    </Suspense>}
    <div hidden={!!selected} inert={!!current}>
      {featured ? <ShowDay {...props} items={items} onOpen={open} all={()=>setAll(true)}/> : <>
      {all && <button className="ez-all-back" type="button" onClick={()=>setAll(false)}>Back to Eventz</button>}
      <EventzCalendar {...props} demoB items={items} onOpen={open}
        scheduleLoading={props.scheduleLoading || hearts.isLoading}
        scheduleError={props.scheduleError || hearts.isError}
        retrySchedule={() => { props.retrySchedule(); void hearts.refetch(); }} /></>}
    </div>
    {selected && <DemoBEventDetail key={selected.key} row={selected} compareWith={items.find(r=>canCompare(selected,r,props.now??Date.now()))} related={related} onTools={props.onOpen} onChat={props.onChat}
      onRelated={event => setTrail(previous => [...previous,listingKey(event)])}
      onBack={() => setTrail(previous => previous.slice(0,-1))} />}
  </>;
}

export default function GuestEventzDrawer({demoB = false}: {demoB?: boolean} = {}) {
  "use memo";
  const { user } = useAuth();
  const saved = useSavedEvents();
  const going = useEventRsvp();
  const [selected, setSelected] = useState<EventListing | null>(null);
  const [chat, setChat] = useState(false);
  const search = useSearch();
  const [canonical, route] = useRoute("/events/:id/:slug?");
  const params = new URLSearchParams(search);
  const linkedId = canonical ? route.id : demoB && params.get("drawer") === "eventz" ? params.get("event") : null;
  const posters = demoB && params.get("view") === "posters";
  const schedule = demoB && params.get("view") === "schedule";
  const [visit, setVisit] = useState(0);
  // A second ticket tap is a fresh visit, even when Wouter's URL is unchanged.
  useEffect(() => {
    if (!posters) return;
    const revisit = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("drawer") === "eventz" && params.get("view") === "posters" && !params.has("builder")) {
        setVisit(n => n + 1);
      }
    };
    window.addEventListener("pushState", revisit);
    return () => window.removeEventListener("pushState", revisit);
  }, [posters]);
  const [auth, setAuth] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  // Share the public catalogue cache and visibility rules with the flyer wall.
  const feed = useQuery<EventListing[]>({
    queryKey: ["/api/events", "public-browse"],
    queryFn: () => apiRequest("GET", "/api/events?visibility=public").then(r => r.json()),
    select: rows => rows.filter(hasPublicEventFlags),
    staleTime: 60_000,
    refetchOnMount: "always",
  });

  const makeItem = useCallback((event: EventListing, linked = false): CalendarItem | null => {
    const timing = calendarTiming(event, now);
    if (!timing) return null;
    const { day, start, past, live } = timing;
    const window = past && demoB ? getMissedConnectionWindow(event.dateStart,event.dateEnd,now) : null;
    if (!linked && past && (demoB ? !window?.canPost : start < now - 7 * 86400000)) return null;
    return {
      minutesLeft: window?.canPost ? Math.ceil((window.closesAt - now) / 60000) : undefined,
      event, day, start, past, live, key: listingKey(event), time: eventTimeLabel(event.dateStart),
      tonight: isEventTonight(event, now),
      tags: [...tags(event.eventTypes), ...getEventTypeTagsForEvent(event)], poster: listingPosterUrl(event),
      facts: eventPrice(event.admission) + " · " + eventAge(event.ageRequirement),
      saved: saved.savedIds.has(event.id), going: going.myEventIds.has(event.id),
    };
  }, [now, saved.savedIds, going.myEventIds, demoB]);
  const items = useMemo(() => (feed.data ?? []).flatMap(event => makeItem(event) ?? []), [feed.data, makeItem]);

  if (linkedId != null) return <LinkedEvent key={linkedId + ":" + search + ":" + user?.id}
    rawId={linkedId} params={params} items={items} today={pacificTodayDate(now)} makeItem={makeItem} loading={feed.isLoading} reload={() => void feed.refetch()} />;

  if (posters) {
    const wall=new URLSearchParams(search);
    wall.delete("drawer");wall.delete("view");
    return <Redirect to={"/flyer-wall"+(wall.size?"?"+wall:"")} replace/>;
  }
  const Calendar = demoB ? DiscoveryCalendar : EventzCalendar;
  return <>
    <EventCardRsvp.Provider value={going}>
    <Calendar now={now} key={posters ? "posters-" + visit : schedule ? "schedule" : "discover"} posters={posters} schedule={schedule}
      items={items} categories={EVENT_TYPE_PICKER_LABELS} today={pacificTodayDate(now)} makeSearch={createEventSearch}
      onChat={event => {setChat(true); setSelected(event);}}
      signedIn={!!user} onSignIn={() => setAuth(true)} onOpen={setSelected}
      loading={feed.isLoading} error={feed.isError} retry={() => void feed.refetch()}
      scheduleLoading={going.loading || saved.loading} scheduleError={going.error || saved.error}
      retrySchedule={() => { void saved.retry(); void going.retry(); }}
      saving={saved.pending || saved.loading}
      onSave={id => user ? saved.toggleSave(id) : setAuth(true)} />
    </EventCardRsvp.Provider>
    {(auth || going.showAuth) && <AuthModal onClose={() => { setAuth(false); going.setShowAuth(false); }} />}
    {selected && <Suspense fallback={<p role="status">Opening event…</p>}>
      <Expanded key={selected.id} event={selected} openChat={chat} onClose={() => {setChat(false); setSelected(null);}}
        onOpenEvent={event => {setChat(false); setSelected(event);}} onEventUpdated={setSelected} documentMeta={false} />
    </Suspense>}
  </>;
}
