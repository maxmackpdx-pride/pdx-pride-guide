import { MapShortcut } from "@/components/demo-b/WorldMap";
import {ActiveDrawer} from "@/components/home/DrawerHistory";
import {useContext, useEffect, useLayoutEffect, useRef, useState} from "react";
import {PlacezMapFilter} from "@/components/demo-b/sharedMapWorld";
import {useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {Coffee, Compass, Heart, Plus, Search, SlidersHorizontal, Star, Utensils, Wine, X} from "lucide-react";
import {Link, useLocation, useSearch} from "wouter";
import {closeDrawerDestination} from "@/lib/drawerRoutes";
import {directoryResourcePath} from "@/lib/directoryResources";
import {directoryBrowseHref, directorySelection} from "./directoryEntry";
import {placePath} from "@shared/placeSlug";
import type {CommunitySummary} from "@shared/community";
import AuthModal from "@/components/AuthModal";
import PlaceModal from "@/components/PlaceModal";
import PlacezBoardFeed from "@/components/places/PlacezBoardFeed";
import {useAuth} from "@/context/AuthContext";
import {useToast} from "@/hooks/use-toast";
import {apiRequest} from "@/lib/queryClient";
import type {Business} from "@/pages/Directory";
import {DIRECTORY_TYPE_LABELS} from "@shared/directoryTheme";
import {accent, categories, defaultFilters, discoveryListing, findListings, initialFilters, matchingListings, visiblePlace,
  type Category, type DiscoveryFilters, type Listing} from "./discoveryListing";
import {PlaceArt, PlaceDetail, PlaceShare, PlaceStatus, SavePlace} from "./DiscoveryPlace";
import {pacificTime} from "./placezDiscovery";
import {usePlacezClock} from "./usePlacezClock";
import {requestPlacezPage} from "./nativeModel";
import {builderHref} from "../demo-b/builders";
import DinnerFilters from "./DinnerFilters";
import {filterDinner,dinnerSummary,dinnerDistance,type Dinner} from "./dinner";
import {PlaceRecovery} from "./PlaceRecovery";
import "./DiscoveryDirectory.css";
import "./PlacezV9.css";

// The drawer retains its original surface on Back. Give the detail surface
// the same search context without putting plans or position in the URL.
type SearchContext = {
  viewer?: number; target:number; filters:DiscoveryFilters; dinner:Dinner|null; size:"wide"|"small";
};
const handoffs = new Map<string,SearchContext>();
const pageSize = 12;
const tabs = Object.keys(categories) as Category[];
const moods = [
  {id: "coffee", title: "Coffee & conversation", label: "Coffee", Icon: Coffee, category: "cafes"},
  {id: "eat", title: "Something good to eat", label: "Food", Icon: Utensils, category: "food"},
  {id: "night", title: "A night out", label: "Night out", Icon: Wine, category: "bars"},
  {id: "different", title: "Something different", label: "Explore", Icon: Compass, category: "culture"},
] as const;
const sorts = [["discover", "Mix"], ["open", "Open first"], ["az", "A to Z"], ["saved", "Saved"]];

function DirectoryFilters({items, filters, change}: {
  items: Listing[];
  filters: DiscoveryFilters;
  change: (patch: Partial<DiscoveryFilters>) => void;
}) {
  "use memo";
  const [expanded, setExpanded] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const areas = new Map<string, number>();
  for (const {area} of matchingListings(items, {...filters, area: ""})) {
    if (area) areas.set(area, (areas.get(area) || 0) + 1);
  }
  if (filters.area && !areas.has(filters.area)) areas.set(filters.area, 0);
  const selectedMood = moods.find(mood => mood.id === filters.mood);
  const chips = [
    {label: selectedMood?.title, patch: {mood: ""}},
    {label: filters.type && DIRECTORY_TYPE_LABELS[filters.type], patch: {type: ""}},
    {label: filters.owned && "Queer-owned", patch: {owned: false}},
    {label: filters.area, patch: {area: ""}},
    {label: filters.open && "Open now", patch: {open: false}},
  ].filter(chip => chip.label);
  return <>
    <div className="pzr-query" role="search">
      <div className="pzr-search">
        <Search size={19} aria-hidden="true"/>
        <input type="search" ref={search} id="pzSearch" aria-label="Search PlaceZ" placeholder="Search by name, vibe or area"
          value={filters.query} onChange={e => change({query: e.target.value})} onKeyDown={e => {
              if (e.key === "Escape" && filters.query) {
                e.preventDefault();
                e.stopPropagation();
                change({query: ""});
              }
              if (e.key === "Enter") e.currentTarget.blur();
            }}/>
        {filters.query && <button type="button" className="pzr-search-x" aria-label="Clear search"
          onClick={() => {change({query: ""}); search.current?.focus();}}><X size={18}/></button>}
      </div>
      <button type="button" id="pzrFilter" aria-label="Filters" aria-controls="pzrOptions" aria-expanded={expanded}
        className={chips.length || filters.sort !== "discover" ? "on" : ""} onClick={() => setExpanded(!expanded)}>
        <SlidersHorizontal aria-hidden="true"/>
      </button>
    </div>
    <div id="pzrOptions" hidden={!expanded}>
      <div className="pzr-moods" role="group" aria-label="What are you in the mood for?">
        {moods.map(({id, label, title, Icon, category}) =>
          <button type="button" key={id} data-pzr-mood={id} aria-label={title} style={accent(category)}
            aria-pressed={filters.mood === id} className={"pzr-mood" + (filters.mood === id ? " on" : "")}
            onClick={() => change({mood: filters.mood === id ? "" : id})}>
            <Icon className="pzr-mood-ic" aria-hidden="true"/><span className="pzr-mood-t">{label}</span>
          </button>)}
      </div>
      <div className="pzr-checks">
        <button type="button" className="pzr-toggle" id="pzrOpenNow" aria-pressed={filters.open}
          onClick={() => change({open: !filters.open})}><i/>Open now</button>
        <button type="button" className="pzr-toggle" id="pzrOwned" aria-pressed={filters.owned}
          onClick={() => change({owned: !filters.owned})}><i/>Queer-owned</button>
      </div>
      <select id="pzrArea" aria-label="Neighborhood" value={filters.area} onChange={e => change({area: e.target.value})}>
        <option value="">All neighborhoods</option>
        {Array.from(areas).sort(([a], [b]) => a.localeCompare(b)).map(([area, count]) =>
          <option key={area} value={area}>{area} ({count})</option>)}
      </select>
      <div className="pzr-sort" role="group" aria-label="Sort places">
        <span className="pzr-sort-l">Sort</span>
        {sorts.map(([id, label]) => <button type="button" key={id} data-pzr-sort={id} aria-pressed={id === filters.sort}
          title={id === "saved" ? "Most saved" : label} onClick={() => change({sort: id})}>{label}</button>)}
      </div>
    </div>
    {!!chips.length && <div className="pzr-active" id="pzrActive">
      {chips.map(({label, patch}) => <button type="button" className="pzr-chip" key={Object.keys(patch)[0]}
        aria-label={"Remove filter " + label} onClick={() => change(patch)}>{label}<X size={14}/></button>)}
      {chips.length > 1 && <button type="button" className="pzr-clear-all" onClick={() => change(defaultFilters)}>Clear all</button>}
    </div>}
  </>;
}

export default function DiscoveryDirectory({initialType}: {initialType: string}) {
  "use memo";
  const {user} = useAuth();
  const {toast} = useToast();
  const clock = usePlacezClock();
  const client = useQueryClient();
  const [path, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const activeId = directorySelection(path, params);
  const current = useContext(ActiveDrawer);
  const opener = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!current || activeId != null || !opener.current) return;
    const button = opener.current;
    opener.current = null;
    if (button.isConnected) button.focus({preventScroll:true});
  },[activeId,current]);
  const [source] = useState(()=>crypto.randomUUID());
  useLayoutEffect(()=>()=>{handoffs.delete(source);},[source]);
  const [handoff] = useState(()=>{
    const entry=handoffs.get(window.history.state?.placeSearch);
    return entry && entry.viewer===user?.id && entry.target===activeId ? entry : null;
  });
  const [filters, setFilters] = useState(() => handoff?.filters ?? ({
    ...initialFilters(initialType || params.get("type") || ""), query: params.get("q") || "",
  }));
  const [dinner,setDinner] = useState<Dinner|null>(handoff?.dinner ?? null);
  const [size, setSize] = useState<"wide" | "small">(handoff?.size ?? "wide");
  const [limit, setLimit] = useState(pageSize);
  const [expanded, setExpanded] = useState(false);
  const [auth, setAuth] = useState(false);
  const [view, setView] = useState<"discover" | "posts">("discover");
  const tabBar = useRef<HTMLDivElement>(null);
  const key = ["/api/directory", "browse", user?.id];
  const result = useQuery<Business[]>({
    queryKey: key, staleTime: 60000, refetchOnMount: "always",
    queryFn: async () => {
      const rows = await (await apiRequest("GET", "/api/directory")).json();
      if (!Array.isArray(rows)) throw Error("Directory unavailable");
      return rows.filter(visiblePlace);
    },
  });
  const time = pacificTime(clock);
  const items = (result.data || []).filter(visiblePlace).map(place => discoveryListing(place, time));
  const saved = items.filter(item => item.place.isFollowing).length;
  const candidates = findListings(items, filters, clock);
  const shown = filterDinner(candidates,items,dinner);
  const summary = dinner ? dinnerSummary(dinner,items) : "";
  const setMapFilter = useContext(PlacezMapFilter);
  const mappedIds = shown.map(item => item.place.id).sort((a,b) => a-b).join(",");
  useLayoutEffect(() => {
    if (result.isSuccess) setMapFilter?.(new Set(mappedIds ? mappedIds.split(",") : []));
  }, [mappedIds,result.isSuccess,setMapFilter]);
  useLayoutEffect(() => () => setMapFilter?.(null), [setMapFilter]);
  const selected = items.find(item => item.place.id === activeId);
  const detail = useQuery<Business | null>({
    queryKey: ["/api/directory", activeId, user?.id], enabled: activeId !== null, staleTime: 30000, retry:false,
    queryFn: async () => {
      let data: Business;
      try {
        data = await (await apiRequest("GET", "/api/directory/" + activeId)).json();
      } catch (error) {
        if (error instanceof Error && /^404:/.test(error.message)) return null;
        throw error;
      }
      if (!data || data.id !== activeId) throw Error("Place details unavailable");
      return data;
    },
  });
  // Some older directory bookmarks belong to community and support
  // providers. Resolve them by their own record instead of opening a venue.
  const linkedGroup = detail.data?.type === "group";
  const groups = useQuery<CommunitySummary[]>({
    queryKey: ["/api/communities", user?.id], enabled: linkedGroup,
    queryFn: () => apiRequest("GET", "/api/communities").then(r => r.json()),
  });
  const scene = linkedGroup && groups.data?.find(row => row.sourcePlaceId === activeId);
  const redirect = scene ? "/z/" + encodeURIComponent(scene.slug)
    : detail.data && directoryResourcePath(detail.data);
  useEffect(() => {
    if (current && redirect) navigate(redirect, {replace:true, state:window.history.state});
  }, [current, navigate, redirect]);
  const active = detail.data && !detail.isError && visiblePlace(detail.data)
    ? discoveryListing({...detail.data, isFollowing:selected?.place.isFollowing ?? detail.data.isFollowing}, time)
    : null;
  const open = (place: Business) => {
    handoffs.set(source,{target:place.id,viewer:user?.id,filters,dinner,size});
    navigate(placePath(place.id,place.name),{state:{fromDrawer:true,placeSearch:source}});
  };
  const save = useMutation({
    mutationFn: async (place: Business) => {
      const response = await apiRequest(place.isFollowing ? "DELETE" : "POST", "/api/directory/" + place.id + "/follow");
      const update = await response.json();
      if (typeof update?.isFollowing !== "boolean") throw Error("Could not update saved places");
      return {id: place.id, isFollowing: update.isFollowing as boolean, followerCount: update.followerCount as number};
    },
    onSuccess: async update => {
      client.setQueryData<Business[]>(key, rows => rows?.map(place => place?.id === update.id ? {...place, ...update} : place));
      if (!activeId && filters.category === "saved" && !update.isFollowing) {
        tabBar.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus({preventScroll: true});
      }
      await Promise.all(["/api/directory", "/api/users/me/people", "/api/users/me/follow-stats", "/api/hub/feed", "/api/hub/feed/head"]
        .map(url => client.invalidateQueries({queryKey: [url]})));
    },
    onError: () => {
      if (!activeId) toast({title: "Could not update saved places. Try again.", variant: "destructive"});
    },
  });
  const toggleSave = (place: Business) => user ? save.mutate(place) : setAuth(true);
  const change = (patch: Partial<DiscoveryFilters>) => {
    if(patch===defaultFilters) setDinner(null);
    setFilters(old => ({...old, ...patch}));
    setLimit(pageSize);
  };
  const selectTab = (category: Category) => {
    if (category === "saved" && !user) {setAuth(true); return;}
    change({category, type: ""});
  };
  useEffect(() => {
    tabBar.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block: "nearest", inline: "nearest"});
  }, [filters.category]);
  const close = () => {
    setExpanded(false);
    closeDrawerDestination(navigate, directoryBrowseHref(params));
  };
  const emptySaved = filters.category === "saved" && !saved;
  const count = shown.length;
  const noOpen = filters.open && !count && matchingListings(items, {...filters, open: false}).length > 0;
  return <section id="pzr" className="pl-embedded pzr" data-dinner={!!dinner} aria-label="Placez">
    <div className="pzr-masthead">
      <img className="pl-embedded-logo" src="/brand/tour/rev4/placez.webp" alt="Placez" width={1096} height={720} decoding="async"/>
      <Link className="pzr-add" href={builderHref("placez")} aria-label="Add a place">
        <Plus size={18} aria-hidden="true"/>Add<span> a place</span>
      </Link>
    </div>
    <div className="pzr-tabs" role="group" aria-label="PLACEZ content">
      <button type="button" className={view === "discover" ? "on" : ""} aria-pressed={view === "discover"}
        onClick={() => setView("discover")}>Discover</button>
      <button type="button" className={view === "posts" ? "on" : ""} aria-pressed={view === "posts"}
        onClick={() => setView("posts")}>Posts</button>
    </div>
    {view === "posts" ? <PlacezBoardFeed onRequireAuth={() => setAuth(true)} /> : <>
    <div className="pzr-tabs" ref={tabBar} role="tablist" aria-label="Place categories">
      {tabs.map((tab, index) => <button type="button" role="tab" key={tab} data-pzr-cat={tab}
        id={"pzr-tab-" + tab} aria-controls="pzrPanel" aria-selected={tab === filters.category}
        tabIndex={tab === filters.category ? 0 : -1} className={tab === filters.category ? "on" : ""}
        onClick={() => selectTab(tab)} onKeyDown={e => {
          if (!["Home", "End", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
          e.preventDefault();
          const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1
            : (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
          const target = tabs[next];
          tabBar.current?.querySelectorAll("button")[next]?.focus();
          // A guest can move through Saved without interrupting keyboard
          // navigation with a login prompt. Enter still opens it explicitly.
          if (target !== "saved" || user) selectTab(target);
        }}>{tab==="all" ? "All places" : categories[tab]}{tab === "saved" && saved > 0 && <span className="pzr-tab-n"> {saved}</span>}</button>)}
    </div>
    <div id="pzrPanel" role="tabpanel" aria-labelledby={"pzr-tab-" + filters.category}>
      <DirectoryFilters items={items} filters={filters} change={change}/>
      <DinnerFilters items={items} candidates={candidates} value={dinner} onChange={value=>{
        setDinner(value);setLimit(pageSize);
        requestAnimationFrame(()=>document.querySelector("#pzr .pzr-dinner")?.scrollIntoView({block:"nearest"}));
      }} clock={clock} loading={result.isLoading} failed={result.isError} retry={()=>void result.refetch()}/>
      <div className="pzr-head">
        <h2 className="pzr-title" id="pzrTitle">{filters.query ? "Matches" : filters.category === "all" ? "Explore" : categories[filters.category]}</h2>
        <span className="pzr-count" id="pzrCount" aria-live="polite">{result.isSuccess && (count + (count === 1 ? " place" : " places"))}</span>
        {!!count && <button type="button" id="pzrRandom" onClick={() => open(shown[Math.floor(Math.random() * count)].place)}>
          <Star aria-hidden="true"/>Surprise me</button>}
      </div>
      {result.isLoading && <p role="status">Loading places…</p>}
      {result.isError && <div className="pzr-empty" role="alert">
        <p className="pzr-empty-t">Places could not load.</p>
        <button type="button" className="pzr-btn" onClick={() => result.refetch()}>Try again</button>
      </div>}
      {result.isSuccess && !count && <div className="pzr-empty" role="status">
        <Heart size={24}/>
        <h3 className="pzr-empty-t">{!items.length ? "No places listed yet." : emptySaved ? "Nothing saved yet."
          : noOpen ? "No confirmed openings." : "No places match that."}</h3>
        {!!items.length && <>
          <p className="pzr-empty-m">{emptySaved ? "Tap the heart on a place to save it here." :
            noOpen ? "Some places open later or have no posted hours." : "Try a different neighborhood or fewer filters."}</p>
          {noOpen ? <button type="button" className="pzr-btn" onClick={() => change({open: false})}>Show all hours</button>
            : <button type="button" className="pzr-btn" onClick={() => change(defaultFilters)}>Clear filters</button>}
        </>}
      </div>}
      {count > 0 && <div className="pzr-sizes" role="group" aria-label="Place card size">
        {(["wide","small"] as const).map(mode => <button key={mode} type="button" aria-pressed={mode===size}
          aria-controls="pzrList" onClick={()=>setSize(mode)}>{mode} cards</button>)}
      </div>}
      <div className="pzr-grid" id="pzrList" data-size={size}>
        {shown.slice(0, limit).map(item => <article className="pzr-card" key={item.place.id} data-pzr-id={item.place.id}
          style={accent(filters.category === "community" ? "community" : item.category)}>
          <button type="button" className="pzr-card-open" aria-label={"View details for " + item.place.name}
            onClick={event => { opener.current = event.currentTarget; open(item.place); }}>
            <PlaceArt item={item}/>
            <span className="pzr-body">
              <span className="pzr-kick">{(dinner && dinnerDistance(item,items,dinner)) || item.tags[0]?.label || item.model.category}</span>
              <span className="pzr-name">{item.place.name}</span>
              <span className="pzr-kind">{dinner ? item.model.descriptor || item.area : item.locations.length > 1 ? item.locations.length + " locations" : item.area}</span>
              {dinner ? <span className="pzr-hours">{item.locations.length>1 ? "See hours by location" : item.model.hours}</span> : <PlaceStatus item={item}/>}
            </span>
          </button>
          <SavePlace place={item.place} onSave={toggleSave} saving={save.isPending}/>
          <PlaceShare place={item.place}/>
        </article>)}
      </div>
      {count > limit && <button type="button" className="pzr-next" onClick={() => setLimit(limit + pageSize)}>
        Show {Math.min(pageSize, count - limit)} more</button>}
    </div>
    </>}
    <nav className="pzr-links" aria-label="More Placez">
      <Link href="/directory/a-z" state={{fromDrawer:true}}>A to Z directory</Link>
      <MapShortcut room="placez">Mapz</MapShortcut>
      <Link href="/b?drawer=glitz" state={{fromDrawer:true}}>Glitz</Link>
      <Link href="/b?drawer=needz" state={{fromDrawer:true}}>Needz</Link>
    </nav>
    {current && active && (expanded ? <PlaceModal place={active.place} onClose={close} onRequireAuth={() => setAuth(true)}/>
      : <PlaceDetail key={active.place.id} loading={detail.isFetching} refresh={()=>void detail.refetch()} item={active} items={items} dinner={dinner} results={shown} onSelect={id => {
            const related = items.find(item => item.place.id === id);
            if (related) open(related.place);
          }}
          onClose={close} onSave={toggleSave} saving={save.isPending} onRequireAuth={() => setAuth(true)}
          saveFailed={save.isError && save.variables?.id === active.place.id}
          onMore={page => {requestPlacezPage(active.place.id, page); setExpanded(true);}}/>)}
    {current && activeId != null && !active && !redirect && <PlaceRecovery
      name={selected?.place.name || "place"} summary={summary}
      loading={detail.isFetching || (linkedGroup && groups.isFetching)}
      retry={detail.isError || (linkedGroup && groups.isError)
        ? ()=>{if(linkedGroup) void groups.refetch();else void detail.refetch();} : undefined}
      back={close}/>}
    {current && auth && <AuthModal portalTargetSelector="#pzrDetail[open], .placez-fullscreen[open]" onClose={() => setAuth(false)} defaultTab="register"/>}
  </section>;
}
