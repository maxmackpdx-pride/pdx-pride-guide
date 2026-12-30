import {useBuddyHeart} from "@/components/outz/BuddySheet";
import { MapShortcut } from "@/components/demo-b/WorldMap";
import { lazy, Suspense, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Map as MapIcon, Mountain } from "lucide-react";
import { Link } from "wouter";
import { useHistoryState } from "wouter/use-browser-location";
import { outzPlacesWithCatalog, type OutzBrowseCatalogRow, type OutzSnapshot } from "@shared/outz";
import { builderHref } from "./builders";
import AuthModal from "@/components/AuthModal";
import { CardHeartButton } from "@/components/CardHeartButton";
import BuddyPreferenceSelect from "@/components/outz/BuddyPreferenceSelect";
import type { BuddyPreference, OutzCounts } from "@shared/outzBuddy";
import type { DestinationSection } from "@/components/outz/MapDestinationCommunity";
import { useAuth } from "@/context/AuthContext";
import { useHearts } from "@/hooks/useHearts";
import { apiRequest } from "@/lib/queryClient";
import { Art, Retry, SearchBox, Tabs, type RoomProps } from "./DiscoverCommon";

const DestinationCard = lazy(() => import("@/pages/OutzidePlacesPage").then(module => ({default:module.DestinationCardById})));
type Photo = { src: string; variants?: {src: string; width: number}[]; author?: string; license?: string;
  licenseUrl?: string; sourceUrl?: string; modifications?: string };
type CatalogRow = OutzBrowseCatalogRow & { region?: string; photo?: Photo; art?: string };
const activities: Record<string,string> = {
  trail:"Trails", beach:"Beaches", spring:"Hot springs", camp:"Campgrounds", stay:"Overnight stays",
  dayuse:"Day use", winter:"Snow sports", fishing:"Fishing", boating:"Boating", atv:"ATV / OHV",
};
const kinds: Record<string,string> = {
  trailhead:"trail", campground:"camp", coastcamp:"camp", watercamp:"camp", "outdoor-stay":"stay", "camp-hike":"trail",
};
export function destination(id: string, tab: DestinationSection) {
  const params = new URLSearchParams({ item:id });
  if (tab !== "Conditions") params.set("tab", tab);
  return "/outzide?" + params.toString();
}
function picture(photo?: Photo) {
  const path = photo?.variants?.find(v => v.width === 640)?.src || photo?.src;
  if (path) return path.startsWith("/") ? path : "/outzide-map/" + path;
}
type Spot = { id: string; name: string; label: string; area: string; photo?: Photo; kind: string };
function Spotlight({ spots, view }: {spots: Spot[]; view:(id:string,trigger:HTMLElement)=>void}) {
  const [selected, setSelected] = useState("");
  const active = spots.find(x => x.id === selected) ?? spots[Math.min(2, spots.length-1)];
  return <div className="bdis-strips" role="group" aria-label="Featured destinations">
    {spots.map((spot,i) => {
      const open = active === spot;
      return <button key={spot.id} className={open ? "bdis-open" : undefined} type="button"
        aria-expanded={open} aria-label={(open ? "View " : "Preview ") + spot.name}
        onKeyDown={event => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const next = (i + (event.key === "ArrowUp" ? -1 : 1) + spots.length) % spots.length;
          setSelected(spots[next].id);
          event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus({preventScroll:true});
        }}
        onClick={event => open ? view(spot.id,event.currentTarget) : setSelected(spot.id)}>
        <Art src={picture(spot.photo)} />
        {open ? <span><small>{spot.label}</small><strong>{spot.name}</strong>View destination <ArrowUpRight size={15}/></span> :
          <span>{String(i+1).padStart(2,"0")}</span>}
      </button>;
    })}
  </div>;
}

function Credits({ rows }: {rows: Spot[]}) {
  const photos = rows.filter(row => row.photo?.author && row.photo.sourceUrl);
  if (!photos.length) return null;
  return <details className="bdis-credits"><summary>Image credits</summary>
    {photos.map(({id, name, photo}) => <p key={id}>
      <a href={photo?.sourceUrl} target="_blank" rel="noopener noreferrer">{name} · {photo?.author}</a>{" "}
      <a href={photo?.licenseUrl} target="_blank" rel="noopener noreferrer">{photo?.license}</a> {photo?.modifications}
    </p>)}
  </details>;
}

export function useDestinations() {
  const snapshot = useQuery<{data:OutzSnapshot}>({queryKey:["/api/outz"]});
  const catalog = useQuery<{places:CatalogRow[]}>({
    queryKey:["/outzide-map/places.json"],
    queryFn:() => apiRequest("GET","/outzide-map/places.json").then(r => r.json()), staleTime:300_000,
  });
  const source = catalog.data?.places ?? [];
  const meta = new Map(source.map(p => [p.id, p]));
  const rows = outzPlacesWithCatalog(snapshot.data?.data, source).map(place => {
    const row = meta.get(place.id);
    const type = row?.kind || place.kind;
    const kind = kinds[type] || type;
    return { id: place.id, name: place.name, area: row?.region || place.sourceName, photo: row?.photo, art:row?.art,
      kind, label: activities[kind] || "Outdoors", detail: place.detail };
  });
  return { catalog, snapshot, rows };
}

export default function DiscoverOutzide({ params }: RoomProps) {
  "use memo";
  const { user } = useAuth();
  const cache = useQueryClient();
  const [auth, setAuth] = useState(false);
  const state = useHistoryState<{outzOverlay?:string} | null>();
  const [overlay,setOverlay] = useState<{id:string; tab:DestinationSection; token:string} | null>(null);
  const card = overlay && state?.outzOverlay === overlay.token ? overlay : null;
  const trigger = useRef<HTMLElement | null>(null);
  const listTop = useRef(0);
  // Preserve the destination list across lazy mount and modal focus changes.
  useLayoutEffect(() => {
    const list = trigger.current?.closest<HTMLElement>(".mobile-home__body");
    if (!card || !list) return;
    const top = listTop.current;
    const previous = list.style.overflowAnchor;
    list.style.overflowAnchor = "none";
    const restore = () => {
      if (list.isConnected && list.scrollTop !== top) list.scrollTop = top;
    };
    list.addEventListener("scroll",restore,{passive:true});
    return () => {
      list.removeEventListener("scroll",restore);
      list.style.overflowAnchor = previous;
      restore();
    };
  },[card]);
  useLayoutEffect(() => {
    if (!card && trigger.current) {
      if (trigger.current.isConnected) trigger.current.focus({preventScroll:true});
      trigger.current = null;
    }
  },[card]);
  function open(id:string, node:HTMLElement, tab:DestinationSection = "Conditions") {
    listTop.current = node.closest<HTMLElement>(".mobile-home__body")?.scrollTop ?? 0;
    trigger.current = node;
    const token = crypto.randomUUID();
    window.history.pushState({...window.history.state, outzOverlay:token}, "", window.location.href);
    setOverlay({id,tab,token});
  }
  function selectCard(event:MouseEvent<HTMLAnchorElement>, id:string, tab:DestinationSection) {
    if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.button !== 0) return;
    event.preventDefault();
    open(id,event.currentTarget,tab);
  }
  const initialTab = params.get("tab");
  const initialKind = params.get("sub");
  const [tab, setTab] = useState<string>(initialTab === "mates" || initialTab === "saved" ? initialTab : "browse");
  const [kind, setKind] = useState(initialKind && Object.hasOwn(activities, initialKind) ? initialKind : "");
  const [sort, setSort] = useState("catalog");
  const [buddyFilter, setBuddyFilter] = useState<BuddyPreference | null>(null);
  const preference = tab === "mates" ? buddyFilter : null;
  const [search, setSearch] = useState(params.get("q") || "");
  const [allDestinations, setAllDestinations] = useState(false);
  const [limit, setLimit] = useState(12);
  const { catalog, snapshot, rows: places } = useDestinations();
  const counts = useQuery<OutzCounts>({
    queryKey:["/api/outz/board/counts",user?.id],
    queryFn: () => apiRequest("GET","/api/outz/board/counts").then(response => response.json()),
    staleTime:15_000, retry:false,
  });
  const byPlace = new Map((counts.data?.items || []).map(item => [item.placeId,item]));
  const hearts = useHearts();
  const saved = new Set((hearts.data || []).filter(h => h.kind === "outz").map(h => h.ref));
  const follow = useMutation({
    mutationFn: ({id, remove}: {id:string; remove:boolean}) =>
      apiRequest(remove ? "DELETE" : "POST", "/api/outz/follow", {placeId:id}),
    onSuccess: async () => {
      await Promise.all(["/api/hearts","/api/outz/follow","/api/outz/upcoming","/api/card-notifications","/api/hub/feed","/api/outz/board/counts"]
        .map(path => cache.invalidateQueries({queryKey:[path]})));
    },
  });
  const buddy=useBuddyHeart(user?.id,(id,remove)=>follow.mutateAsync({id,remove}));
  const term = search.trim().toLowerCase();
  const showActive = tab === "mates" && counts.isSuccess && !allDestinations;
  const rows = places.filter(row => (!kind || row.kind === kind) && (tab !== "saved" || saved.has(row.id)) &&
    (!showActive || (byPlace.get(row.id)?.buddy ?? 0) > 0) && (!preference || byPlace.get(row.id)?.preferences?.[preference]) &&
    [row.name,row.area,row.label,row.detail].join(" ").toLowerCase().includes(term));
  if (sort === "az") rows.sort((a,b) => a.name.localeCompare(b.name));
  if (sort === "active") rows.sort((a,b) => (byPlace.get(b.id)?.total || 0) - (byPlace.get(a.id)?.total || 0));
  if (sort === "catalog" && tab === "mates") rows.sort((a,b) => (byPlace.get(b.id)?.buddy || 0) - (byPlace.get(a.id)?.buddy || 0));
  const visible = rows.slice(0, limit);
  const picks = !kind && !term && tab === "browse" && sort === "catalog" ?
    visible.filter(p => p.photo?.src).slice(0,5) : [];
  const target = tab === "mates" ? "Buddy Finder" : "Conditions";
  const waiting = catalog.isPending || (tab === "saved" && user && hearts.isPending) || (preference && counts.isPending);
  return <>
    {buddy.sheet}
    <Tabs label="Outzide" value={tab} items={[["browse","Discover"],["mates","Trail Mate"],["saved",user && saved.size ? "Saved · " + saved.size : "Saved"]]}
      select={next => {setTab(next);setAllDestinations(false);setLimit(12);}} />
    <div className="bdis-tools">
      <h2>{tab === "mates" ? "Trail Mate" : tab === "saved" ? "Your trail list" : "Get out there."}</h2>
      <MapShortcut room="outzide"><MapIcon size={17} /> Map</MapShortcut>
    </div>
    {tab === "saved" && !user ? <button className="bdis-more" type="button" onClick={() => setAuth(true)}>Sign in to see saved spots</button> : <>
      {tab === "mates" ? <details className="bdis-join" open>
          <summary>How Trail Mate works</summary>
          <p>Pick a destination to see Buddy Finder posts or write your own. Check in with your profile to open the destination chat.</p>
        </details> :
        <div className="bdis-tools bdis-plan">
          <p>Find a trail, a ride or someone to go with.</p>
          <Link href={builderHref("outzide")}>Plan a trip</Link>
        </div>}
      <SearchBox label="Search spots or trails" value={search} onChange={value => {setSearch(value);setLimit(12);}} />
      <div className="bdis-filters">
        <select aria-label="Activity" value={kind} onChange={event => {setKind(event.target.value);setLimit(12);}}>
          <option value="">All activities</option>
          {Object.entries(activities).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="Sort destinations" value={sort} onChange={event => {setSort(event.target.value);setLimit(12);}}>
          <option value="catalog">{tab === "mates" && counts.isSuccess ? "Trail Mate posts" : "Featured"}</option>
          {(counts.isSuccess || sort === "active") && <option value="active">Most posts</option>}<option value="az">Name A–Z</option>
        </select>
      </div>
      {tab === "mates" && <BuddyPreferenceSelect filter value={buddyFilter} onChange={value => {
        setBuddyFilter(value);
        setLimit(12);
      }} />}
      {counts.isError && <Retry retry={() => void counts.refetch()}>Save and Buddy counts unavailable.</Retry>}
      {catalog.isError && <Retry retry={() => void catalog.refetch()}>Destination catalog unavailable.</Retry>}
      {snapshot.isError && <Retry retry={() => void snapshot.refetch()}>Destination updates unavailable.</Retry>}
      {hearts.isError && user && <Retry retry={() => void hearts.refetch()}>Your saved spots couldn’t load.</Retry>}
      {picks.length > 1 && <Spotlight spots={picks} view={open}/>}
      {waiting ? <p role="status">Loading destinations…</p> :
        <p role="status">{rows.length ? `${rows.length} ${rows.length === 1 ? "destination" : "destinations"}` :
        tab === "saved" && !saved.size ? "Heart a destination to keep it here." : "No destinations match your filters."}</p>}
      {!waiting && !rows.length && <button className="bdis-more" type="button" onClick={() => {
        setSearch("");setKind("");setSort("catalog");setBuddyFilter(null);setTab("browse");setLimit(12);
      }}>Reset filters</button>}
      <div className="bdis-grid">{visible.map(spot =>
        <article className="bdis-place" key={spot.id}>
          <Link href={destination(spot.id,target)} onClick={event => selectCard(event,spot.id,target)}>
            <span className="bdis-landscape"><Mountain size={42} aria-hidden /><Art src={picture(spot.photo) || (spot.art ? "/outzide-map/" + spot.art : undefined)} /></span>
            <small>{spot.label}</small><strong>{spot.name}</strong><span>{spot.area}</span>
          </Link>
          <div className="bdis-post-links">
            <button type="button" onClick={event => open(spot.id,event.currentTarget,tab === "mates" ? "Your Trip" : "Buddy Finder")}>
              {tab === "mates" ? "Check in" : "Buddies" + (byPlace.get(spot.id)?.buddy ? " · " + byPlace.get(spot.id)?.buddy : "")}
            </button>
            <button type="button" onClick={event => open(spot.id,event.currentTarget,"Carpool")}>
              Rides{byPlace.get(spot.id)?.carpool ? " · " + byPlace.get(spot.id)?.carpool : ""}
            </button>
          </div>
          {!!byPlace.get(spot.id)?.mizzed && <div className="bdis-post-links">
            <button type="button" onClick={event => open(spot.id,event.currentTarget,"Mizzed")}>
              Mizzed · {byPlace.get(spot.id)?.mizzed}
            </button>
          </div>}
          {counts.data?.saved && <span className="outz-saved-count">{counts.data.saved[spot.id] ?? 0} saved</span>}
          <CardHeartButton active={saved.has(spot.id)} aria-label={(saved.has(spot.id) ? "Edit save for " : "Save ") + spot.name}
            disabled={follow.isPending || (!!user && !hearts.isSuccess)}
            onClick={() => user ? buddy.open(spot.id,spot.name,saved.has(spot.id)) : setAuth(true)} />
          {follow.isError && follow.variables.id === spot.id &&
            <Retry retry={() => follow.mutate(follow.variables)}>Couldn’t update save.</Retry>}
        </article>)}</div>
      {tab === "mates" && !allDestinations && counts.isSuccess && <button type="button" className="bdis-more" onClick={() => {setAllDestinations(true);setLimit(12);}}>See all destinations</button>}
      {rows.length > limit && <button type="button" className="bdis-more" onClick={() => setLimit(n => n+12)}>More destinations</button>}
      <Credits rows={visible}/>
    </>}
    {card && <Suspense fallback={<p className="sr-only" role="status">Opening destination…</p>}>
      <DestinationCard placeId={card.id} initial={card.tab} initialBuddyFilter={card.tab === "Buddy Finder" ? preference : null} onClose={() => { if (window.history.state?.outzOverlay === card.token) window.history.back(); }} />
    </Suspense>}
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </>;
}
