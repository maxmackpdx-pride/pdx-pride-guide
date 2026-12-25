import { lazy, Suspense, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Ticket } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useHearts } from "@/hooks/useHearts";
import { apiRequest } from "@/lib/queryClient";
import { boardCategories, type BoardPayload } from "@/lib/allBoards";
import { boardBrowseHref } from "@/lib/boardBrowseHref";
import { boardFeaturePosts } from "@/lib/boardFeatures";
import { eventPath } from "@shared/eventSlug";
import { placePath } from "@shared/placeSlug";
import { sceneModel } from "@/components/scenez/sceneModel";
import type { CommunitySummary } from "@shared/community";
import { getEventScheduleTiming, parsePacificDateTime } from "@shared/missedConnections";
import type { HubFollowedPlace } from "@shared/peopleHub";

const ResourceMark = lazy(()=>import("./MemberResourceMark"));
const GuestSpots = lazy(() => import("@/components/zaylist/GuestSpots"));
const day = new Intl.DateTimeFormat("en-US", {timeZone:"America/Los_Angeles", month:"short", day:"numeric", weekday:"short"});
type SavedEvent = {id:number; title:string; venueName:string; dateStart:string; dateEnd:string; image?:string|null};
type Records = {events:SavedEvent[]; places:HubFollowedPlace[]};
type Card = {key:string; label:string; title:string; href:string; subtitle?:string|null; image?:string|null; past?:boolean};
const read = async <T,>(path:string):Promise<T> => (await apiRequest("GET",path)).json();
const labels = {housing:"Our Haüz", gigz:"Gigz", mizzed:"Mizzed", giftz:"Glitz", sellz:"Glitz", outz:"Outzide"};

// Same account-scoped sources and visibility rules as the live Deck. A board save
// is a reference only. Never reconstruct a hidden or expired post from the cache.
export function useMemberDeck(now:number) {
  const {user} = useAuth();
  const hearts = useHearts();
  const records = useQuery({queryKey:["/api/hub/deck",user?.id], enabled:!!user,
    queryFn:()=>read<Records>("/api/hub/deck"), staleTime:0, refetchOnMount:"always"});
  const saves = useQuery({queryKey:["/api/boards/saved",user?.id], enabled:!!user,
    queryFn:()=>read<string[]>("/api/boards/saved"), staleTime:0});
  const scenes = useQuery({
    queryKey:["/api/communities",user?.id], enabled:!!user,
    queryFn:()=>read<CommunitySummary[]>("/api/communities"), staleTime:0, refetchOnMount:"always",
  });
  const keys = new Set(saves.data);
  for (const heart of hearts.data || []) {
    if (heart.kind==="board") keys.add(heart.ref);
  }
  const boards = boardCategories.filter(b=>[...keys].some(key=>key.startsWith(b.id+":")));
  const feeds = useQueries({queries:boards.map(b=>({
    queryKey:[b.endpoint,"all-boards",user?.id], queryFn:()=>read<BoardPayload>(b.endpoint),
    staleTime:0, enabled:!!user,
  }))});
  const cards = new Map<string,Card>();
  const saved = hearts.data || [];
  const posters = new Map(saved.filter(h=>h.kind==="event").map(h=>[Number(h.ref),h.image]));
  const events = [...(records.data?.events || [])].sort((a,b)=>a.dateStart.localeCompare(b.dateStart));
  for (const e of events) {
    const start = parsePacificDateTime(e.dateStart);
    const key = "event:"+e.id;
    cards.set(key, {key, label:"Eventz", title:e.title, href:eventPath(e.id,e.title), image:e.image || posters.get(e.id),
      subtitle:[start!=null && day.format(start),e.venueName].filter(Boolean).join(" · "),
      past:getEventScheduleTiming(e.dateStart,e.dateEnd,now)==="past"});
  }
  for (const p of records.data?.places || []) {
    const key = "place:"+p.id;
    cards.set(key, {key, label:"Placez", title:p.name, subtitle:p.neighborhood, image:p.imageUrl, href:placePath(p.id,p.name)});
  }
  for (const h of saved) {
    const key = h.kind+":"+h.ref;
    if (h.kind==="event" || h.kind==="board" || cards.has(key) || !/^\/(?![\/\\])/.test(h.href)) continue;
    const label = {place:"Placez", outz:"Outzide", resource:"Needz"}[h.kind];
    cards.set(key,{...h,key,label});
  }
  feeds.forEach((feed,i)=>{
    if (!user || !feed.data || feed.isError || !feed.isFetchedAfterMount) return;
    const board = boards[i];
    for (const post of boardFeaturePosts(board.id,feed.data,user.id)) {
      if (!keys.has(post.key) || post.isDemo) continue;
      cards.set(post.key,{key:post.key, title:post.title, image:post.photo, label:labels[board.id],
        subtitle:board.label, href:boardBrowseHref(board.id,"post="+post.id)});
    }
  });
  // The Scenez heart follows an active membership. Read the viewer’s current
  // projection instead of treating a pending invitation as a save.
  if (scenes.isFetchedAfterMount && scenes.isSuccess) for (const scene of scenes.data) {
    if (scene.viewerMembershipStatus!=="active" || !scene.viewerFollowing || !scene.viewerRole) continue;
    const key = "scene:"+scene.id;
    const model = sceneModel(scene);
    cards.set(key,{key,label:"Scenez",title:scene.name,image:model.logo,
      subtitle:model.kind,href:"/z/"+encodeURIComponent(scene.slug)});
  }
  const queries = [records,saves,hearts,scenes,...feeds];
  return {cards:[...cards.values()], loading:queries.some(q=>q.isLoading), failed:queries.some(q=>q.isError),
    retry:()=>queries.forEach(q=>{if (q.isError) void q.refetch();})};
}

function Artwork({card}:{card:Card}) {
  const [broken,setBroken] = useState(false);
  return <span className="deck-art" aria-hidden="true">
    <i>{card.label==="Needz"?"+":card.title.slice(0,1)}</i>
    {card.label==="Needz" && !broken && <Suspense fallback={null}>
      <ResourceMark name={card.title} broken={()=>setBroken(true)}/>
    </Suspense>}
    {card.label!=="Needz" && card.image && !broken && <>
      {card.label==="Eventz" && <img className="deck-fill" src={card.image} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
      <img src={card.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setBroken(true)}/>
    </>}
  </span>;
}

function Cards({cards}:{cards:Card[]}) {
  return <div className="deck-grid">{cards.map(card=>
    <Link key={card.key} className="deck-card" data-deck-world={card.label} href={card.href} state={{fromDrawer:true}}>
      <Artwork key={card.image} card={card}/>
      <small>{card.label}</small><strong>{card.title}</strong>
      {card.subtitle && <span className="deck-meta">{card.subtitle}</span>}
    </Link>)}</div>;
}

export function MemberDeck({deck,passes,filter,setFilter}:{
  deck:ReturnType<typeof useMemberDeck>;passes:string;filter:string;setFilter:(next:string)=>void;
}) {
  const {cards,loading,failed,retry} = deck;
  const labels = ["All", ...new Set(cards.map(c=>c.label))];
  const active = labels.includes(filter) ? filter : "All";
  const visible = active==="All" ? cards : cards.filter(c=>c.label===active);
  const upcoming = visible.filter(c=>!c.past);
  const past = visible.filter(c=>c.past).reverse();
  return <section className="hb-deck">
    <header><h2>Hearted</h2><span>{cards.length} saved</span></header>
    {failed && <p role="alert">Some saves couldn’t load. <button type="button" onClick={retry}>Retry</button></p>}
    {loading ? <p role="status">Loading saves…</p> : !failed && !cards.length &&
      <p>Heart a card to save it here. <Link href="/b?drawer=eventz" state={{fromDrawer:true}}>Browse Eventz</Link></p>}
    {labels.length>2 && <div className="deck-filters" role="group" aria-label="Filter saved cards">
      {labels.map(label=><button key={label} type="button" aria-pressed={active===label} onClick={()=>setFilter(label)}>{label}</button>)}
    </div>}
    {!!upcoming.length && <Cards cards={upcoming}/>}
    {!!past.length && <details className="deck-past" key={active} open={!upcoming.length}>
      <summary>Past events · {past.length}</summary><Cards cards={past}/>
    </details>}
    <Link className="deck-placez" href="/b?drawer=placez" state={{fromDrawer:true}}>Browse Placez</Link>
    <details className="deck-wallet">
      <summary><Ticket size={22} aria-hidden/>Guest passes<small>{passes}</small></summary>
      <Suspense fallback={<p role="status">Loading passes…</p>}><GuestSpots/></Suspense>
    </details>
  </section>;
}
