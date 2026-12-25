import RidePickups from "@/components/plans/RidePickups";
import { findLocationArea, locationAreas } from "@shared/locationDisclosure";
import { DriverPickup, PickupLocation, RideMatchControls, type DriverResponse } from "../RideMatchControls";
import AuthModal from "@/components/AuthModal";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { ChevronLeft, ArrowUpRight, Car, Clock, MapPin, Zap } from "lucide-react";
import type { DrawerTopEvent } from "@shared/drawerTop";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import { parsePacificDateTime } from "@shared/missedConnections";
import "./ridez-page.css";
import { useAuth } from "@/context/AuthContext";
import EventPlanning from "@/components/events/EventPlanning";
import type { RideDraftGuard } from "../ridez/RideOfferForm";
import { invalidateOutzideFeatured } from "@/lib/outzideDrawerApi";
/** Shared Ridez discovery for the PlaceZ and Outzide map drawers.
 * A public destination listing is not an offer-specific private request.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { formatPacificDateTime } from "@/lib/countdown";
import {
  beachCheckinDateOptions,
  formatBeachCheckinDateLabel,
} from "@shared/riverBrats";
import { RIDEZ_PUBLIC_POST_NOTICE } from "@shared/ridezPrivacy";
import { useOutzideCatalog, useOutzideFeatured, useDrawerPlans } from "./hooks";
import {
  upcomingOutzidePlans,
  type OutzideCountdownItem,
} from "@shared/outzideDrawer";
import { WideShortCard } from "./cards";

function RideCard({
  item,
  onView,
}: {
  item: OutzideCountdownItem;
  onView: (item: OutzideCountdownItem) => void;
}) {
  return (
    <div className="md-ride-card">
      <WideShortCard
        title={item.title}
        meta={`${item.dateOnly ? formatBeachCheckinDateLabel(item.dateStart) : formatPacificDateTime(item.dateStart, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${item.venueName ? ` · ${item.venueName}` : ""}`}
        imageUrl={item.posterImageUrl}
        onOpen={() => onView(item)}
      />
    </div>
  );
}

function RideDetails({
  item,
  onDone,
}: {
  item: OutzideCountdownItem;
  onDone: () => void;
}) {
  return (
    <div className="md-verify">
      <h3>{item.venueName || item.title}</h3>
      <p>This offer is on the destination wall.</p>
      {(item.placeId || item.href) && (
        <a className="md-action" href={item.placeId ? wallLink(item.placeId,item.wallPostId,item.beachRide) : item.href}>
          View destination
        </a>
      )}
      <button
        type="button"
        data-ride-back
        className="md-action"
        onClick={onDone}
      >
        Back to rides
      </button>
    </div>
  );
}

type Intent = "need" | "offer";
type Timing = "now" | "later";

function wallLink(id: string, post?: string, beach = false) {
  const params = new URLSearchParams({ item:id, tab:beach ? "Beach community" : "Carpool" });
  if (post) params.set("wallPost",post);
  return "/outzide?" + params;
}

/** A public destination post is always explicit. Never prefill from a private request. */
function DestinationPost({ id, intent, timing }: { id: string; intent: Intent; timing: Timing }) {
  const client = useQueryClient();
  const [day, setDay] = useState(() => beachCheckinDateOptions()[0]);
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const offer = intent === "offer";
  const save = useMutation({
    mutationFn: async () => {
      const tripDate = timing === "now" ? beachCheckinDateOptions()[0] : day;
      if (timing === "later" && (parsePacificDateTime(tripDate + "T" + time + ":00") ?? 0) <= Date.now())
        throw new Error("Choose a later departure.");
      const when = timing === "now"
        ? formatPacificDateTime(new Date().toISOString(), {hour:"numeric",minute:"2-digit"})
        : time;
      const body = [offer ? "Offering a ride" : "Looking for a ride", when + " PT", note.trim()].filter(Boolean).join(" · ");
      const res = await apiRequest("POST", "/api/outz/wall", {
        placeId: id, postKind: offer ? "CARPOOL_OFFER" : "CARPOOL_REQUEST", body, tripDate,
      });
      return res.json() as Promise<{id:number}>;
    },
    onSuccess: () => {
      void invalidateOutzideFeatured(client);
      for (const key of ["/api/outz/board","/api/outz/board/counts","/api/outz/wall"])
        void client.invalidateQueries({queryKey:[key]});
    }
  });
  if (save.isSuccess) return <div role="status">Posted to the destination wall. <a href={wallLink(id,String(save.data.id))}>View post</a></div>;
  return (
    <form className="rz-fields" onSubmit={e=>{e.preventDefault();if(!save.isPending)save.mutate()}}>
      {timing === "later" && <div className="rz-pair">
        <label>Trip day<select required value={day} onChange={e=>setDay(e.target.value)}>
          {beachCheckinDateOptions().map(d=><option key={d} value={d}>{formatBeachCheckinDateLabel(d)}</option>)}
        </select></label>
        <label>Departure · PT<input type="time" value={time} onChange={e=>setTime(e.target.value)} required/></label>
      </div>}
      <label>Public note · optional<input value={note} onChange={e=>setNote(e.target.value)} placeholder={offer ? "Two seats from SE Portland" : "Pickup neighborhood"} maxLength={450}/></label>
      <p>{RIDEZ_PUBLIC_POST_NOTICE}</p>
      <button className="rz-cta" disabled={save.isPending}>{save.isPending ? "Posting…" : offer ? "Post public offer" : "Post public ride need"}</button>
      {save.isError && <p role="alert">{parseApiError(save.error,"Couldn’t post. Try again.")}</p>}
      <a href={wallLink(id)}>Browse destination rides <ArrowUpRight size={16} aria-hidden/></a>
    </form>
  );
}

type Need = { id:number; myResponse:DriverResponse; mine:boolean; user:string; area:string; direction:string; distanceMi:number|null };
type Pickup = { needId:number; eventId:number|null; area:string; drivers:{user:string;arrived:boolean}[] };
const nearbyUrl = "/api/ridez/needs";
const pickupKey = nearbyUrl + "/mine/coming";

function Nearby({ intent, destination }: {intent: Intent; destination: string}) {
  const client = useQueryClient();
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState(findLocationArea(destination)?.id ?? "");
  const [searchArea, setSearchArea] = useState("");
  const {user} = useAuth();
  const near = useQuery<{ needs: Need[] }>({
    enabled: !!user && intent === "offer" && !!searchArea,
    queryKey: [nearbyUrl, user?.id, searchArea],
    queryFn: async () => (await apiRequest("GET", nearbyUrl + "?" + new URLSearchParams({ areaId: searchArea }))).json(),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const publish = useMutation({
    mutationFn: () => apiRequest("POST", nearbyUrl, { areaId: pickup, destinationAreaId: dropoff }),
    onSuccess: () => void client.invalidateQueries({ queryKey: [pickupKey] }),
  });
  const options = locationAreas.map(area => <option key={area.id} value={area.id}>{area.label}</option>);
  if (intent === "need") return publish.isSuccess ? <p role="status">Posted for three hours. Track responses under Your pickup.</p> : (
    <form className="rz-fields" onSubmit={event => { event.preventDefault(); if (!publish.isPending) publish.mutate(); }}>
      <label>From<select value={pickup} onChange={event => setPickup(event.target.value)} required>
        <option value="">Pickup neighborhood</option>{options}
      </select></label>
      <label>To<select value={dropoff} onChange={event => setDropoff(event.target.value)} required>
        <option value="">Destination neighborhood</option>{options}
      </select></label>
      <p>Area only. Nearby members see your profile and both neighborhoods for up to three hours.</p>
      <button type="submit" className="rz-cta" disabled={publish.isPending || !pickup || !dropoff}>
        {publish.isPending ? "Posting…" : "Post nearby request"}
      </button>
      {publish.isError && <p role="alert">{parseApiError(publish.error, "Couldn’t post. Try again.")}</p>}
    </form>
  );
  const rows=(near.isSuccess ? near.data.needs : []).filter(n=>!n.mine && !n.myResponse && n.direction==="now");
  return <div className="rz-fields">
    <p>Browse requests around a neighborhood. Only the rider gets your reply.</p>
    <label>Search neighborhood<select value={searchArea} onChange={event => setSearchArea(event.target.value)}>
      <option value="">Choose a neighborhood</option>{options}
    </select></label>
    {near.isFetching && <p role="status">Checking nearby requests…</p>}
    {near.isError && <p role="alert">{parseApiError(near.error,"Couldn’t find requests. Try again.")}</p>}
    {near.isSuccess&&!rows.length&&<p>No nearby requests right now.</p>}
    {rows.map(n=><div key={n.id} className="rz-fields">
      <strong>@{n.user} · {n.area}</strong>
      {n.distanceMi!=null&&<p>Pickup area about {n.distanceMi} mi away</p>}
      <DriverPickup id={n.id} response={n.myResponse} rider={n.user}/>
    </div>)}
  </div>;
}

// A driver who returns after reloading can finish a pickup even after moving
// away from the search area, without having to share their position again.
function MyResponses({account}:{account:number}) {
  const url=nearbyUrl+"/mine/responses";
  const replies=useQuery<{needs:Need[]}>({
    queryKey:[url,account],queryFn:()=>apiRequest("GET",url).then(r=>r.json()),
    staleTime:0,gcTime:0,refetchInterval:q=>q.state.data?.needs.length ? 15_000 : false,
  });
  if(replies.isError)return <button type="button" onClick={()=>void replies.refetch()}>Retry my pickup replies</button>;
  if(!replies.data?.needs.length)return null;
  return <section aria-label="My pickup replies">
    <h3>My pickup replies</h3>
    {replies.data.needs.map(n=><div className="rz-fields" key={n.id}>
      <strong>@{n.user} · {n.area}</strong>
      <DriverPickup id={n.id} response={n.myResponse}/>
    </div>)}
  </section>;
}

function useMyPickup(userId?:number) {
  return useQuery<{needs:Pickup[]}>({
    enabled:!!userId,
    queryKey:[pickupKey,userId],
    queryFn:()=>apiRequest("GET",pickupKey).then(r=>r.json()),
    gcTime:0, refetchInterval:query=>query.state.data?.needs.some(n=>n.eventId===null)?15000:false,
  });
}

function MyPickup({mine}:{mine:ReturnType<typeof useMyPickup>}) {
  const {openSheet}=useInboxSheet();
  const cancel=useMutation({mutationFn:()=>apiRequest("DELETE",nearbyUrl+"/me"),onSuccess:()=>mine.refetch()});
  const current=mine.data?.needs.find(n=>n.eventId===null);
  if(mine.isError)return <button type="button" onClick={()=>void mine.refetch()}>Retry pickup status</button>;
  if(!current)return null;
  return <section className="rz-fields">
    <h3>Your pickup</h3>
    <strong>{current.area}</strong>
    {current.drivers.map(d=><div key={d.user}><p>@{d.user} · {d.arrived?"Arrived":"On the way"}</p>
      {!d.arrived&&<PickupLocation id={current.needId} driver={d.user}/>}</div>)}
    <div className="rz-pair">
      <button type="button" onClick={e=>openSheet({view:"inbox",account:"personal"},e.currentTarget)}>Inbox</button>
      <button type="button" disabled={cancel.isPending} onClick={()=>cancel.mutate()}>Withdraw request</button>
    </div>
    {cancel.isError&&<p role="alert">Couldn’t withdraw. Try again.</p>}
  </section>
}

type RideScope = "events" | "outzide" | "nearby";
function StartRide({intent,timing,select,pickupReady,home=false,scope}:{
  scope?: RideScope;
  home?:boolean;
  pickupReady:boolean;
  intent:Intent;timing:Timing;select:(o:RideSelection)=>void;
}){
  const {user}=useAuth();
  const catalog=useOutzideCatalog();
  const events=useQuery<(DrawerTopEvent & Parameters<typeof hasPublicEventFlags>[0])[]>({
    queryKey:["/api/events","public-browse"],
    select: rows=>rows.filter(hasPublicEventFlags),
    queryFn:()=>apiRequest("GET","/api/events?visibility=public").then(r=>r.json()),
  });
  const [term,setTerm]=useState("");
  const [place,setPlace]=useState("");
  const [local,setLocal]=useState(false);
  const [auth,setAuth]=useState(false);
  const target=term.trim().toLowerCase();
  const now=Date.now();
  const eventList=scope==="outzide" ? [] : (events.data??[]).filter(e=>{
    const start=parsePacificDateTime(e.dateStart), end=parsePacificDateTime(e.dateEnd || (home ? null : e.dateStart));
    // A ride home follows venue check-in hours, independent of the outbound Now / Later choice.
    return e.id>0&&start!=null&&end!=null&&
      (home ? now>=start-30*60000 && now<end+30*60000 :
        end>=now && (timing==="now"?start<=now+3*3600000:start>now))&&
      (e.title+" "+(e.venueName||"")).toLowerCase().includes(target);
  }).slice(0,12);
  const outz=home || scope==="events" ? [] : (catalog.data?.places??[]).filter(o=>o.name.toLowerCase().includes(target)).slice(0,12);
  const selectedPlace=catalog.data?.places.find(o=>o.id===place);
  // Only the discovery launcher sets scope. The original map combines its results.
  if (scope === "nearby" && !user) return <section className="rz-fields">
    <button type="button" className="rz-cta" onClick={()=>setAuth(true)}>Sign in to coordinate</button>
    {auth && <AuthModal onClose={()=>setAuth(false)}/>}
  </section>;
  if (scope === "nearby" && intent === "offer") return <Nearby intent={intent} destination=""/>;
  if (scope === "nearby" && !local) return pickupReady
    ? <Nearby intent={intent} destination="" />
    : <p>Check your pickup below before you post a new request.</p>;
  if(local||place)return <section className="rz-fields">
    <button type="button" onClick={()=>{setLocal(false);setPlace("")}}><ChevronLeft size={16}/>Change destination</button>
    <strong>{local?(intent==="need"?"To "+term:"Nearby riders"):selectedPlace?.name}</strong>
    {!user?<button type="button" className="rz-cta" onClick={()=>setAuth(true)}>Sign in to coordinate</button>:
      local?(intent==="need"&&!pickupReady?<p>Check your pickup below before you post a new request.</p>:<Nearby intent={intent} destination={term}/>):<DestinationPost id={place} intent={intent} timing={timing}/>}
    {auth&&!user&&<AuthModal onClose={()=>setAuth(false)}/>}
  </section>;
  const eventSearch = scope !== "outzide";
  const destinationSearch = !home && scope !== "events";
  const searching = (eventSearch && events.isPending) || (destinationSearch && catalog.isPending);
  const placeholder = home || scope === "events" ? "Search an event or venue" : scope === "outzide" ? "Search Outzide" :
    timing === "now" ? "Event, Outzide or neighborhood" : "Event or Outzide destination";
  return <section className="rz-fields">
    <label>{home ? 'Which event are you leaving?' : 'Where to?'}<input type="search" autoComplete="off" value={term} placeholder={placeholder} maxLength={40} onChange={e=>setTerm(e.target.value)}/></label>
    {!scope&&!home&&timing==="now"&&(intent==="offer"||target.length>=2)&&<button type="button" className="rz-cta" onClick={()=>setLocal(true)}>
      {intent==="need"?"Ride to "+term.trim():"Find riders near me"}
    </button>}
    {eventSearch&&events.isError&&<button type="button" onClick={()=>void events.refetch()}>Retry events</button>}
    {destinationSearch&&catalog.isError&&<button type="button" onClick={()=>void catalog.refetch()}>Retry Outzide</button>}
    {searching?<p role="status">Finding destinations…</p>:term.trim().length>0&&!outz.length&&!eventList.length&&<p>{home || scope==="events" ? "No matching event. Try another name." : scope==="outzide" ? "No matching destination. Try another name." : "No event or Outzide match. Try another name."}</p>}
    {!scope&&eventList.length>0&&<h3>Events</h3>}
    {eventList.map(e=><button type="button" className="rz-result" key={e.id+"-"+e.dateStart} onClick={()=>select({eventId:e.id,title:e.title,occurrence:e.dateStart,kind:home?"home":"carpool",intent})}>
      <strong>{e.title}</strong><small>{formatPacificDateTime(e.dateStart,{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})} · {e.venueName}</small>
    </button>)}
    {!scope&&outz.length>0&&<h3>Outzide</h3>}
    {outz.map(o=><button type="button" className="rz-result" key={o.id} onClick={()=>setPlace(o.id)}>{o.name}</button>)}
  </section>;
}

export type EventOffer = {
  area?: string | null; destination?: string | null; driver?: string; mine?: boolean;
  leaveBy?: number | null; eventStartsAt?: number | null; eventEndsAt?: number | null;
  myRequest?: number | null; declined?: boolean; friendsOnly?: boolean;
  id: number;
  eventId: number;
  occurrence: string;
  title: string;
  poster: string | null;
  remaining: number;
  kind: "home" | "afterz" | "carpool";
};
type SeatRequest = Pick<
  EventOffer,
  "id" | "eventId" | "occurrence" | "title" | "kind" | "poster"
> & { status: "pending" | "declined" };
export type RideSelection = Pick<EventOffer,"eventId"|"occurrence"|"title"|"kind"> & {intent?:Intent; rideId?:number};
// The preview and map share the same ride forms, permissions and private pickup state.
export type RideChoice = { intent: Intent; timing: Timing; home?: boolean; scope?: RideScope };
type RidePageProps = {
  launcher?: ComponentType<{ choice: RideChoice | null; choose: (choice: RideChoice | null) => void; openRide: (ride: RideSelection) => void }>;
  selection?: RideSelection;
  onSelectionClose?: () => void;
};
export function RidezPage(props: RidePageProps = {}) {
  const { user } = useAuth();
  return <RideBoard key={user?.id??"guest"} {...props}/>;
}
function RideBoard({ launcher: Launcher, selection, onSelectionClose }: RidePageProps) {
  const { user } = useAuth();
  const mine=useMyPickup(user?.id);
  const [choice,choose]=useState<RideChoice|null>(null);
  const [mapIntent,setIntent]=useState<Intent|null>(null);
  const [mapTiming,setTiming]=useState<Timing|null>(null);
  const intent=Launcher ? choice?.intent : mapIntent;
  const timing=Launcher ? choice?.timing : mapTiming;
  const [localSelection,setSelected]=useState<RideSelection|null>(null);
  const selected = selection ?? localSelection;
  const offerGuard=useRef<RideDraftGuard|null>(null);
  const closeRide=selection && onSelectionClose ? onSelectionClose : () => setSelected(null);
  const requests = useQuery<SeatRequest[]>({
    queryKey: ["/api/events/mine/ride-requests", user?.id],
    enabled: !!user,
    queryFn: () =>
      apiRequest("GET", "/api/events/mine/ride-requests").then((r) => r.json()),
    refetchInterval: 10000,
    gcTime: 0,
  });
  const offers = useQuery<EventOffer[]>({
    queryKey: ["/api/night/ride-waypoints", user?.id],
    enabled: !!user,
    queryFn: () =>
      apiRequest("GET", "/api/night/ride-waypoints").then((r) => r.json()),
    refetchInterval: 15000,
    gcTime: 0,
  });
  const offerCard = (o: EventOffer) => (
    <WideShortCard
      key={o.id}
      title={o.title}
      imageUrl={o.poster}
      meta={
        o.remaining + " " + (o.remaining === 1 ? "seat" : "seats") + " left"
      }
      onOpen={() => setSelected({...o,rideId:o.id,intent:o.mine?"offer":"need"})}
    />
  );
  const featured = useOutzideFeatured();
  const plans = useDrawerPlans();
  const [viewing, setViewing] = useState<OutzideCountdownItem | null>(null);
  const rides = useMemo(
    () =>
      upcomingOutzidePlans(
        (featured.data ?? []).filter((i) => i.kind === "carpool"),
        Date.now(),
      ),
    [featured.data],
  );
  const accepted = (plans.data?.upcoming ?? []).filter(
    (p) => p.plans?.carpools.length,
  );

  // The mobile Need tab already lists unclaimed rides grouped by occurrence.
  const showRouteList = !!Launcher && !choice?.home && choice?.intent !== "offer" &&
    (!choice?.scope || choice.scope === "events");
  const otherCarpools = (offers.data ?? []).filter(o => o.kind === "carpool" && (!showRouteList || o.mine));
  const detailOpen = !!selected || !!viewing;
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef<{ card: HTMLElement; scroll: number } | null>(null);
  useLayoutEffect(() => {
    if (!selection) return;
    const scroll = list.current?.closest<HTMLElement>(".md-scroll, .mobile-home__body");
    if (!scroll) return;
    scroll.scrollTop=0;
    scroll.querySelector<HTMLElement>("[data-ride-back]")?.focus({preventScroll:true});
  }, [selection?.eventId,selection?.occurrence]);
  useLayoutEffect(() => {
    const scroll = list.current?.closest<HTMLElement>(".md-scroll, .mobile-home__body");
    if (!scroll || !previous.current) return;
    if (detailOpen) {
      scroll.scrollTop = 0;
      scroll
        .querySelector<HTMLElement>("[data-ride-back]")
        ?.focus({ preventScroll: true });
    } else {
      scroll.scrollTop = previous.current.scroll;
      previous.current.card.focus({ preventScroll: true });
      previous.current = null;
    }
  }, [detailOpen]);

  return (
    <>
      {selected ? (
        <div className="md-stack">
          <button
            data-ride-back
            className="md-action"
            onClick={()=>offerGuard.current ? offerGuard.current(closeRide) : closeRide()}
          >
            Back to rides
          </button>
          <h3>{selected.title}</h3>
          <EventPlanning
            offerGuard={offerGuard}
            eventId={selected.eventId}
            occurrenceDate={selected.occurrence}
            section="rides"
            initialRideId={selected.rideId}
            initialIntent={selected.intent}
            initialDirection={
              selected.kind === "carpool" ? "arriving" : "departing"
            }
          />
        </div>
      ) : viewing ? (
        <RideDetails item={viewing} onDone={() => setViewing(null)} />
      ) : null}
      <div
        className="md-ridez"
        hidden={detailOpen}
        ref={list}
        onClickCapture={(e) => {
          const card = (e.target as HTMLElement).closest<HTMLElement>(
            ".md-wide-short,.rz-result,.ride-option",
          );
          const scroll = card?.closest<HTMLElement>(".md-scroll, .mobile-home__body");
          if (card && scroll)
            previous.current = { card, scroll: scroll.scrollTop };
        }}
      >
        <div className="rz-live">
          {Launcher ? <Launcher choice={choice} choose={choose} openRide={setSelected}/> : <>
          <div className="rz-pair" role="group" aria-label="Ride type">
            <button type="button" aria-pressed={intent==="need"} onClick={()=>{if(intent!=="need"){setIntent("need");setTiming(null)}}}><MapPin size={20} aria-hidden/>I need a ride</button>
            <button type="button" aria-pressed={intent==="offer"} onClick={()=>{if(intent!=="offer"){setIntent("offer");setTiming(null)}}}><Car size={20} aria-hidden/>I’m offering a ride</button>
          </div>
          {intent&&<div className="rz-pair" role="group" aria-label="When">
            <button type="button" aria-pressed={timing==="now"} onClick={()=>setTiming("now")}><Zap size={18} aria-hidden/>Now</button>
            <button type="button" aria-pressed={timing==="later"} onClick={()=>setTiming("later")}><Clock size={18} aria-hidden/>Later</button>
          </div>}
          </>}

          {intent&&timing&&<StartRide key={intent+timing+(choice?.home?"home":"")+(choice?.scope??"")} home={choice?.home} scope={choice?.scope} intent={intent} timing={timing} select={setSelected} pickupReady={mine.isSuccess&&!mine.data.needs.some(n=>n.eventId===null)}/>}
          {intent&&timing&&choice?.scope!=="outzide"&&<RideMatchControls intent={intent} key={intent}/>}
          {user&&!detailOpen&&<MyResponses account={user.id}/>}
          {user && !detailOpen && <RidePickups/>}
          {user&&<MyPickup mine={mine}/>}
        </div>
        <div className="md-ridez__panels">
          {(!Launcher || rides.length>0 || featured.isError || otherCarpools.length>0) && <section aria-label="Going">
            <h3>GOING</h3>
            {featured.isPending && (
              <p className="md-status" role="status">
                Loading rides…
              </p>
            )}
            {featured.isError && (
              <button type="button" className="md-tile" onClick={()=>void featured.refetch()}>Retry destination rides</button>
            )}
            {featured.isSuccess &&
              (!user || offers.isSuccess) &&
              !offers.data?.some((o) => o.kind === "carpool") &&
              !rides.length && (
                <p className="md-status">No rides offered right now.</p>
              )}
            {otherCarpools.map(offerCard)}
            {rides.map((item) => (
              <RideCard key={item.id} item={item} onView={setViewing} />
            ))}
          </section>}
          {!!offers.data?.some(o=>o.kind!=="carpool")&&<section aria-label="Departing">
            <h3>DEPARTING</h3>
            {(offers.data ?? [])
              .filter((o) => o.kind !== "carpool")
              .map(offerCard)}
          </section>}
        </div>
        {!!requests.data?.length && (
          <section aria-label="Seat requests">
            <h3>SEAT REQUESTS</h3>
            {requests.data.map((r) => (
              <WideShortCard
                key={r.id}
                title={r.title}
                imageUrl={r.poster}
                meta={
                  r.status === "declined"
                    ? "Seat request declined"
                    : "Seat requested"
                }
                onOpen={() => setSelected({...r,rideId:r.id,intent:"need"})}
              />
            ))}
          </section>
        )}
        {(requests.isError || (!showRouteList && offers.isError)) && (
          <button type="button" className="md-tile" onClick={()=>{
            if (!showRouteList && offers.isError) void offers.refetch();
            if (requests.isError) void requests.refetch();
          }}>{showRouteList ? "Retry seat requests" : "Retry event rides"}</button>
        )}
        {!!accepted.length && (
          <section aria-label="Your rides">
            <h3>YOUR RIDES</h3>
            {accepted.map((p, i) => (
              <button type="button" className="md-tile" key={i} onClick={()=>setSelected({title:p.event.title,eventId:p.event.id,occurrence:p.event.dateStart,kind:p.plans?.carpools[0]?.direction==="Departing"?"home":"carpool",intent:p.plans?.carpools[0]?.role==="driver"?"offer":"need"})}>
                {p.plans?.carpools.some((r) => r.role === "driver")
                  ? "DRIVING"
                  : "SEAT CONFIRMED"}{" "}
                · {p.event.title}
              </button>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
