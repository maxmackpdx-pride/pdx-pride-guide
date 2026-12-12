import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Map as MapIcon, Mountain } from "lucide-react";
import { Link, useLocation } from "wouter";
import { outzPlacesWithCatalog, type OutzBrowseCatalogRow, type OutzSnapshot } from "@shared/outz";
import AuthModal from "@/components/AuthModal";
import { CardHeartButton } from "@/components/CardHeartButton";
import type { DestinationSection } from "@/components/outz/MapDestinationCommunity";
import { useAuth } from "@/context/AuthContext";
import { useHearts } from "@/hooks/useHearts";
import { apiRequest } from "@/lib/queryClient";
import { Art, Retry, SearchBox, Tabs, type RoomProps } from "./DiscoverCommon";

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
function destination(id: string, tab: DestinationSection) {
  const params = new URLSearchParams({ item:id });
  if (tab !== "Conditions") params.set("tab", tab);
  return "/outzide?" + params.toString();
}
function picture(photo?: Photo) {
  const path = photo?.variants?.find(v => v.width === 640)?.src || photo?.src;
  if (path) return path.startsWith("/") ? path : "/outzide-map/" + path;
}
type Spot = { id: string; name: string; label: string; area: string; photo?: Photo; kind: string };
function Spotlight({ spots }: {spots: Spot[]}) {
  const [, navigate] = useLocation();
  const [selected, setSelected] = useState("");
  const active = spots.find(x => x.id === selected) ?? spots[Math.min(2, spots.length-1)];
  return <div className="bdis-strips" role="group" aria-label="Featured destinations">
    {spots.map((spot,i) => {
      const open = active === spot;
      return <button key={spot.id} className={open ? "bdis-open" : undefined} type="button"
        aria-expanded={open} aria-label={(open ? "View " : "Preview ") + spot.name}
        onClick={() => open ? navigate(destination(spot.id,"Conditions")) : setSelected(spot.id)}>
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

export default function DiscoverOutzide({ params }: RoomProps) {
  "use memo";
  const { user } = useAuth();
  const cache = useQueryClient();
  const [auth, setAuth] = useState(false);
  const initialTab = params.get("tab");
  const initialKind = params.get("sub");
  const [tab, setTab] = useState<string>(initialTab === "mates" || initialTab === "saved" ? initialTab : "browse");
  const [kind, setKind] = useState(initialKind && Object.hasOwn(activities, initialKind) ? initialKind : "");
  const [sort, setSort] = useState("catalog");
  const [search, setSearch] = useState(params.get("q") || "");
  const [limit, setLimit] = useState(12);
  const [planning, setPlanning] = useState(false);
  const snapshot = useQuery<{data:OutzSnapshot}>({queryKey:["/api/outz"]});
  const catalog = useQuery<{places:CatalogRow[]}>({
    queryKey:["/outzide-map/places.json"],
    queryFn:() => apiRequest("GET","/outzide-map/places.json").then(r => r.json()), staleTime:300_000,
  });
  const hearts = useHearts();
  const saved = new Set((hearts.data || []).filter(h => h.kind === "outz").map(h => h.ref));
  const follow = useMutation({
    mutationFn: ({id, remove}: {id:string; remove:boolean}) =>
      apiRequest(remove ? "DELETE" : "POST", "/api/outz/follow", {placeId:id}),
    onSuccess: async () => {
      await Promise.all(["/api/hearts","/api/outz/follow","/api/outz/upcoming","/api/card-notifications","/api/hub/feed"]
        .map(path => cache.invalidateQueries({queryKey:[path]})));
    },
  });
  const source = catalog.data?.places ?? [];
  const meta = new Map(source.map(p => [p.id, p]));
  const term = search.trim().toLowerCase();
  const rows = outzPlacesWithCatalog(snapshot.data?.data, source).map(place => {
    const row = meta.get(place.id);
    const type = row?.kind || place.kind;
    const kind = kinds[type] || type;
    return { id: place.id, name: place.name, area: row?.region || place.sourceName, photo: row?.photo,
      kind, label: activities[kind] || "Outdoors", detail: place.detail };
  }).filter(row => (!kind || row.kind === kind) && (tab !== "saved" || saved.has(row.id)) &&
    [row.name,row.area,row.label,row.detail].join(" ").toLowerCase().includes(term));
  if (sort === "az") rows.sort((a,b) => a.name.localeCompare(b.name));
  const visible = rows.slice(0, limit);
  const picks = !kind && !term && tab === "browse" && !planning && sort === "catalog" ?
    visible.filter(p => p.photo?.src).slice(0,5) : [];
  const target = tab === "mates" ? "Buddy Finder" : planning ? "Your Trip" : "Conditions";
  const waiting = catalog.isPending || (tab === "saved" && user && hearts.isPending);
  return <>
    <Tabs label="Outzide" value={tab} items={[["browse","Discover"],["mates","Trail Mate"],["saved","Saved"]]}
      select={next => {setTab(next);setPlanning(false);setLimit(12);}} />
    <div className="bdis-tools">
      <h2>{tab === "mates" ? "Trail Mate" : tab === "saved" ? "Your trail list" : "Get out there."}</h2>
      <Link href="/outzide"><MapIcon size={17} /> Map</Link>
    </div>
    {tab === "saved" && !user ? <button className="bdis-more" type="button" onClick={() => setAuth(true)}>Sign in to see saved spots</button> : <>
      {tab === "mates" ? <p>Pick a destination to open Buddy Finder and see who else wants to go.</p> :
        <div className="bdis-tools bdis-plan">
          <p>{planning ? "Choose a destination to open Your Trip." : "Find a trail, a ride or someone to go with."}</p>
          <button type="button" aria-pressed={planning} onClick={() => setPlanning(!planning)}>{planning ? "Cancel" : "Plan a trip"}</button>
        </div>}
      <SearchBox label="Search spots or trails" value={search} onChange={value => {setSearch(value);setLimit(12);}} />
      <div className="bdis-filters">
        <select aria-label="Activity" value={kind} onChange={event => {setKind(event.target.value);setLimit(12);}}>
          <option value="">All activities</option>
          {Object.entries(activities).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="Sort destinations" value={sort} onChange={event => {setSort(event.target.value);setLimit(12);}}>
          <option value="catalog">Directory order</option><option value="az">Name A–Z</option>
        </select>
      </div>
      {catalog.isError && <Retry retry={() => void catalog.refetch()}>Destination catalog unavailable.</Retry>}
      {snapshot.isError && <Retry retry={() => void snapshot.refetch()}>Destination updates unavailable.</Retry>}
      {hearts.isError && user && <Retry retry={() => void hearts.refetch()}>Your saved spots couldn’t load.</Retry>}
      {picks.length > 1 && <Spotlight spots={picks}/>}
      {waiting ? <p role="status">Loading destinations…</p> :
        <p role="status">{rows.length ? `${rows.length} ${rows.length === 1 ? "destination" : "destinations"}` :
        tab === "saved" && !saved.size ? "Heart a destination to keep it here." : "No destinations match your filters."}</p>}
      <div className="bdis-grid">{visible.map(spot =>
        <article className="bdis-place" key={spot.id}>
          <Link href={destination(spot.id,target)}>
            <span className="bdis-landscape"><Mountain size={42} aria-hidden /><Art src={picture(spot.photo)} /></span>
            <small>{spot.label}</small><strong>{spot.name}</strong><span>{spot.area}</span>
          </Link>
          <CardHeartButton active={saved.has(spot.id)} aria-label={(saved.has(spot.id) ? "Unsave " : "Save ") + spot.name}
            disabled={follow.isPending || (!!user && !hearts.isSuccess)}
            onClick={() => user ? follow.mutate({id:spot.id, remove:saved.has(spot.id)}) : setAuth(true)} />
          {follow.isError && follow.variables.id === spot.id &&
            <Retry retry={() => follow.mutate({id:spot.id,remove:saved.has(spot.id)})}>Couldn’t update save.</Retry>}
        </article>)}</div>
      {rows.length > limit && <button type="button" className="bdis-more" onClick={() => setLimit(n => n+12)}>More destinations</button>}
      <Credits rows={visible}/>
    </>}
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </>;
}
