import { artworkPattern as artwork } from "@shared/glitzExchanges";
import Exchanges from "../glitz/Exchanges";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { pacificTodayDate } from "@shared/missedConnections";
import { MizzedVenue } from "../MizzedPrivate";
import { MizzedRenewButton } from "../MizzedRenewButton";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronDown, MapPin, Plus, Sparkles } from "lucide-react";
import type { BoardPost } from "@/lib/allBoards";
import { MarketCategoryOptions } from "@/components/board/MarketCategoryOptions";
import { marketCategoryMatches } from "@/lib/marketCategories";
import { hauzPostLabels, hauzPostStyle } from "./hauzPosts";
import { boardIntentForSelection, filterBoardFeatures } from "@/lib/boardFeatures";
import { Chips, Gallery, Photo, Products, SavePost, SearchBox, ListingLink, matches, type Listing } from "./MarketCards";
import type { RoomProps, Saves } from "./MarketWorld";
import { memberProfileHref } from "@/lib/avatarLinks";
import { builderHref } from "./builders";

const market = {
  artitz: ["Artitz", "Portland artists", "Art for sale", "Browse individual pieces or see more from the same artist.", "Post your art"],
  giftz: ["Giftz", "Always free", "Give or ask", "Offer something you no longer use or ask for what you need.", "Give something"],
  sellz: ["Sellz", "Local listings", "Buy and sell", "Message a seller to ask about an item or arrange pickup.", "Sell something"],
  mine: ["Your listings", "Glitz", "Your posts", "Manage your gifts, requests and items for sale.", "New listing"],
};
type Section = keyof typeof market;

// Artitz is a discovery view over real Sellz inventory. It has no separate production API.
function Artists({ posts, saves }: { posts: Listing[]; saves: Saves }) {
  const groups = new Map<string, Listing[]>();
  for (const post of posts) {
    if (!post.handle) continue;
    const group = groups.get(post.handle) ?? [];
    group.push(post);
    groups.set(post.handle, group);
  }
  return <div className="mbm-artists">
    {Array.from(groups, ([handle, works]) => {
      const profile = memberProfileHref(handle);
      return <details key={handle}>
        <summary>
          <span className="mbm-artstrip">{works.filter(p => p.photo).slice(0, 3).map(p =>
            <Photo key={p.key} src={p.photo} />)}</span>
          <span className="mbm-kicker">Artist · {works.length} {works.length === 1 ? "piece" : "pieces"}</span>
          <strong>{works[0].seller || handle}</strong>
          <ChevronDown size={18} />
        </summary>
        {profile && <Link href={profile}>View profile <ArrowUpRight size={16} /></Link>}
        <Products posts={works} saves={saves} />
      </details>;
    })}
    {!groups.size && <p className="mbm-empty" role="status">No artists match these filters yet.</p>}
  </div>;
}

export function Glitz({ params, posts, saves, mine, setMine, forMember, ready }: RoomProps) {
  const board = params.get("board");
  const [tab, setTab] = useState<Exclude<Section, "mine">>(
    board === "giftz" || board === "sellz" ? board : "artitz");
  const section = mine ? "mine" : tab;
  useEffect(() => {
    document.dispatchEvent(new CustomEvent("glitz:metal", { detail: section }));
  }, [section]);
  useEffect(() => () => {
    // Back navigation can restore the same wheel position without a slider change.
    document.dispatchEvent(new CustomEvent("glitz:metal", { detail: null }));
  }, []);
  const [intent, setIntent] = useState<string>(boardIntentForSelection(params.get("intent"), "giftz"));
  const [view, setView] = useState<"browse" | "saved" | "artists">(params.get("saved") === "1" ? "saved" : "browse");
  const savedOnly = view === "saved";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(() => board === "sellz" || board === "giftz" ? params.get("category") || "" : "");
  const [sort, setSort] = useState("newest");
  const [name, eyebrow, title, intro, action] = market[section];
  const art = section === "artitz";
  const gift = section === "giftz";
  const status = useQuery<{postingOpen: boolean; message: string}>({
    queryKey: ["/api/gifting/status"], enabled: gift,
  });
  const choose = (next: Section) => {
    if (next === "mine") setMine(true);
    else { setMine(false); setTab(next); }
    setCategory("");
    setIntent("all");
    setView("browse");
    setSort("newest");
    setQuery("");
  };
  const inventory = posts.filter(p => mine || (art
    ? p.category === "sellz" && artwork.test([p.title, p.itemCategory, ...(p.tags ?? [])].join(" "))
    : p.category === section));
  const byCategory = section === "giftz" || section === "sellz";
  const categories = Array.from(new Set(inventory.flatMap(p => p.itemCategory ? [p.itemCategory] : []))).sort();
  const saved = inventory.filter(p => saves.saved.has(p.key));
  const results = filterBoardFeatures((savedOnly ? saved : inventory).filter(p =>
    (!gift || intent === "all" || p.intent === intent) && matches(p, query)
      && (byCategory ? marketCategoryMatches(p.itemCategory, category) : !category || p.itemCategory === category)),
    { sort });
  const compose = gift ? builderHref("giftz", intent === "all" ? "giving" : intent)
    : builderHref(art ? "artitz" : "sellz");
  return <div data-section={section}>
    <nav className="mbm-segments" aria-label="Glitz market">
      {(Object.keys(market) as Section[]).map(id => <button type="button" key={id} data-metal={id}
        aria-pressed={section === id}
        onClick={() => id === "mine" ? forMember(() => choose(id)) : choose(id)}>{market[id][0]}</button>)}
    </nav>
    <header className="mbm-intro">
      <div>
        <p className="mbm-kicker"><Sparkles size={14} /> {eyebrow}</p>
        <h2>{title}</h2>
        <p>{intro}</p>
      </div>
      {(!gift || status.data?.postingOpen) && <Link className="mbm-metal" href={compose}>
        <Plus size={16} />{gift && intent === "iso" ? "Ask for an item" : action}
      </Link>}
    </header>
    <Exchanges market={mine ? undefined : tab}/>
    {gift && !status.isPending && !status.data?.postingOpen && <p className="mbm-notice">
      {status.data?.message || "Giftz posting availability couldn’t load."}
      {status.isError && <button type="button" onClick={() => void status.refetch()}>Retry</button>}
    </p>}
    {!mine && <div className="mbm-tabs">
      <button type="button" aria-pressed={view === "browse"} onClick={() => setView("browse")}>{art ? "Discover" : "Browse"}</button>
      {art && <button type="button" aria-pressed={view === "artists"} onClick={() => setView("artists")}>Artists</button>}
      <button type="button" aria-pressed={savedOnly} onClick={() => forMember(() => setView("saved"))}>Saved {saved.length}</button>
      <span><MapPin size={13} /> Portland</span>
    </div>}
    <div className="mbm-tools">
      <SearchBox label={"Search " + name} hint={art ? "Find local art" : "Find an item"} value={query} onChange={setQuery} />
      {(byCategory || categories.length > 0 || category) && <select aria-label="Listing category"
        value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">All categories</option>
        {byCategory ? <MarketCategoryOptions board={section} inventory={categories} />
          : categories.map(c => <option key={c}>{c}</option>)}
      </select>}
    </div>
    {gift && <Chips label="Giftz type" active={intent} select={setIntent}
      options={{ all: "All", giving: "Giving", iso: "In search of", grab: "Open grab" }} />}
    {view === "artists" ? <Artists posts={results} saves={saves} /> : <>
    {!mine && !savedOnly && <Gallery key={section} posts={results} saves={saves} art={art} />}
    <div className="mbm-row">
      <h3>{mine ? "Your listings" : savedOnly ? "Saved" : art ? "Artwork" : gift ? "Gifts and requests" : "For sale"}</h3>
      <select value={sort} aria-label="Sort listings" onChange={e => setSort(e.target.value)}>
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
        {!gift && !mine && <>
          <option value="price-low">Lowest price</option><option value="price-high">Highest price</option>
        </>}
      </select>
    </div>
    <Products posts={results} saves={saves} />
    {ready && !results.length && <div className="mbm-empty" role="status">
      {query || category || (gift && intent !== "all") ? "No matches. Try another search or category."
        : savedOnly ? "Heart a listing to save it here."
        : mine ? "Your Giftz and Sellz listings will appear here."
        : art ? "No artwork listed right now." : "No listings right now."}
      {art && <button type="button" onClick={() => choose("sellz")}>See all Sellz</button>}
    </div>}
    </>}
  </div>;
}

export function Gigz({ params, posts, saves, forMember, ready, mine, setMine }: RoomProps) {
  const [mode, setMode] = useState(params.get("saved") === "1" ? "saved"
    : params.get("intent") === "hiring" ? "hiring"
    : params.get("board") === "gigz" && !params.get("intent") ? "all" : "available");
  const [add, setAdd] = useState(false);
  const [query, setQuery] = useState("");
  const results = filterBoardFeatures(posts.filter(p =>
    (mine || mode === "all" || (mode === "saved" ? saves.saved.has(p.key) : p.intent === mode)) && matches(p, query)), {});
  return <>
    <nav className="mbm-tabs" aria-label="Gigz">
      {Object.entries({ available: "Talent", hiring: "Find work", saved: "Saved" }).map(([key, label]) =>
        <button type="button" key={key} aria-pressed={!mine && mode === key}
          onClick={() => {
            const show = () => { setMine(false); setMode(key); };
            if (key === "saved") forMember(show);
            else show();
          }}>{label}</button>)}
      <button className="mbm-add" type="button" aria-expanded={add} onClick={() => setAdd(!add)}><Plus size={17} /> Add</button>
    </nav>
    {add && <div className="mbm-actions">
      <Link href={builderHref("gigz", "available")}>Create talent card</Link>
      <Link href={builderHref("gigz", "hiring")}>Post a gig</Link>
    </div>}
    {(mine || mode === "all") && <h3>{mine ? "My posts" : "Gigz board"}</h3>}
    <SearchBox label="Search Gigz" hint={mode === "hiring" ? "Role, pay or day" : "Name, skill or availability"}
      value={query} onChange={setQuery} />
    <Products posts={results} saves={saves} />
    {ready && !results.length && <p className="mbm-empty" role="status">{query ? "No matches. Try a different skill or day."
      : mine ? "Your gig and talent posts will appear here." : mode === "saved" ? "Heart a card to save it here."
      : mode === "all" ? "No gigs or talent cards yet." : mode === "hiring" ? "No open gigs right now." : "No talent cards yet. Add yours."}</p>}
    <div className="mbm-actions">
      {mode === "all" && !mine
        ? <Link state={{fromDrawer:true}} href="/b?drawer=gigz">Talent <ArrowUpRight size={16} /></Link>
        : <Link state={{fromDrawer:true}} href="/b?drawer=gigz&board=gigz">Gigz board <ArrowUpRight size={16} /></Link>}
      <button type="button" aria-pressed={mine} onClick={() => forMember(() => {
        if (mine) setMode("all");
        setMine(!mine);
        setQuery("");
      })}>
        {mine ? "All posts" : "My posts"} <ArrowUpRight size={16} />
      </button>
      <Link href="/inbox">Messages <ArrowUpRight size={16} /></Link>
      <Link href="/settings/notifications">Notifications <ArrowUpRight size={16} /></Link>
    </div>
  </>;
}

function HousingCard({ post, saves }: { post: BoardPost; saves: Saves }) {
  const p = post.housing;
  if (!p) return null;
  const looking = post.intent === "looking";
  const people = p.household.filter(person => person.kind !== "PET").slice(0, 4);
  return <article className="mbm-room" data-kind={post.intent} style={hauzPostStyle(p.type)}>
    <Photo src={post.photo} />
    <SavePost post={post} saves={saves} />
    {looking ? <ListingLink post={post} className="mbm-seeker">
      <span className="mbm-faces" aria-hidden>
        {people.length ? people.map(person => <span key={person.id}>{person.name.slice(0, 1)}
          <Photo src={person.photoUrl ?? undefined} /></span>) :
          <span>{p.displayName.slice(0, 1)}<Photo src={p.author?.photoUrl ?? undefined} /></span>}
      </span>
      <span className="mbm-kicker">{hauzPostLabels[p.type]}</span>
      <strong>{p.displayName || post.title}</strong>
      <span>{[post.area, post.detail].filter(Boolean).join(" · ")}</span>
      {post.value && <b>{post.value}</b>}
    </ListingLink> : <details>
      <summary>
        <span className="mbm-kicker">{hauzPostLabels[p.type]}</span>
        <strong>{post.title}</strong>
        <span>{post.detail || post.area}</span>
        {post.value && <b>{post.value}</b>}
        <ChevronDown size={18} aria-hidden />
      </summary>
      <div className="mbm-expanded">
        <p>{post.description}</p>
        {post.area && <p>Area <b>{post.area}</b></p>}
        {p.deposit && <p>Deposit <b>{p.deposit}</b></p>}
        {p.moveIn && <p>Move-in <b>{p.moveIn}</b></p>}
        <ListingLink post={post}>View listing <ArrowUpRight size={16} /></ListingLink>
      </div>
    </details>}
  </article>;
}

export function Houz({ params, posts, saves, ready }: RoomProps) {
  const [intent, setIntent] = useState<string>(boardIntentForSelection(params.get("intent"), "housing"));
  const [area, setArea] = useState("");
  const [move, setMove] = useState("");
  const [budget, setBudget] = useState("");
  const budgets = Array.from(new Set(posts.flatMap(p => p.value ? [p.value] : []))).sort((a, b) =>
    a.localeCompare(b, "en", {numeric: true}));
  const areas = Array.from(new Set(posts.flatMap(p => p.housing?.areas ?? []))).sort();
  const filtered = filterBoardFeatures(posts.filter(p =>
    (intent === "all" || p.intent === intent) && (!budget || p.value === budget) && (!area || p.housing?.areas.includes(area))
    && (p.housing?.moveIn || p.housing?.moveTimeline || "").toLowerCase().includes(move.trim().toLowerCase())), {});
  const looking = filtered.filter(p => p.intent === "looking");
  const rooms = filtered.filter(p => p.intent !== "looking");
  return <>
    <Link className="mbm-cta" href={builderHref("housing", intent === "all" ? undefined : intent)}>
      <Plus size={19} /> Post in HAÜZ
    </Link>
    <div className="mbm-actions">
      <Link state={{fromDrawer:true}} href="/b?drawer=houz&board=housing&mine=1">My posts <ArrowUpRight size={16} /></Link>
      <Link state={{fromDrawer:true}} href="/b?drawer=houz&board=housing&saved=1">Saved <ArrowUpRight size={16} /></Link>
    </div>
    {(intent === "looking" || intent === "all") && <>
      <div className="mbm-row"><h3>Looking for a room</h3><small>Newest first</small></div>
      {!!looking.length && <div className="mbm-rail" role="region" aria-label="People looking for a room">
        {looking.map(post => <HousingCard key={post.key} post={post} saves={saves} />)}
      </div>}
      {ready && !looking.length && <p className="mbm-empty">No matching room seekers yet.</p>}
    </>}
    <Chips label="Housing type" active={intent} select={setIntent}
      options={{ all: "All", looking: "Looking", offering: "Rooms", forming: "Forming", managed: "Managed" }} />
    <div className="mbm-tools mbm-hz-filters">
      {budgets.length > 0 && <select aria-label="Rent or budget" value={budget} onChange={e => setBudget(e.target.value)}>
        <option value="">Budget</option>
        {budgets.map(b => <option key={b}>{b}</option>)}
      </select>}
      <SearchBox label="Search move-in dates" hint="Move-in" value={move} onChange={setMove} />
      <select value={area} onChange={e => setArea(e.target.value)} aria-label="Housing area">
        <option value="">All areas</option>
        {areas.map(a => <option key={a}>{a}</option>)}
      </select>
    </div>
    {intent !== "looking" && <>
      <h3>{intent === "forming" ? hauzPostLabels.FORMING : intent === "managed" ? "Managed rentals" : "Available rooms"}</h3>
      {rooms.map(post => <HousingCard key={post.key} post={post} saves={saves} />)}
      {ready && !rooms.length && <p className="mbm-empty" role="status">No matching listings yet.</p>}
    </>}
  </>;
}

const worlds: Record<string, string> = {
  all: "All worlds", placez: "Placez", outzide: "OutZide", events: "Eventz", spot: "Other",
};

const initialFilters = { source: "all", within: "all", date: "", place: "" };
function postAge(value: string) {
  const days = Math.floor((Date.now() - Date.parse(value)) / 86400000);
  return !Number.isFinite(days) ? "" : days < 1 ? "Today" : days === 1 ? "Yesterday" : days + " days ago";
}

export function Mizzed({ posts, saves, ready, mine, params, forMember }: RoomProps) {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const view = mine ? "mine" : params.get("status") === "expired" ? "expired" : "active";
  // Save only the public filter choices on this history entry. Private replies
  // and text never enter the board, the URL or the navigation state.
  const [filters, setFilters] = useState((): typeof initialFilters => {
    const last = history.state?.mizzedFilters;
    if (last && last.account === user?.id) return last.filters;
    return { ...initialFilters, place: params.get("mzPlace") || "" };
  });
  const [expanded, setExpanded] = useState(false);
  function change(next: typeof filters) {
    setFilters(next);
    history.replaceState({ ...history.state, mizzedFilters: { account: user?.id, filters: next } }, "");
  }
  function selectView(next:string) {
    if (next === view) return;
    const show = () => navigate((user || next === "mine" ? "/b?drawer=hub&tab=mizzed" : "/b?drawer=mizzed") +
      "&board=mizzed" + (next === "mine" ? "&mine=1" : next === "expired" ? "&status=expired" : ""),
      { state: {fromDrawer:true} });
    if (next === "mine") forMember(show);
    else show();
  }
  const places = new Map(posts.flatMap(p => p.placeId && p.area ? [[String(p.placeId), p.area] as const] : []));
  const { within, source, place, date } = filters;
  const since = within === "all" ? 0 : Date.now() - Number(within.slice(1)) * 86400000;
  const filtered = !!(date || place || since || source !== "all");
  const results = filterBoardFeatures(posts.filter(p => {
    const created = Date.parse(p.createdAt);
    return (!place || String(p.placeId) === place) &&
      (!date || Number.isFinite(created) && pacificTodayDate(created) === date) &&
      (!since || created >= since);
  }), { source: source === "all" ? "" : source });
  const clear = () => { change(initialFilters); setExpanded(false); };
  const savedOnly = params.get("saved") === "1";
  return <section data-mizzed="U38" aria-label="Connections">
    <div className="mz-tools">
      <Link href={builderHref("mizzed")}>Post a Mizzed</Link>
      {!savedOnly && <button type="button" aria-pressed={mine} onClick={() => selectView(mine ? "active" : "mine")}>
        {mine ? "All posts" : "My posts"}
      </button>}
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>Filters</button>
      {expanded && <div className="mz-filters">
        {!savedOnly && <Chips label="Mizzed posts" active={view}
          select={selectView} options={{active:"Active",mine:"My posts",expired:"Expired"}} />}
        <Chips label="Connection source" active={source}
          select={next => change({ ...filters, source: next, place: "" })} options={worlds} />
        {view !== "expired" && <Chips label="Posted within" active={within}
          select={next => change({ ...filters, within: next, date: "" })}
          options={{ all: "Any time", d1: "24 hours", d7: "7 days", d30: "30 days" }} />}
        <label>By date
          <input type="date" value={date} onChange={e => change({ ...filters, date: e.target.value, within: "all" })}/>
        </label>
        <label>Place
          <select value={place} onChange={e => change({ ...filters, place: e.target.value, source: "all" })}>
            <option value="">Any place</option>
            {place && !places.has(place) && <option value={place}>Selected place</option>}
            {Array.from(places, ([id,name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>}
      {filtered && <button type="button" onClick={clear}>Clear filters</button>}
      {view === "expired" && <button type="button" onClick={() => selectView("active")}>Show active posts</button>}
    </div>
    {results.map(post => <article key={post.key} className="mbm-paper" data-source={post.source}>
      <SavePost post={post} saves={saves} />
      <ListingLink post={post}>
        <MizzedVenue id={post.placeId} name={post.area}/>
        <small className="mz-kicker">{[postAge(post.createdAt), post.area || worlds[post.source || "spot"],
          post.value, post.detail].filter(Boolean).join(" / ")}</small>
        <strong>{post.title}</strong>
        <span className="mz-body">{post.description}</span>
        {post.isMine && <small className="mz-kicker">My post</small>}
        <b className="mz-reply">{post.isMine ? "Private replies" : post.status === "EXPIRED" ? "Expired" : "Reply privately"}</b>
      </ListingLink>
      {post.status === "EXPIRED" && post.isMine && <MizzedRenewButton postId={post.id} />}
    </article>)}
    {ready && !results.length && <p className="mbm-empty" role="status">
      {filtered ? "No connections match these filters." : mine ? "You haven’t posted a Mizzed yet."
        : savedOnly ? "No saved connections yet." : view === "expired" ? "No expired posts yet." : "No posts yet. Someone has to go first."}
    </p>}
  </section>;
}
