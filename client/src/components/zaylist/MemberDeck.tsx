import { useQueries, useQuery } from "@tanstack/react-query";
import { Heart, CalendarDays, Mountain, MapPin, Pin, BookOpen } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useHearts } from "@/hooks/useHearts";
import { apiRequest } from "@/lib/queryClient";
import { boardCategories, type BoardPayload } from "@/lib/allBoards";
import { boardBrowseHref } from "@/lib/boardBrowseHref";
import { boardFeaturePosts } from "@/lib/boardFeatures";
import { eventPath } from "@shared/eventSlug";
import { placePath } from "@shared/placeSlug";
import { parsePacificDateTime } from "@shared/missedConnections";
import type { HubFollowedPlace } from "@shared/peopleHub";
import "./member-deck.css";

type SavedEvent = {id:number; title:string; venueName:string; dateStart:string; dateEnd:string; image?:string|null};
type RecordSet = {events:SavedEvent[]; places:HubFollowedPlace[]};
type Card = {key:string; title:string; href:string; subtitle?:string|null; image?:string|null};
const load = async <T,>(path:string):Promise<T> => (await apiRequest("GET",path)).json();
const day = new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",weekday:"short"});
const icons = {Upcoming:CalendarDays,Placez:MapPin,Outzide:Mountain,Needz:BookOpen,Boardz:Pin,Past:CalendarDays};
type Category = keyof typeof icons;

function Rail({name,cards}:{name:Category;cards:Card[]}) {
  if (!cards.length) return null;
  const Icon=icons[name];
  const title=name==="Upcoming" || name==="Past" ? name+" events" : name;
  const rail=<ul aria-label={title}>
    {cards.map(card=><li key={card.key}>
      <a href={card.href}>
        <div className="zl-deck-art"><Icon size={36} aria-hidden/>
          {card.image && <img src={card.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>e.currentTarget.hidden=true}/>}
        </div>
        <strong>{card.title}</strong>
        {card.subtitle && <small>{card.subtitle}</small>}
      </a>
    </li>)}
  </ul>;
  return name==="Past" ? <details><summary>{title} · {cards.length}</summary>{rail}</details> :
    <section data-kind={name}><h3>{title} <span>{cards.length}</span></h3>{rail}</section>;
}

export default function MemberDeck(){
  const {user}=useAuth();
  const hearts=useHearts();
  const records=useQuery({queryKey:["/api/hub/deck",user?.id],enabled:!!user,
    queryFn:()=>load<RecordSet>("/api/hub/deck"),staleTime:0,refetchOnMount:"always"});
  const saves=useQuery({queryKey:["/api/boards/saved",user?.id],enabled:!!user,
    queryFn:()=>load<string[]>("/api/boards/saved"),staleTime:0});
  // Only fetch boards this member saved from. Use their existing filtered feeds
  // so hidden posts, blocks and expired records keep the board's visibility rules.
  const keys=new Set(saves.data||[]);
  const boards=boardCategories.filter(cat=>saves.data?.some(key=>key.startsWith(cat.id+":")));
  const feeds=useQueries({queries:boards.map(cat=>({
    queryKey:[cat.endpoint,"all-boards",user?.id],queryFn:()=>load<BoardPayload>(cat.endpoint),
    staleTime:0,enabled:!!user,
  }))});
  if (!user) return null;
  const groups:Record<Category,Card[]>={Upcoming:[],Placez:[],Outzide:[],Needz:[],Boardz:[],Past:[]};
  const saved=hearts.data||[];
  const eventHearts=new Map(saved.filter(h=>h.kind==="event").map(h=>[Number(h.ref),h]));
  const now=Date.now();
  const events=[...(records.data?.events||[])].sort((a,b)=>a.dateStart.localeCompare(b.dateStart));
  for(const e of events){
    const start=parsePacificDateTime(e.dateStart), end=parsePacificDateTime(e.dateEnd)??start;
    const old=end!=null && end<now, heart=eventHearts.get(e.id);
    groups[old?"Past":"Upcoming"].push({key:"event:"+e.id,title:e.title,
      href:eventPath(e.id,e.title),image:e.image||heart?.image,
      subtitle:[start!=null && day.format(start),e.venueName].filter(Boolean).join(" · ")});
  }
  groups.Past.reverse();
  const places=new Set<string>();
  for(const p of records.data?.places||[]){
    places.add(String(p.id));
    groups.Placez.push({key:"place:"+p.id,title:p.name,subtitle:p.neighborhood,image:p.imageUrl,href:placePath(p.id,p.name)});
  }
  for(const h of saved){
    if(h.kind==="event" || (h.kind==="place" && places.has(h.ref)) || !/^\/(?![\/\\])/.test(h.href))continue;
    const group={place:"Placez",outz:"Outzide",resource:"Needz",board:"Boardz"} as const;
    groups[group[h.kind]].push({...h,key:h.kind+":"+h.ref});
  }
  feeds.forEach((feed,i)=>{
    if(!feed.data)return;
    const board=boards[i];
    for(const post of boardFeaturePosts(board.id,feed.data,user.id)){
      if(!keys.has(post.key))continue;
      groups[board.id==="outz"?"Outzide":"Boardz"].push({key:post.key,title:post.title,image:post.photo,
        subtitle:board.label,href:boardBrowseHref(board.id,"post="+post.id)});
    }
  });
  const queries=[records,saves,hearts,...feeds];
  return <div className="zl-deck">
    {queries.some(q=>q.isError) && <p role="alert">Some saves couldn’t load. <button className="zl-btn" onClick={()=>queries.forEach(q=>{if(q.isError)void q.refetch();})}>Retry</button></p>}
    {queries.some(q=>q.isLoading) ? <p role="status">Loading your deck…</p> :
      !queries.some(q=>q.isError) && !Object.values(groups).some(g=>g.length) &&
      <p className="zl-note"><Heart size={16} aria-hidden/> Heart a card to save it in your Deck.</p>}
    {(Object.keys(groups) as Category[]).map(name=><Rail key={name} name={name} cards={groups[name]}/>)}
  </div>;
}
