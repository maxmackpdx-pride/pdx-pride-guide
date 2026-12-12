import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronDown, MapPin, Plus, Sparkles } from "lucide-react";
import { intentLabels, type BoardPost } from "@/lib/allBoards";
import { boardIntentForSelection, filterBoardFeatures } from "@/lib/boardFeatures";
import { Chips, Gallery, Photo, Products, SavePost, SearchBox, detailLink, matches } from "./MarketCards";
import type { RoomProps, Saves } from "./MarketWorld";

const market = {
  artitz: ["Artitz", "The local art scene", "A little out of the ordinary.", "Discover local art posted in Sellz.", "Post your art"],
  giftz: ["Giftz", "Good things, next chapter", "Yours for the taking.", "Good things going spare. The price is always free.", "Give something"],
  sellz: ["Sellz", "Secondhand, first choice", "Good finds. Great people.", "Secondhand finds from nearby people. Some come with a story.", "Sell something"],
  mine: ["Your listings", "Your corner of Glitz", "Make room for what’s next.", "Your listings, from just posted to out the door.", "New listing"],
};
type Section = keyof typeof market;

// Artitz is a discovery view over real Sellz inventory. It has no separate production API.
const artwork = /\b(arts?|artwork|paintings?|sculptures?|ceramics?|drawings?|illustrations?|prints?|photography|linocuts?|murals?|collage|watercolou?rs?|pottery|mixed media)\b/i;

export function Glitz({ params, posts, saves, mine, setMine, forMember, ready }: RoomProps) {
  const board = params.get("board");
  const [tab, setTab] = useState<Exclude<Section, "mine">>(
    board === "giftz" || board === "sellz" ? board : "artitz");
  const section = mine ? "mine" : tab;
  useEffect(() => {
    document.dispatchEvent(new CustomEvent("glitz:metal", { detail: section }));
  }, [section]);
  const [intent, setIntent] = useState<string>(boardIntentForSelection(params.get("intent"), "giftz"));
  const [savedOnly, setSavedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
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
    setSavedOnly(false);
    setSort("newest");
    setQuery("");
  };
  const inventory = posts.filter(p => mine || (art
    ? p.category === "sellz" && artwork.test([p.title, p.itemCategory, ...(p.tags ?? [])].join(" "))
    : p.category === section));
  const categories = Array.from(new Set(inventory.flatMap(p => p.itemCategory ? [p.itemCategory] : []))).sort();
  const saved = inventory.filter(p => saves.saved.has(p.key));
  const results = filterBoardFeatures((savedOnly ? saved : inventory).filter(p =>
    (!gift || intent === "all" || p.intent === intent) && matches(p, query)),
    { sort, itemCategory: category });
  const compose = gift ? "/boardz?board=giftz&compose=1&intent=" + (intent === "all" ? "giving" : intent)
    : "/boardz?board=sellz&compose=1";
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
    {gift && !status.isPending && !status.data?.postingOpen && <p className="mbm-notice">
      {status.data?.message || "Giftz posting availability couldn’t load."}
      {status.isError && <button type="button" onClick={() => void status.refetch()}>Retry</button>}
    </p>}
    {!mine && <div className="mbm-tabs">
      <button type="button" aria-pressed={!savedOnly} onClick={() => setSavedOnly(false)}>{art ? "Discover" : "Browse"}</button>
      <button type="button" aria-pressed={savedOnly} onClick={() => forMember(() => setSavedOnly(true))}>Saved {saved.length}</button>
      <span><MapPin size={13} /> Portland</span>
    </div>}
    <div className="mbm-tools">
      <SearchBox label={"Search " + name} hint={art ? "Find local art" : "Search listings"} value={query} onChange={setQuery} />
      {(categories.length > 0 || category) && <select aria-label="Listing category"
        value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">All categories</option>
        {categories.map(c => <option key={c}>{c}</option>)}
      </select>}
    </div>
    {gift && <Chips label="Giftz type" active={intent} select={setIntent}
      options={{ all: "All", giving: "Giving", iso: "In search of", grab: "Open grab" }} />}
    {!mine && !savedOnly && <Gallery key={section} posts={results} saves={saves} art={art} />}
    <div className="mbm-row">
      <h3>{mine ? "Your listings" : savedOnly ? "Saved" : art ? "Find your next obsession" : "Explore the market"}</h3>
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
  </div>;
}

export function Gigz({ params, posts, saves, forMember, ready }: RoomProps) {
  const [mode, setMode] = useState(params.get("intent") === "hiring" ? "hiring" : "available");
  const [add, setAdd] = useState(false);
  const [query, setQuery] = useState("");
  const results = filterBoardFeatures(posts.filter(p =>
    (mode === "saved" ? saves.saved.has(p.key) : p.intent === mode) && matches(p, query)), {});
  return <>
    <nav className="mbm-tabs" aria-label="Gigz">
      {Object.entries({ available: "Talent", hiring: "Find work", saved: "Saved" }).map(([key, label]) =>
        <button type="button" key={key} aria-pressed={mode === key}
          onClick={() => key === "saved" ? forMember(() => setMode(key)) : setMode(key)}>{label}</button>)}
      <button className="mbm-add" type="button" aria-expanded={add} onClick={() => setAdd(!add)}><Plus size={17} /> Add</button>
    </nav>
    {add && <div className="mbm-actions">
      <Link href="/boardz?board=gigz&compose=1&intent=available">Create talent card</Link>
      <Link href="/boardz?board=gigz&compose=1&intent=hiring">Post a gig</Link>
    </div>}
    <SearchBox label="Search Gigz" hint={mode === "hiring" ? "Role, pay or day" : "Name, skill or availability"}
      value={query} onChange={setQuery} />
    <Products posts={results} saves={saves} />
    {ready && !results.length && <p className="mbm-empty" role="status">{query ? "No matches. Try a different skill or day."
      : mode === "saved" ? "Heart a card to save it here."
      : mode === "hiring" ? "No open gigs right now." : "No talent cards yet. Add yours."}</p>}
    <div className="mbm-actions">
      <Link href="/boardz?board=gigz">Gigz board <ArrowUpRight size={16} /></Link>
      <Link href="/boardz?board=gigz&mine=1">My posts <ArrowUpRight size={16} /></Link>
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
  return <article className="mbm-room" data-kind={post.intent}>
    <Photo src={post.photo} />
    <SavePost post={post} saves={saves} />
    {looking ? <Link href={detailLink(post)} className="mbm-seeker">
      <span className="mbm-faces" aria-hidden>
        {people.length ? people.map(person => <span key={person.id}>{person.name.slice(0, 1)}
          <Photo src={person.photoUrl ?? undefined} /></span>) :
          <span>{p.displayName.slice(0, 1)}<Photo src={p.author?.photoUrl ?? undefined} /></span>}
      </span>
      <span className="mbm-kicker">Looking</span>
      <strong>{p.displayName || post.title}</strong>
      <span>{[post.area, post.detail].filter(Boolean).join(" · ")}</span>
      {post.value && <b>{post.value}</b>}
    </Link> : <details>
      <summary>
        <span className="mbm-kicker">{intentLabels[post.intent]}</span>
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
        <Link href={detailLink(post)}>View listing <ArrowUpRight size={16} /></Link>
      </div>
    </details>}
  </article>;
}

export function Houz({ params, posts, saves, ready }: RoomProps) {
  const [intent, setIntent] = useState<string>(boardIntentForSelection(params.get("intent"), "housing"));
  const [area, setArea] = useState("");
  const [move, setMove] = useState("");
  const areas = Array.from(new Set(posts.flatMap(p => p.housing?.areas ?? []))).sort();
  const filtered = filterBoardFeatures(posts.filter(p =>
    (intent === "all" || p.intent === intent) && (!area || p.housing?.areas.includes(area))
    && (p.housing?.moveIn || p.housing?.moveTimeline || "").toLowerCase().includes(move.trim().toLowerCase())), {});
  const looking = filtered.filter(p => p.intent === "looking");
  const rooms = filtered.filter(p => p.intent !== "looking");
  return <>
    {(intent === "looking" || intent === "all") && <>
      <div className="mbm-row"><h3>Looking for a room</h3><small>Newest first</small></div>
      {!!looking.length && <div className="mbm-rail" role="region" aria-label="People looking for a room">
        {looking.map(post => <HousingCard key={post.key} post={post} saves={saves} />)}
      </div>}
      {ready && !looking.length && <p className="mbm-empty">No matching room seekers yet.</p>}
    </>}
    <Chips label="Housing type" active={intent} select={setIntent}
      options={{ all: "All", looking: "Looking", offering: "Rooms", forming: "Forming", managed: "Managed" }} />
    <div className="mbm-tools">
      <SearchBox label="Search move-in dates" hint="Move-in" value={move} onChange={setMove} />
      <select value={area} onChange={e => setArea(e.target.value)} aria-label="Housing area">
        <option value="">All areas</option>
        {areas.map(a => <option key={a}>{a}</option>)}
      </select>
    </div>
    {intent !== "looking" && <>
      <h3>{intent === "forming" ? "Building a Hoüz" : intent === "managed" ? "Managed rentals" : "Available rooms"}</h3>
      {rooms.map(post => <HousingCard key={post.key} post={post} saves={saves} />)}
      {ready && !rooms.length && <p className="mbm-empty" role="status">No matching listings yet.</p>}
    </>}
    <Link className="mbm-cta" href={"/boardz?board=housing&compose=1" + (intent === "all" ? "" : "&intent=" + intent)}>
      <Plus size={19} /> Post in My Hoüz
    </Link>
    <div className="mbm-actions">
      <Link href="/boardz?board=housing&mine=1">My posts <ArrowUpRight size={16} /></Link>
      <Link href="/boardz?board=housing&saved=1">Saved <ArrowUpRight size={16} /></Link>
    </div>
  </>;
}

const worlds: Record<string, string> = {
  all: "All worlds", placez: "Placez", outzide: "OutZide", events: "Eventz", spot: "Other",
};

export function Mizzed({ posts, saves, ready }: RoomProps) {
  const [world, setWorld] = useState("all");
  const [when, setWhen] = useState("all");
  const [since, setSince] = useState(0);
  function chooseTime(next: string) {
    setWhen(next);
    setSince(next === "all" ? 0 : Date.now() - Number(next.slice(1)) * 86400000);
  }
  const results = filterBoardFeatures(posts.filter(p => !since || Date.parse(p.createdAt) >= since),
    { source: world === "all" ? "" : world });
  return <>
    <Link className="mbm-cta" href="/boardz?board=mizzed&compose=1">Post a Mizzed</Link>
    <Chips label="Connection source" active={world} select={setWorld} options={worlds} />
    <Chips label="Posted within" active={when} select={chooseTime}
      options={{ all: "Any time", d1: "24 hours", d7: "7 days", d30: "30 days" }} />
    <div className="mbm-row"><h3>Mizzed <span>Connections</span></h3><small>Every world, one board</small></div>
    {results.map(post => <article key={post.key} className="mbm-paper" data-source={post.source}>
      <SavePost post={post} saves={saves} />
      <Link href={detailLink(post)}>
        <strong>{post.title}</strong>
        <span className="mbm-clamp">{post.description}</span>
        <small>{[worlds[post.source || "spot"], post.value, post.area, post.detail].filter(Boolean).join(" · ")}</small>
        <b>{post.isMine ? "My post" : "That was me"} <ArrowUpRight size={15} /></b>
      </Link>
    </article>)}
    {ready && !results.length && <p className="mbm-empty" role="status">No matching connections yet.</p>}
  </>;
}
