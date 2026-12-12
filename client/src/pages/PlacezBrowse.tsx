import {useAuth} from '@/context/AuthContext';
import {usePageSeo} from '@/hooks/usePageSeo';
import RoomBackground from "@/components/RoomBackground";
import CardBrowse,{type BrowseCardSize} from '@/components/places/CardBrowse';
import CardSizeSlider from '@/components/places/CardSizeSlider';
import {useRef,useState,type CSSProperties} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Coffee,Utensils,Wine,Compass,Flame,Search,ArrowRight,Heart,MapPin,Share2,SlidersHorizontal,Sparkles,X,ChevronLeft,ChevronRight} from 'lucide-react';
import {apiRequest} from '@/lib/queryClient';
import {isPlacezType} from '@shared/directoryTheme';
import {directoryResourceName} from '@/lib/directoryResources';
import NativePlacezFace from '@/components/placez/NativePlacezFace';
import PlaceModal from '@/components/PlaceModal';
import AuthModal from '@/components/AuthModal';
import type {Business} from './Directory';
import LockedCardSlot from '@/components/places/LockedCardSlot';
import PlacesPageSwitch from '@/components/places/PlacesPageSwitch';
import PlacezBoardFeed from '@/components/places/PlacezBoardFeed';
import PlacezDrawer from '@/components/places/PlacezDrawer';
import { pacificCalendarDate } from '@shared/missedConnections';
import { DrawerTop } from '@/components/drawers';
import { DRAWER_TIME_FILTERS, EMPTY_DRAWER_FILTERS, eventMatchesAnyTime, eventMatchesTags, placeMatchesCategories, type DrawerFilterState } from '@shared/drawerFilters';
import {RailHeader,SmallRail} from '@/components/places/RailBrowse';
import '@/components/places/PlacezLanding.css';
import '@/components/places/PlacezReferenceHeader.css';

import {Link} from 'wouter';
import {useToast} from '@/hooks/use-toast';
import {usePlacezClock} from '@/components/placez/usePlacezClock';
import {requestPlacezPage} from '@/components/placez/nativeModel';
import {matchesSearch, searchable, pacificTime, scheduledNow} from '@/components/placez/placezDiscovery';
import {openPlaceShare} from '@/components/placez/placezShare';
import {sharePageLink, shareToastTitle} from '@/lib/shareEvent';
import {placePath} from '@shared/placeSlug';
import {DIRECTORY_TYPE_LABELS} from '@shared/directoryTheme';
import './PlacezBrowse.css';

const FILTERS = [
  {id:'coffee',name:'Coffee & conversation',short:'Coffee',color:'#2BFF00',Icon:Coffee},
  {id:'food',name:'Something good to eat',short:'Food',color:'#FF7B00',Icon:Utensils},
  {id:'night',name:'A night out',short:'Night out',color:'#FF1FA0',Icon:Wine},
  {id:'different',name:'Something different',short:'More',color:'#00FFFF',Icon:Compass},
  {id:'adult',name:'Adult',short:'Adult',color:'#BB8BFF',Icon:Flame},
];
const DISCOVER_ORDER=[5,30,2,3,31,23,9];
const group = (p:Business) => p.type==='cafe' ? 'coffee' : p.type==='restaurant' ? 'food' :
  ['bar','venue'].includes(p.type) ? 'night' : 'different';
const inFilter = (p:Business,f:string) => f==='adult'
  ? /\b(adult|strip|sex club)\b|\b21\+/i.test([p.description,p.name].join(' '))
  : group(p)===f;
const rank = (p:Business) => {
  const pos = DISCOVER_ORDER.indexOf(p.id);
  return pos < 0 ? DISCOVER_ORDER.length : pos;
};

type PlacezBrowseProps = {
  embedded?: boolean;
  initialType?: string;
  params?: Record<string, string | undefined>;
};

export default function PlacezBrowse({embedded=false, initialType=''}: PlacezBrowseProps = {}){
  "use memo";
  usePageSeo('Our PlaceZ | Zaylist','Discover and follow Portland venues, businesses, and community places.',{skip:embedded});
  const {user}=useAuth();
  const {toast}=useToast();
  const now=usePlacezClock();
  const time=pacificTime(now);
  const resultHeading=useRef<HTMLHeadingElement>(null);
  const rail=useRef<HTMLDivElement>(null);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('');
  const [tab,setTab]=useState('places');
  const [auth,setAuth]=useState(false);
  const [active,setActive]=useState<Business|null>(null);
  const [cardSize,setCardSize]=useState<BrowseCardSize>('small');
  const [drawerFilters,setDrawerFilters]=useState<DrawerFilterState>(EMPTY_DRAWER_FILTERS);
  const [selectedDate,setSelectedDate]=useState<string|null>(null);
  const [options,setOptions]=useState(false);
  const [area,setArea]=useState('');
  const [kind,setKind]=useState(()=>embedded && isPlacezType(initialType) && initialType!=='campground' ? initialType : '');
  const [owned,setOwned]=useState(false);
  const [following,setFollowing]=useState(false);
  const [hours,setHours]=useState(false);
  const [order,setOrder]=useState('discover');
  const [all,setAll]=useState(false);
  const result=useQuery<Business[]>({
    queryKey:['/api/directory','browse',user?.id],
    queryFn:async()=>{
      const response = await apiRequest('GET','/api/directory');
      const data = await response.json();
      if(!Array.isArray(data)) throw Error('Directory unavailable');
      return data;
    },staleTime:60000,refetchOnMount:'always',
  });
  const detail=useQuery<Business>({
    queryKey:['/api/directory',active?.id,user?.id],
    queryFn:()=>apiRequest('GET','/api/directory/'+active!.id).then(r=>r.json()),
    enabled:!!active,staleTime:30000,
  });
  const places=(result.data||[]).filter(p=>p.status!=='CLOSED' && isPlacezType(p.type) && p.type!=='campground' && !directoryResourceName(p));
  const saved=places.filter(p=>p.isFollowing);
  const terms=searchable(query).split(' ').filter(Boolean);
  const selected=FILTERS.find(f=>f.id===filter);
  const kinds=Array.from(new Set(places.map(p=>p.type))).sort();
  const areas=Array.from(new Set(places.map(p=>p.neighborhood).filter((a):a is string=>!!a))).sort();
  const categories=places.filter(p=>placeMatchesCategories(p,drawerFilters.categories)||!drawerFilters.categories.length);
  const drawerEvents=categories.flatMap(p=>p.upcomingEvents||[]).filter((e,i,items)=>items.findIndex(x=>x.id===e.id)===i);
  const {tags,times}=drawerFilters;
  const eventFilters=!!(selectedDate||times.length||tags.length);
  const nextUpcoming=(p:Business)=>(p.upcomingEvents||[]).filter(e=>Date.parse(e.dateEnd||e.dateStart)>=now)
    .sort((a,b)=>Date.parse(a.dateStart)-Date.parse(b.dateStart))[0];
  const upcomingSaved=saved.flatMap(p=>{const next=nextUpcoming(p);return next?[{p,next}]:[];})
    .sort((a,b)=>Date.parse(a.next.dateStart)-Date.parse(b.next.dateStart));
  const candidates=categories.filter(p=>
    (!kind||p.type===kind) && (!area||area===p.neighborhood) &&
    (!owned||p.queerOwned) && (!following||p.isFollowing) &&
    (!hours||scheduledNow(p,time)) && matchesSearch(p,terms) &&
    (!eventFilters||(p.upcomingEvents||[]).some(event=>
      (!selectedDate||pacificCalendarDate(event.dateStart)===selectedDate) &&
      (!times.length||eventMatchesAnyTime(event,times)) &&
      (!tags.length||eventMatchesTags(event as never,tags))
    ))
  );
  const shown=candidates.filter(p=>!filter||inFilter(p,filter)).sort((a,b)=>{
    if(order==='az') return a.name.localeCompare(b.name);
    if(order==='upcoming') {
      const first=nextUpcoming(a),second=nextUpcoming(b);
      if(first||second) return first&&second?Date.parse(first.dateStart)-Date.parse(second.dateStart):first?-1:1;
    }
    if(terms.length) {
      const term=terms.join(' ');
      const relevance=(p:Business)=>searchable(p.name).startsWith(term)?0:searchable(p.name).includes(term)?1:2;
      const diff=relevance(a)-relevance(b);
      if(diff) return diff;
    }
    return rank(a)-rank(b);
  });
  const limit=5;
  const featured=shown.slice(0,limit);
  const refined=!!(area||kind||owned||hours||following||order!=='discover'||eventFilters||drawerFilters.categories.length);
  const filtered=!!(terms.length||filter||refined);
  const grid=filtered||all||cardSize==='wide';
  const reset=()=>{
    setQuery('');setFilter('');setArea('');setKind('');setOwned(false);setHours(false);
    setFollowing(false);setOrder('discover');setAll(false);setDrawerFilters(EMPTY_DRAWER_FILTERS);setSelectedDate(null);
  };
  const openMatch=()=>{
    if (!shown.length) return;
    const place=shown[Math.floor(Math.random()*shown.length)];
    requestPlacezPage(place.id,1);
    setActive(place);
  };
  const share=async(p:Business)=>{
    if(openPlaceShare(p))return;
    try{
      const result=await sharePageLink(placePath(p.id,p.name),p.name);
      toast({title:shareToastTitle(result,'venue')});
    }catch(error){
      if((error as DOMException)?.name!=='AbortError') toast({title:'Could not share venue',variant:'destructive'});
    }
  };
  const shiftRail=(direction:number)=>{
    const el=rail.current;
    if(!el)return;
    const end=el.scrollWidth-el.clientWidth;
    const step=(el.firstElementChild?.clientWidth||360)+16;
    const left=direction<0&&el.scrollLeft<=2?end:direction>0&&el.scrollLeft>=end-2?0:el.scrollLeft+direction*step;
    el.scrollTo({left,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  const nativeCard=(p:Business,size:'wide'|'small')=>
    <LockedCardSlot key={p.id} size={size}>
      <NativePlacezFace place={p} size={size} onOpen={()=>setActive(p)} onRequireAuth={()=>setAuth(true)}/>
    </LockedCardSlot>;
  const card=(p:Business,size:'wide'|'small')=>
    <div className="pl-listing" key={p.id} data-size={size}>
      {nativeCard(p,size)}
      <div className="pl-listing-actions">
        <Link href={'/placez/map?mode=mapz&place='+p.id} aria-label={'View '+p.name+' on the map'}>
          <MapPin size={14} aria-hidden="true"/><span>{p.neighborhood||'View map'}</span>
        </Link>
        <button type="button" aria-label={'Share '+p.name} onClick={()=>share(p)}><Share2 size={16} aria-hidden="true"/></button>
      </div>
    </div>;
  const groups=FILTERS.map(g=>({...g,items:candidates.filter(p=>inFilter(p,g.id))}));
  const Root=embedded?'section':'main';
  return <Root className={embedded?'pl-page pl-native pl-production pl-find pl-embedded':'pl-page pl-native pl-production room-shader-page pl-find'}
    aria-label={embedded?'Placez':undefined}>
    {embedded ? <img className="pl-embedded-logo" src="/brand/tour/rev4/placez.webp" alt="Placez" width={1096} height={720} decoding="async"/> : <>
      <RoomBackground room="placez"/>
      <header className="pl-hero pl-centered-hero">
        <h1 className="sr-only">Our PlaceZ. Your city. Your people.</h1>
        <img className="pl-centered-hero__art" src="/brand/family/our-placez.svg" alt="Our PlaceZ" width={1672} height={941} fetchPriority="high" decoding="async"/>
        <PlacesPageSwitch active="placez"/>
      </header>
    </>}
    <div className="pl-body">
      <div className="pl-content-switch">
        <div className="pl-content-tabs" role="tablist" aria-label="Choose PlaceZ content">
          {[['places','Discover'],['board','Boardz posts']].map(([id,label],i)=>
            <button key={id} role="tab" id={'pl-tab-'+id} aria-selected={tab===id} aria-controls={'pl-panel-'+id}
              tabIndex={tab===id?0:-1} onClick={()=>setTab(id)}
              onKeyDown={e=>{
                if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
                  e.preventDefault();
                  const next=e.key==='Home'?'places':e.key==='End'?'board':i?'places':'board';
                  setTab(next);document.getElementById('pl-tab-'+next)?.focus();
                }
              }}>{label}</button>)}
        </div>
        <a href="/directory/a-z" className="pl-catalog" aria-label="Every place, A to Z">A–Z <ArrowRight size={15}/></a>
      </div>
      {tab==='board'?<div id="pl-panel-board" role="tabpanel" aria-labelledby="pl-tab-board">
        <PlacezBoardFeed onRequireAuth={()=>setAuth(true)}/>
      </div>:<div id="pl-panel-places" role="tabpanel" aria-labelledby="pl-tab-places">
        <div className="pl-lookup">
          <form className="pl-search" role="search" onSubmit={e=>{e.preventDefault();resultHeading.current?.focus();}}>
            <Search size={19} aria-hidden="true"/>
            <input type="search" aria-label="Search PlaceZ" placeholder="Name, vibe or neighborhood" value={query} onChange={e=>setQuery(e.target.value)}/>
            {query?<button type="button" aria-label="Clear search" onClick={()=>setQuery('')}><X size={18}/></button>:
              <button type="submit" aria-label="Show matching places"><ArrowRight size={18}/></button>}
          </form>
          <button className="pl-options" type="button" aria-expanded={options} aria-controls="pl-more-options"
            aria-label="Filter and sort places" data-active={refined} onClick={()=>setOptions(!options)}>
            <SlidersHorizontal size={20}/>
          </button>
        </div>
        <div id="pl-more-options" hidden={!options}>
          <div className="pl-refine">
            <label>Neighborhood<select value={area} onChange={e=>setArea(e.target.value)}>
              <option value="">All areas</option>{areas.map(a=><option key={a}>{a}</option>)}
            </select></label>
            <label>Type<select value={kind} onChange={e=>{if(embedded)setFilter('');setKind(e.target.value);}}>
              <option value="">All places</option>{kinds.map(k=><option key={k} value={k}>{DIRECTORY_TYPE_LABELS[k]||k}</option>)}
            </select></label>
            <label>Sort by<select value={order} onChange={e=>setOrder(e.target.value)}>
              <option value="discover">Recommended</option><option value="az">Name, A–Z</option><option value="upcoming">Next event</option>
            </select></label>
          </div>
          <div className="pl-checks">
            <label><input type="checkbox" checked={hours} onChange={e=>setHours(e.target.checked)}/>Open by posted hours</label>
            <label><input type="checkbox" checked={owned} onChange={e=>setOwned(e.target.checked)}/>Queer-owned</label>
          </div>
          {hours&&<p className="pl-hint">Based on weekly hours in Portland. Special hours can vary.</p>}
          {embedded && options && <>
            <CardSizeSlider value={cardSize} onChange={setCardSize} accent="var(--neon-cyan)"/>
            <DrawerTop events={drawerEvents} selectedDate={selectedDate} onSelectDate={date=>setSelectedDate(date||null)}
              filters={drawerFilters} onFiltersChange={setDrawerFilters} filterGroups={['time']}
              upcomingTitle={null} countdown={false} filtersTitle="Events at these places"/>
          </>}
        </div>
        <div className="pl-vibes" role="group" aria-label="What are you in the mood for?">
          {groups.map(g=><button key={g.id} title={g.name} aria-label={g.name} style={{'--category':g.color} as CSSProperties}
            aria-pressed={filter===g.id} onClick={()=>{if(embedded)setKind('');setFilter(filter===g.id?'':g.id);}}>
            <g.Icon size={20} aria-hidden="true"/>{g.short}
          </button>)}
          <button aria-pressed={following} aria-label="Saved places" onClick={()=>user?setFollowing(!following):setAuth(true)}>
            <Heart size={20} fill={following?'currentColor':'none'} aria-hidden="true"/>Saved
          </button>
        </div>
        {result.isLoading&&<p role="status">Loading your places…</p>}
        {result.isError&&<p role="alert">Places could not load. <button onClick={()=>result.refetch()}>Try again</button></p>}
        <div className="pl-results-top">
          <h2 ref={resultHeading} tabIndex={-1}>{selected?.short||(following?'Saved':grid?'Explore':embedded?'Featured':'Discover')}</h2>
          <span aria-live="polite">{shown.length} {shown.length===1?'place':'places'}</span>
          {filtered?<button onClick={reset}>Clear all <X size={14}/></button>:null}
          {shown.length>0&&<button className="pl-surprise" onClick={openMatch}><Sparkles size={16}/>Surprise me</button>}
        </div>
        {refined&&<button className="pl-summary" onClick={()=>setOptions(!options)} aria-expanded={options} aria-controls="pl-more-options">
          {[area,kind&&DIRECTORY_TYPE_LABELS[kind],hours&&'Posted hours',owned&&'Queer-owned',
            following&&'Saved',selectedDate,embedded ? DRAWER_TIME_FILTERS.filter(t=>times.includes(t.id)).map(t=>t.label).join(', ')
              : !!(tags.length||times.length||drawerFilters.categories.length)&&'Drawer filters',
            order==='az'?'A–Z':order==='upcoming'?'Next event':''].filter(Boolean).join(' · ')}
        </button>}
        {result.isSuccess&&!shown.length&&<div className="pl-none">
          <h3>{following&&!saved.length?'No saved places yet.':'No matches here.'}</h3>
          <p>{following&&!saved.length?'Tap a heart to save a place.':hours?'Places with missing or unclear hours are excluded.':'Try a different area or a broader search.'}</p>
          {filtered?<button onClick={reset}>Browse all places</button>:<a href="/directory/a-z">Open the A–Z directory</a>}
        </div>}
        {shown.length>0&&(grid?
          <section className="pl-browse">
            {!filtered&&all&&cardSize==='small'&&<button className="pl-browse-back" onClick={()=>setAll(false)}>Browse by mood</button>}
            <CardBrowse items={shown} scope={JSON.stringify([query,filter,kind,area,hours,following,owned,order,selectedDate,drawerFilters])}
              label="PlaceZ" renderCard={card} size={cardSize} onSizeChange={setCardSize}/>
          </section>:
          <>
            <section className="pl-discover" aria-label="Featured places">
              <div className="pl-wide-rail" ref={rail} tabIndex={0} aria-label="Featured places, swipe to explore">
                {featured.map(p=><div className="pl-wide-slot" key={p.id}>{card(p,'wide')}</div>)}
              </div>
              {featured.length>1&&<div className="pl-feature-controls">
                <button aria-label="Previous places" onClick={()=>shiftRail(-1)}><ChevronLeft size={19}/></button>
                <button onClick={()=>setAll(true)}>Browse all {shown.length} places</button>
                <button aria-label="Next places" onClick={()=>shiftRail(1)}><ChevronRight size={19}/></button>
              </div>}
            </section>
            <section className="pl-browse">
              <div className="pl-section-title"><h2>IN YOUR CITY <i>///</i></h2></div>
              <div className="pz-rails">
                {groups.map(g=>g.items.length?<section key={g.id} aria-label={g.name}>
                  <RailHeader name={g.name} color={g.color} count={g.items.length} action="See all" onFilter={()=>{
                    setFilter(g.id);resultHeading.current?.focus();resultHeading.current?.scrollIntoView({block:'start'});
                  }}/>
                  <SmallRail label={g.name+' places'}>{g.items.slice(0,6).map(p=>card(p,'small'))}</SmallRail>
                </section>:null)}
              </div>
            </section>
          </>)}
      </div>}
      {!embedded && <footer className="pl-footer">
        <small className="pl-az-link"><a href="/directory/a-z">Every place, A–Z</a> · </small>
        <small className="pl-photo-credit">Skyline: <a href="https://commons.wikimedia.org/wiki/File:Portland_Skyline_glow_July_2017_pan_-_Oregon.jpg">M.O. Stevens (2017)</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Modified: Xerox/blueprint treatment, also CC BY-SA 4.0.</small>
      </footer>}
    </div>
    {!embedded && <PlacezDrawer accent="var(--neon-cyan)"
      top={<DrawerTop events={drawerEvents} selectedDate={selectedDate} onSelectDate={date=>setSelectedDate(date||null)}
        filters={drawerFilters} onFiltersChange={setDrawerFilters}/>}
      filters={<CardSizeSlider value={cardSize} onChange={setCardSize} accent="var(--text-hi)"/>}
      upcoming={upcomingSaved.length?<div className="pz-drawer-rail">
        {upcomingSaved.map(({p})=><div className="pz-drawer-bare" key={p.id}>{nativeCard(p,'wide')}</div>)}
      </div>:<p className="pz-drawer-empty">Nothing coming up at your saved places yet.</p>}
      saved={saved.length?<div className="pz-drawer-saved">
        {FILTERS.filter(g=>saved.some(p=>group(p)===g.id)).map(g=>
          <div className="pz-drawer-saved__group" key={g.id} style={{'--category':g.color} as CSSProperties}>
            <h4>{g.name}</h4>
            <div className="pz-drawer-saved__cards">{saved.filter(p=>group(p)===g.id).map(p=>nativeCard(p,'small'))}</div>
          </div>)}
      </div>:<p className="pz-drawer-empty">Use a card’s heart to follow your places.</p>}/>}
    {active&&<PlaceModal place={detail.data?.id===active.id?detail.data:active} onClose={()=>setActive(null)} onRequireAuth={()=>setAuth(true)}/>}
    {auth&&<AuthModal portalTargetSelector=".placez-fullscreen[open]" onClose={()=>setAuth(false)} defaultTab="register"/>}
  </Root>;
}
