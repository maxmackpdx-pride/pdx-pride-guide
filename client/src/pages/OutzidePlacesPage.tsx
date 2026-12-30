import {useBuddyHeart} from "@/components/outz/BuddySheet";
import type { DestinationCardProps } from '@/components/outz/MapDestinationCommunity';
import TaborPanorama from "@/components/outz/TaborPanorama";
import BuddyHosting,{UpcomingOutdoorEvents} from "@/components/outz/BuddyHosting";
import {usePageSeo} from '@/hooks/usePageSeo';
import RoomBackground from "@/components/RoomBackground";
import {CardStage} from '@/components/cards/CardStage';
import {useOpenCardClose} from '@/hooks/useOpenCardClose';
import '@/components/places/InlinePlacesDetails.css';
import OutzAlphabet from '@/components/outz/native/OutzAlphabet';
import {type OutzAlphabetRange} from '@shared/outzAlphabet';
import type { BuddyPreference, DestinationCounts, OutzCounts } from "@shared/outzBuddy";
import {Search,ArrowRight,ExternalLink,Route,Users,Compass,MapPin,Share2,X} from 'lucide-react';
import { destinationBrowseLists, destinationIdentity, OUTZ_BROWSE_COLORS as COLORS } from '@/lib/outzDestinationBrowse';
import {useOutzArtwork,OutzArtworkCredit,type OutzArtworkRecord} from '@/components/outz/native/OutzArtworkCredit';
import CardBrowse,{type BrowseCardSize} from '@/components/places/CardBrowse';
import CardSizeSlider from '@/components/places/CardSizeSlider';
import {lazy,Suspense,useLayoutEffect,useState,useRef,useId,type CSSProperties} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Link,useLocation} from 'wouter';
import {outzPlacesWithCatalog,type OutzBrowseCatalogRow,type OutzSnapshot,type OutzPlace as Place} from '@shared/outz';
import {apiRequest} from '@/lib/queryClient';
import {useAuth} from '@/context/AuthContext';
import AuthModal from '@/components/AuthModal';
import {useToast} from '@/hooks/use-toast';
import PlacesPageSwitch from '@/components/places/PlacesPageSwitch';
import { DiscoveryWordmark } from '@/components/drawers/DiscoveryWordmark';
import PlacezDrawer from '@/components/places/PlacezDrawer';
import { OutzDestinationAccess } from '@/components/outz/OutzDestinationAccess';
import { OutzideDrawerContent } from '@/components/outz/OutzideDrawer';
import {RailHeader,SmallRail} from '@/components/places/RailBrowse';
import LockedCardSlot from '@/components/places/LockedCardSlot';
import {OutzClosed,OutzHero,OutzWaypoint,CampWaypoint,type OutzEntry} from '@/components/outz/native/NativeOutzideFace';
import fallsPhoto from '@/components/outz/native/art/silver-falls-640.webp';
import { DestinationDirections } from '@/components/events/EventDirections';
import {directionsFor} from '@/components/placez/activity';
import {sharePageLink,shareToastTitle} from '@/lib/shareEvent';
import type {BoardPost} from '@/lib/allBoards';
import BoardBrowseCard from '@/components/board/BoardBrowseCard';
import {outzWallToBoardPost,outzBoardIntent,type OutzBoardPost} from '@/lib/outzBoardPost';
import OutzPlace from './OutzPlace';
import { isValidBeachId } from '@shared/riverBrats';
const BeachCardSection = lazy(() => import('./NudeBeaches').then(module => ({default: module.BeachCardSection})));
import '@/components/outz/native/OutzidePlacesPage.css';
import './OutzidePlacesNative.css';
const GROUPS=[{id:'trails',label:'Trails, Parks & Snow',kind:'trail',kinds:['trail','dayuse','winter']},{id:'water',label:'Water & Beaches',kind:'beach',kinds:['beach','spring','fishing','boating']},{id:'camping',label:'Camping & Stays',kind:'camp',kinds:['camp','coastcamp','watercamp','stay']},{id:'atv',label:'ATV / OHV',kind:'atv',kinds:['atv']}];
type CatalogRow=OutzBrowseCatalogRow&{photo?:{src?:string;url?:string}};
function entryFor(place:Place,photo:CatalogRow|undefined,counts:DestinationCounts|undefined,artwork:OutzArtworkRecord|undefined):OutzEntry{
 const identity = destinationIdentity(place.name, place.kind, photo?.kind);
 const silver = identity.artworkId === 'silver-falls', rooster = identity.artworkId === 'rooster-rock';
 return {id:'topographic',style:place.name,name:identity.name,location:silver?'Silverton, Oregon':rooster?'Corbett, Oregon':place.sourceName,kind:identity.kind,layeredFalls:silver,approvedArtworkId:artwork&&!silver?place.id:undefined,artworkLandscapePosition:artwork?.landscapePosition,image:silver?fallsPhoto:artwork?.src|| (rooster?'/outzide-native/rooster-rock-screenprint-v1.png':photo?.photo?.src?(photo.photo.src.startsWith('/')?photo.photo.src:'/outzide-map/'+photo.photo.src):photo?.photo?.url||''),photoAlt:place.name,lat:photo?.lat,lng:photo?.lng,accent:'#FF7B00',categoryAccent:identity.categoryAccent,waypointKind:identity.waypointKind,postCounts:counts?{Carpool:counts.carpool,Mizzed:counts.mizzed,'Buddy Finder':counts.buddy}:undefined};
}
const destinationActions = [
  {name:'Outzide', Icon:Compass}, {name:'People', Icon:Users}, {name:'Rides', Icon:Route}, {name:'Directions', Icon:MapPin},
] as const;
type DestinationAction = typeof destinationActions[number]['name'];
type WallIntent = 'ride' | 'missed' | 'buddy' | null;

function Expanded({place,entry,initial,draft,initialBuddyFilter,wallPostId,onClose,onMarkRead,followed,onFollow}:{place:Place;entry:OutzEntry;initial:string;draft?:string;initialBuddyFilter?:BuddyPreference|null;wallPostId?:string;onClose:()=>void;onMarkRead?:()=>void;followed:boolean;onFollow:()=>void}){
 "use memo";
 const {dialogRef:dialog,requestClose}=useOpenCardClose(onClose);
 const {toast}=useToast();
 const share=async()=>{
   if((window as any).ZayShare)return (window as any).ZayShare.open({world:"outzide",id:place.id,title:entry.name,detail:entry.location,image:entry.image});
   try{const result=await sharePageLink(`/outzide/share/${encodeURIComponent(place.id)}`,entry.name);toast({title:shareToastTitle(result)});}
   catch(reason){if((reason as DOMException)?.name!=='AbortError')toast({title:'Could not share this destination',variant:'destructive'});}
 };
 const beach=isValidBeachId(place.id)?place.id:null;
 const [panel,setPanel]=useState<DestinationAction|null>(() => {
   if(initial==='Carpool'||initial==='Rides') return 'Rides';
   if(['People','Mizzed','Buddy Finder','Beach community'].includes(initial)) return 'People';
   return initial==='Your Trip'?'Outzide':null;
 });
 const [boardIntent,setBoardIntent]=useState<WallIntent>(initial==='Carpool'?'ride':initial==='Mizzed'?'missed':initial==='Buddy Finder'?'buddy':null);
 const panelId=useId();
 const mapId=useId();
 const wallRef=useRef<HTMLDivElement>(null);
 const panelRef=useRef<HTMLElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>{
   if(initial==='Conditions'||wallPostId)return;
   const target=initial==='Wall'?wallRef.current:panelRef.current;
   target?.scrollIntoView({block:'start'});
 },[initial,wallPostId]);
 function choose(next: DestinationAction|null) {
   setPanel(next);
   setBoardIntent(null);
 }
 const beachSection=(section:'conditions'|'trip'|'community')=>beach&&<Suspense fallback={<p role="status">Loading beach details…</p>}>
   <BeachCardSection beachId={beach} section={section}/>
 </Suspense>;
 const weather=useQuery<{data:OutzSnapshot;stale:boolean}>({queryKey:['/api/outz'],refetchInterval:20*60_000});
 const reading=weather.data?.data.destinations.find(d=>d.id===place.id);
 const known=reading??weather.data?.data.catalog.find(p=>p.id===place.id)??weather.data?.data.communityStays.find(p=>p.id===place.id);
 const lat=entry.lat??known?.lat??null, lng=entry.lng??known?.lng??null;
 const directions=directionsFor(lat,lng);
 const stamp=weather.data?.data.fetchedAt;
 return (
   <div ref={dialog} role="dialog" aria-modal="true" tabIndex={-1} className="outz-native-dialog" data-card-family="outzide" data-testid="outz-destination-card" aria-label={place.name}>
     <div className="outz-native-expanded" style={{'--oz-category':entry.categoryAccent,'--oz-accent':entry.accent} as CSSProperties}>
       <div className="outz-family-toolbar">
         <button type="button" className="outz-family-share" aria-label="Share destination" onClick={()=>void share()}><Share2 size={18}/></button>
         <button type="button" className="outz-native-close" aria-label="Close card" onClick={requestClose}>×</button>
       </div>
       <div className="outz-expanded-scroll">
         {place.id === "mount-tabor" ? <TaborPanorama entry={entry}
           reading={weather.data?.stale || !stamp || Date.now()-Date.parse(stamp)>20*60_000 ? undefined : reading}
           onTrip={node => {
             trigger.current = node;
             choose("Outzide");
             requestAnimationFrame(() => {
               panelRef.current?.scrollIntoView({block:"start"});
               panelRef.current?.focus({preventScroll:true});
             });
           }} /> : <header className="outz-native-expanded-hero">
           <OutzHero entry={entry}/><CampWaypoint entry={entry}/>
           <div className="outz-expanded-identity"><h1>{entry.name}</h1>{entry.location.toLowerCase()!==entry.name.toLowerCase()&&<small>{entry.location}</small>}<p>{entry.kind}</p></div>
         </header>}
         <div className="outz-expanded-readings" aria-label="Destination snapshot"><div><b>Weather</b><span>{reading?.airTempF!=null?`${Math.round(reading.airTempF)}°F`:'Unavailable'}</span></div><div><b>Wind</b><span>{reading?.wind||'Unavailable'}</span></div><div><b>Access</b><span>{place.sourceStatus||'Check official source'}</span></div></div><div className="outz-expanded-freshness" role="status">{weather.isPending?'Loading conditions…':weather.isError?<><span>Could not refresh conditions. </span><button onClick={()=>weather.refetch()}>Try again</button></>:null}{reading&&stamp?<p>{weather.data?.stale||Date.now()-Date.parse(stamp)>20*60_000?'Last known snapshot':'Snapshot updated'} <time dateTime={stamp}>{new Date(stamp).toLocaleString()}</time>. Check the official source before travel.</p>:weather.isSuccess?<p>No conditions available for this destination. Check the official source before travel.</p>:null}{place.officialUrl&&<a href={place.officialUrl} target="_blank" rel="noopener noreferrer">Official destination information ↗</a>}</div>
         <OutzPlace initialBuddyFilter={initialBuddyFilter} initialPostBody={draft} wallPostId={wallPostId} placeSlug={place.slug} embedded boardIntent={boardIntent}
           renderSections={({conditions,trip,directions:locator,wall})=><>
             <OutzDestinationAccess placeId={place.id} officialUrl={place.officialUrl}>
               <div className="outz-native-sections" data-section="Conditions">{conditions}{beachSection('conditions')}</div>
             </OutzDestinationAccess>
             <div className="outz-family-actions" role="group" aria-label="Destination actions">
               {destinationActions.map(({name,Icon})=><button type="button" key={name}
                 aria-expanded={panel===name} aria-controls={panel===name?panelId:undefined}
                 onClick={e=>{trigger.current=e.currentTarget;choose(panel===name?null:name);}}>
                 <span><Icon size={20}/></span>{name}
               </button>)}
             </div>
             {panel&&<section ref={panelRef} tabIndex={-1} id={panelId} className="outz-action-panel outz-native-sections" aria-label={panel}>
               <button type="button" className="outz-panel-close" aria-label={`Close ${panel}`}
                 onClick={()=>{choose(null);trigger.current?.focus();}}><X size={17}/></button>
               <h2 className="outz-panel-heading">{panel==='Outzide'?'Your trip':panel}</h2>
               {panel==='Outzide'&&<>{trip}{beachSection('trip')}</>}
               {panel==='People'&&<>
                 <BuddyHosting place={place} onIntent={setBoardIntent}/>
                 {beach&&<details open={initial==='Beach community'||undefined}><summary>Beach community</summary>{beachSection('community')}</details>}
               </>}
               {panel==='Rides'&&<>
                 <UpcomingOutdoorEvents place={place.id} rides/>
                 <button type="button" onClick={()=>setBoardIntent('ride')}>Destination carpool posts{entry.postCounts?` (${entry.postCounts.Carpool})`:''}</button>
               </>}
               {panel==='Directions'&&<>
                 <div id={mapId}>{locator}</div>
                 {directions?<DestinationDirections venueName={entry.name} address={`${lat}, ${lng}`} lat={lat} lng={lng}
                   mapHref={'#'+mapId} mapLabel="Destination map" google={directions.google} apple={directions.apple}/>:
                   place.officialUrl&&<a href={place.officialUrl} target="_blank" rel="noreferrer">Official arrival information ↗</a>}
               </>}
               {boardIntent&&<>
                 <button type="button" className="outz-wall-reset" onClick={()=>setBoardIntent(null)}>Show all wall posts</button>
                 {wall}
               </>}
             </section>}
             <div ref={wallRef} className="outz-native-sections" data-section="Wall">
               {onMarkRead&&<button className="outz-native-mark-read" onClick={onMarkRead}>Mark these notifications read</button>}
               {!boardIntent&&wall}
             </div>
           </>}/>
       </div>
       <footer className="outz-expanded-footer"><details className="outz-native-credit"><summary>Artwork sources</summary><p>{entry.approvedArtworkId?<OutzArtworkCredit placeId={entry.approvedArtworkId}/>:entry.layeredFalls?'South Falls photograph and ink overlay from the OutZide art library.':entry.image.includes('rooster-rock')?<><a href="https://commons.wikimedia.org/wiki/File:Rooster_Rock_State_Park,_Oregon,_2019_-_47.jpg">Photo: Another Believer</a> · treated artwork <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</>:entry.image?'Destination photograph from the OutZide catalog.':'Illustrative contours. No destination photo is available.'} Artwork is not a current conditions report.</p></details>
         {entry.savedCount != null && <span className="outz-saved-count" aria-live="polite">{entry.savedCount} saved</span>}
         <button type="button" className="outz-expanded-save" aria-pressed={followed} aria-label={`${followed?'Edit save for':'Save'} ${entry.name}`} onClick={onFollow}><span className="outz-expanded-save__heart" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 20 3.5 11.7A5.2 5.2 0 0 1 12 5.8a5.2 5.2 0 0 1 8.5 5.9Z" fill={followed?'currentColor':'none'}/></svg></span></button></footer>
     </div>
   </div>
 );
}
export function useDestinationCards(){
 const {user}=useAuth(),{toast}=useToast(),qc=useQueryClient();
 const snapshot=useQuery<{data:OutzSnapshot}>({queryKey:['/api/outz']});
 const catalog=useQuery<{places:CatalogRow[]}>({queryKey:['/outzide-map/places.json'],queryFn:()=>apiRequest('GET','/outzide-map/places.json').then(r=>r.json()),staleTime:300000});
 const totals=useQuery<OutzCounts>({queryKey:['/api/outz/board/counts',user?.id],queryFn:()=>apiRequest('GET','/api/outz/board/counts').then(r=>r.json()),staleTime:15000});
 const notices=useQuery<{outzide:{id:string;unreadCount:number;lastVisibleId:number}[]}>({queryKey:['/api/card-notifications',user?.id],queryFn:()=>apiRequest('GET','/api/card-notifications').then(r=>r.json()),enabled:!!user});
 const places=outzPlacesWithCatalog(snapshot.data?.data,catalog.data?.places||[]);
 const hearts=useQuery<{kind:string;ref:string}[]>({queryKey:['/api/hearts',user?.id],queryFn:()=>apiRequest('GET','/api/hearts').then(r=>r.json()),enabled:!!user});
 const following=new Set((hearts.data||[]).filter(h=>h.kind==='outz').map(h=>h.ref));
 const follow=useMutation({mutationFn:({id,on}:{id:string;on:boolean})=>apiRequest(on?'DELETE':'POST','/api/outz/follow',{placeId:id}),onSuccess:()=>{qc.invalidateQueries({queryKey:['/api/outz/board/counts']});qc.invalidateQueries({queryKey:['/api/outz/upcoming']});qc.invalidateQueries({queryKey:['/api/outz/follow']});qc.invalidateQueries({queryKey:['/api/hearts']});qc.invalidateQueries({queryKey:['/api/card-notifications']});qc.invalidateQueries({queryKey:['/api/hub/feed']});},onError:()=>toast({title:'Could not update follow. Please try again.',variant:'destructive'})});
 const artwork=useOutzArtwork();
 const entry=(p:Place)=>({...entryFor(p,catalog.data?.places.find(c=>c.id===p.id),totals.data?totals.data.items.find(c=>c.placeId===p.id)||{placeId:p.id,carpool:0,mizzed:0,buddy:0,total:0}:undefined,artwork?.[p.id]), savedCount: totals.data?.saved ? totals.data.saved[p.id] ?? 0 : undefined});
 const markRead=(id:string)=>{
   const notice=notices.data?.outzide.find(item=>item.id===id);
   if(!notice)return;
   void apiRequest('PUT',`/api/card-notifications/outzide/${encodeURIComponent(id)}/read`,{lastVisibleId:notice.lastVisibleId})
     .then(()=>qc.invalidateQueries({queryKey:['/api/card-notifications']}))
     .catch(()=>toast({title:'Could not mark notifications read',variant:'destructive'}));
 };
 const buddy=useBuddyHeart(user?.id,(id,on)=>follow.mutateAsync({id,on}));
 const toggleFollow=(id:string)=>{
   const spot=places.find(p=>p.id===id);
   if(spot&&!follow.isPending&&hearts.isSuccess)buddy.open(id,spot.name,following.has(id));
 };
 return {snapshot,catalog,places,entry,following,notices,markRead,toggleFollow,buddySheet:buddy.sheet};
}

/** The drawer and the Places page share the destination face, artwork and follow mutation. */
export function DrawerDestinationRail({onOpen}: {onOpen: (id:string)=>void}) {
 const {places,entry,catalog,snapshot,following,toggleFollow,buddySheet}=useDestinationCards();
 const {user}=useAuth();
 const [auth,setAuth]=useState(false);
 const [search,setSearch]=useState('');
 const [limit,setLimit]=useState(12);
 const matches=places.filter(p=>p.name.toLowerCase().includes(search.trim().toLowerCase()));
 return <>
   {buddySheet}
   <input type="search" className="outz-drawer-search" aria-label="Find a destination" placeholder="Find a destination" value={search}
     onChange={e=>{setSearch(e.target.value);setLimit(12);}}/>
   {catalog.isError&&<button onClick={()=>void catalog.refetch()}>Retry destination catalog</button>}
   {snapshot.isError&&<button onClick={()=>void snapshot.refetch()}>Retry destination updates</button>}
   {!matches.length&&<p role="status">{catalog.isPending||snapshot.isPending?'Loading destinations…':'No matching destinations.'}</p>}
   <div className="outz-drawer-destinations">{matches.slice(0,limit).map(p=><OutzClosed key={p.id} entry={entry(p)} size="small"
     followed={following.has(p.id)} onFollow={()=>user?toggleFollow(p.id):setAuth(true)} onOpen={()=>onOpen(p.id)}/>)}</div>
   {matches.length>limit&&<button className="md-more" onClick={()=>setLimit(limit+12)}>More destinations</button>}
   {auth&&<AuthModal onClose={()=>setAuth(false)}/>}
 </>;
}

/** The same writable card can open over a mapped place without navigating away from the map. */
export function DestinationCardById({placeId,initial,draft,initialBuddyFilter,wallPostId,onClose}:DestinationCardProps){
 const {user}=useAuth();
 const [auth,setAuth]=useState(false);
 const {snapshot,catalog,places,entry,following,markRead,toggleFollow,buddySheet}=useDestinationCards();
 const place=places.find(item=>item.id===placeId);
 if(!place)return <CardStage onClose={onClose} className="outz-family-stage"><div role="dialog" aria-label="Destination card" className="outz-native-dialog">
   <button onClick={onClose}>Close</button>
   {snapshot.isPending||catalog.isPending?<p role="status">Loading destination…</p>:
     <p role="alert">Destination unavailable. <button onClick={()=>{void snapshot.refetch();void catalog.refetch();}}>Retry</button></p>}
 </div></CardStage>;
 return <>
   {buddySheet}
   <CardStage onClose={onClose} className="outz-family-stage"><Expanded key={placeId} place={place} entry={entry(place)} initial={initial} draft={draft} initialBuddyFilter={initialBuddyFilter} wallPostId={wallPostId}
     followed={following.has(place.id)} onFollow={()=>user?toggleFollow(place.id):setAuth(true)}
     onMarkRead={user?()=>markRead(place.id):undefined} onClose={onClose}/></CardStage>
   {auth&&<AuthModal portalTargetSelector=".outz-native-dialog" onClose={()=>setAuth(false)}/>}
 </>;
}
export default function OutzidePlacesPage(){
 "use memo";
 usePageSeo('OutZide destinations | Zaylist','Explore outdoor destinations, conditions, and community trip boards.');
 const {user}=useAuth(),{toast}=useToast(),qc=useQueryClient();const [auth,setAuth]=useState(false);const [cardSize,setCardSize]=useState<BrowseCardSize>('small'),[search,setSearch]=useState(''),[group,setGroup]=useState(''),[tab,setTab]=useState('destinations'),[active,setActive]=useState<{place:Place;initial:string}|null>(null);
 const [,navigate]=useLocation();
 const [alphabet,setAlphabet]=useState<OutzAlphabetRange>('All');
 const {snapshot,catalog,places,entry,following,notices,markRead,toggleFollow,buddySheet}=useDestinationCards();
 const board=useQuery<OutzBoardPost[]>({queryKey:['/api/outz/board',user?.id],queryFn:()=>apiRequest('GET','/api/outz/board').then(r=>r.json())});
 const savedPosts=useQuery<string[]>({queryKey:['/api/boards/saved',user?.id],queryFn:()=>apiRequest('GET','/api/boards/saved').then(r=>r.json()),enabled:!!user});
 const savePost=useMutation({mutationFn:(post:BoardPost)=>apiRequest(savedPosts.data?.includes(post.key)?'DELETE':'PUT',`/api/boards/${post.category}/posts/${post.id}/save`),onSuccess:()=>{void qc.invalidateQueries({queryKey:['/api/boards/saved']});},onError:()=>toast({title:'Could not update saved posts. Please try again.',variant:'destructive'})});
 const { explored, exploreWithPhotos, seasonal, followed, scope } = destinationBrowseLists(
   places, search, group, GROUPS.find(item => item.id === group)?.kinds, alphabet, following, entry,
 );
 function card(p:Place,size:'small'|'square'|'wide'='wide'){return <LockedCardSlot key={p.id} size={size}><OutzClosed entry={entry(p)} size={size==='wide'?'wide-map':size} followed={following.has(p.id)} onFollow={()=>user?(toggleFollow(p.id)):setAuth(true)} unread={notices.data?.outzide.find(n=>n.id===p.id)?.unreadCount||0} onNotifications={()=>setActive({place:p,initial:'Wall'})} onOpen={initial=>setActive({place:p,initial})}/></LockedCardSlot>}
 const destinationSearch = (
   <form className="ol-search" role="search" onSubmit={event => {
     event.preventDefault();
     const drawer = event.currentTarget.closest('[role="dialog"]');
     setTab('destinations');
     requestAnimationFrame(() => {
       const results = drawer
         ? drawer.querySelector<HTMLElement>('.outz-drawer-lead a,.outz-drawer-status')
         : document.getElementById('outz-destination-results');
       results?.scrollIntoView({block: 'start'});
       results?.focus({preventScroll: true});
     });
   }}>
     <Search aria-hidden="true"/>
     <input aria-label="Search OutZide destinations" placeholder="DISCOVER OUTDOOR DESTINATIONS"
       value={search} onChange={event => setSearch(event.target.value)}/>
     <button type="submit" aria-label="Show matching destinations"><ArrowRight aria-hidden="true"/></button>
   </form>
 );
 const destinationActivities = (
   <div className="ol-filters" role="group" aria-label="Destination activities">
     {GROUPS.map(activity => (
       <button key={activity.id} style={{'--kind': COLORS[activity.kind]} as CSSProperties}
         aria-pressed={group === activity.id} onClick={() => setGroup(group === activity.id ? '' : activity.id)}>
         <OutzWaypoint kind={activity.kind}/>
         <span><b>{activity.label}</b><small>{activity.kinds.map(kind => kind.replace('camp', ' camping')).join(' · ')}</small></span>
       </button>
     ))}
   </div>
 );
 const matchingDestinationIds = new Set(explored.map(place => place.id));
 const drawerTop = <>
   <section className="outz-drawer-browse-filters" aria-label="Destination filters">
     {destinationSearch}
     {destinationActivities}
     <OutzAlphabet value={alphabet} onChange={setAlphabet}/>
   </section>
   <OutzideDrawerContent browse={(catalog.data?.places ?? []).filter(row => matchingDestinationIds.has(row.id))}
     onOpen={row => {
       const place = places.find(item => item.id === row.id);
       if (place) setActive({place, initial: 'Wall'});
     }}/>
 </>;
 return <main className="outz-landing outz-native-page room-shader-page">{buddySheet}<RoomBackground room="outzide"/><header className="ol-hero"><img className="ol-full-logo" src="/outzide-native/outzide-full.png" alt="OutZide"/><PlacesPageSwitch active="outzide" compact/><h1>Out there. Together.</h1></header><div className="ol-body">{destinationSearch}<Link className="ol-map-link" href="/outzide">Open OutZide map <ExternalLink aria-hidden="true"/></Link><Link className="ol-map-link" href="/outzide/a-z">Every location, A–Z</Link>{snapshot.isError?<p role="alert">Destinations could not load. <button onClick={()=>snapshot.refetch()}>Try again</button></p>:snapshot.isPending?<p role="status">Loading destinations…</p>:null}{catalog.isError?<p role="alert">The destination catalog could not load. <button onClick={()=>catalog.refetch()}>Retry catalog</button></p>:catalog.isPending?<p role="status">Loading destination catalog…</p>:null}{seasonal.length>0&&<section aria-label="Discover seasonal destinations"><div className="ol-discover-heading"><h2>DISCOVER <i aria-hidden="true">///</i></h2><span>DESTINATION PICKS · {seasonal.length}</span></div><div className="outz-native-rail">{seasonal.map(p=>card(p))}</div></section>}{destinationActivities}<nav className="oz-tabs" aria-label="OutZide content"><button aria-pressed={tab==='destinations'} onClick={()=>setTab('destinations')}>DESTINATIONS</button><button aria-pressed={tab==='boardz'} onClick={()=>setTab('boardz')}>POSTS</button></nav>{tab==='boardz'?<section><h2>POSTS</h2><p>Ridez · Mizzed · Trail Mate</p>{user&&savedPosts.isError&&<p role="alert">Saved posts could not load. <button onClick={()=>savedPosts.refetch()}>Retry saved posts</button></p>}{board.isError?<p role="alert">Posts could not load. <button onClick={()=>board.refetch()}>Try again</button></p>:board.isPending?<p>Loading posts…</p>:<div className="outz-native-board">{board.data.filter(p=>!p.isDemo&&outzBoardIntent(p.postKind)).map(p=>{const post=outzWallToBoardPost(p);if(!post)return null;return <BoardBrowseCard key={p.id} post={post} isSaved={savedPosts.data?.includes(post.key)} saveDisabled={savePost.isPending||!!user&&(savedPosts.isPending||savedPosts.isError)} onSave={()=>user?savePost.mutate(post):setAuth(true)} onOpen={()=>navigate('/boardz?board=outz&post=outz%3A'+p.id,{state:{fromDrawer:true}})}/>;})}{!board.data.some(p=>!p.isDemo&&outzBoardIntent(p.postKind))&&<p>No active posts yet. Open a destination to post.</p>}</div>}</section>:<><h2 id="outz-destination-results" tabIndex={-1}>EXPLORE OUTZIDE</h2>{group?(()=>{const g=GROUPS.find(g=>g.id===group)!;return <><RailHeader name={g.label} color={COLORS[g.kind]} count={exploreWithPhotos.length} action="Show all" onFilter={()=>setGroup('')}/><CardBrowse items={exploreWithPhotos} scope={JSON.stringify(scope)} label="OutZide destinations" renderCard={card} size={cardSize} onSizeChange={setCardSize}/></>;})():<div className="pz-rails">{GROUPS.map(g=>{const items=explored.filter(p=>entry(p).image&&g.kinds.includes(entry(p).waypointKind));return items.length?<section key={g.id} aria-label={g.label}><RailHeader name={g.label} color={COLORS[g.kind]} count={items.length} onFilter={()=>setGroup(g.id)}/><SmallRail label={`${g.label} destinations`}>{items.map(p=>card(p,'small'))}</SmallRail></section>:null;})}</div>}{explored.filter(p=>!entry(p).image).length>0&&<section><h2>MORE DESTINATIONS</h2><p className="ol-note">These destinations are available while their artwork is being prepared.</p>{explored.filter(p=>!entry(p).image).map(p=><button className="outz-native-list-row" key={p.id} onClick={()=>setActive({place:p,initial:'Conditions'})}>{p.name}<span>View details ›</span></button>)}</section>}{snapshot.isSuccess&&catalog.isSuccess&&!explored.length&&<p>No destinations match these filters.</p>}</> }</div><PlacezDrawer brand={<DiscoveryWordmark rooms={["outz"]}/>} title="Outzide" events={null} accent="var(--neon-orange)" top={drawerTop} filters={<CardSizeSlider value={cardSize} onChange={setCardSize} accent="var(--neon-orange)"/>} upcoming={<UpcomingOutdoorEvents/>} saved={(()=>{return followed.length?<div className="pz-drawer-saved">{GROUPS.filter(g=>followed.some(p=>g.kinds.includes(entry(p).waypointKind))).map(g=><div className="pz-drawer-saved__group" key={g.id} style={{'--category':COLORS[g.kind]} as CSSProperties}><h4>{g.label}</h4><div className="pz-drawer-saved__cards">{followed.filter(p=>g.kinds.includes(entry(p).waypointKind)).map(p=>card(p,'small'))}</div></div>)}</div>:<p className="pz-drawer-empty">Follow a destination with its heart to keep it here.</p>;})()}/>{active&&<CardStage key={active.place.id} className="outz-family-stage" onClose={()=>setActive(null)}><Expanded place={active.place} entry={entry(active.place)} followed={following.has(active.place.id)} onFollow={()=>user?(toggleFollow(active.place.id)):setAuth(true)} initial={active.initial} onMarkRead={user?()=>markRead(active.place.id):undefined} onClose={()=>setActive(null)}/></CardStage>}{auth&&<AuthModal portalTargetSelector=".outz-native-dialog" onClose={()=>setAuth(false)}/>}</main>;
}
