import { DestinationCardRenderer, type DestinationSection } from '@/components/outz/MapDestinationCommunity';
import { useCallback, useContext, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import './UnifiedOutzideCard.css';
import { InDrawer } from '@/components/cards/CardStage';
import { isValidBeachId } from '@shared/riverBrats';
import { MapPlacePreview } from '@/components/MapCardPresentation';
import {useMapPlacezRenderer} from '@/components/placez/MapPlacezBridge';
import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import type {Event} from '@shared/schema';
import type {Business} from '@/pages/Directory';
import {outzDestinationSelection,outzDestinationClosedUrl} from '@/lib/mapBookmarks';
const MapDrawers = lazy(() => import("@/components/map-drawers/MapDrawers"));
import "./MapControls2.css";
import type { CSSProperties } from "react";
import { MAP_DRAWER_ROOMS, ROOM_BY_MODE, MAP_STRIP_VEIL } from "@/components/map-drawers/config";
const OutzideTerrain = lazy(() => import("@/components/outz/terrain/StudyMap"));
const MobileBottomNav = lazy(() => import("@/components/MobileBottomNav"));
const EventCard=lazy(()=>import('@/components/events/EventzExpanded'));
const PlaceModal=lazy(()=>import('@/components/PlaceModal'));
import {useLocation,useSearch,type RouteComponentProps} from 'wouter';
import {useAuth} from '@/context/AuthContext';
import AuthModal from '@/components/AuthModal';
import {usePageSeo} from '@/hooks/usePageSeo';
import release from '@shared/mapReleaseLock.json';
import {acquirePinnedMapModule} from '@/lib/pinnedMapModule';
import {installSelectedHologramMini} from '@/lib/selectedHologramMini';
import { MainMap, WorldMapStatus, type WorldMapPhase } from '@/components/demo-b/WorldMap';
import "@/components/ui/mobile-dock-shell.css";


import { readRoom } from '@shared/discoveryRooms';
import { ActiveDrawer } from '@/components/home/DrawerHistory';
import { mainMapEntry, resolveMapEntry, type MainMapRoom } from '@/components/demo-b/fullMap';
import { createMapWorldStore, needzMapMarkers, ridezMapMarkers, NeedzMapFilter, PlacezMapFilter, EventzMapFilter, RidezMapSelection, type PublicRideWaypoint } from '@/components/demo-b/sharedMapWorld';
import { useQuery } from '@tanstack/react-query';
import type { NeedzWaypoint } from '@shared/needzMap';
import { MapStripVeil } from '@/components/map-drawers/MapDrawerShell';
import '@/components/map-drawers/map-drawers.css';
const DiscoveryDrawer = lazy(() => import('@/components/home/MobileHome'));

const mobileViewport = window.matchMedia('(max-width: 959px)');
function watchViewport(update: () => void) {
  mobileViewport.addEventListener('change', update);
  return () => mobileViewport.removeEventListener('change', update);
}
const isMobile = () => mobileViewport.matches;

/** One native engine loaded from a checksum-verified, pinned release artifact.
 * The component owns its styles/root and tears both down when leaving maps. */
export default function UnifiedMap({inlineRoom}: Partial<RouteComponentProps> & {inlineRoom?: MainMapRoom}){
 const node=useRef<HTMLDivElement>(null);
 const {renderer:placezRenderer,portals:placezPortals}=useMapPlacezRenderer();
 const {user}=useAuth();
 const [path,navigate]=useLocation();
 const search=useSearch();
 const current=useContext(ActiveDrawer);
 const mobile=useSyncExternalStore(watchViewport,isMobile);
 const params=new URLSearchParams(search);
 const entry=inlineRoom ? mainMapEntry(inlineRoom) : resolveMapEntry(path,params);
 const selectedBookmark=entry.record;
 const mode=selectedBookmark.mode;
 const requestedRoom=readRoom(params.get('mapRoom'));
 // Standalone desktop bookmarks keep the desktop map shell. Every mobile
 // map, including bare bookmarks, shares one owner with its drawer.
 const fromDrawer = window.history.state?.fromDrawer === true || window.history.state?.drawerShell === true;
 const mapRoom=mobile || inlineRoom || fromDrawer || (requestedRoom && requestedRoom!=='hub') || entry.room==='eventz' || entry.room==='ridez' || entry.room==='boardz' || entry.room==='houz' ? entry.room : null;
 const hostDrawer=!!mapRoom;
 const isNeedz=entry.room==='needz';
 const isRidez=entry.room==='ridez';
 // Read through a ref so a room or mode change never remounts the engine.
 const listingRoom=useRef({inlineRoom,mapRoom,mode});
 useLayoutEffect(()=>{ listingRoom.current={inlineRoom,mapRoom,mode}; },[inlineRoom,mapRoom,mode]);
 const goToListing=useCallback((href:string) => {
   const url=new URL(href,window.location.origin);
   const {inlineRoom,mapRoom,mode}=listingRoom.current;
   // Guide (maps/main-map) and Tucker's drawer ruling: opening a place or an event
   // from a drawer map opens its card over the map and updates the address bar,
   // instead of leaving for a separate page. Other listings keep the drill-in.
   const listing=url.origin===window.location.origin && !inlineRoom && mapRoom && mode==='mapz'
     ? url.pathname.match(/^\/(directory|events)\/(\d+)(?:\/|$)/) : null;
   if (listing && mapRoom) {
     const next=new URLSearchParams(window.location.search);
     next.delete(listing[1]==='directory'?'event':'place');
     next.set(listing[1]==='directory'?'place':'event',listing[2]);
     next.set('mapRoom',mapRoom);
     navigate(window.location.pathname+'?'+next.toString(),{state:{...window.history.state,fromDrawer:true,mapListing:true}});
     return;
   }
   if (url.origin===window.location.origin && /^\/(?:directory|events|scenez|z|needz|boardz)(?:\/|$)/.test(url.pathname)) {
     navigate(url.pathname+url.search+url.hash,{state:{fromDrawer:true}});
   } else if (url.protocol==='https:' || url.protocol==='http:') window.location.assign(url.href);
 },[navigate]);
 const [attempt,setAttempt]=useState(0),[error,setError]=useState('');
 // A real failure (not a slow load) retries quietly twice before the
 // Retry map button shows. The engine keeps its last camera in the URL or
 // the world store, so each retry reopens the same view.
 const quietRetries=useRef(0);
 const retryMap=useCallback(()=>{quietRetries.current=0;setAttempt(v=>v+1);},[]);
 const [phase,setPhase]=useState<WorldMapPhase>('opening');
 const [pinOpen,setPinOpen]=useState(false);
 // DrawerHistory retains the previous map during a drill-in. A covering
 // detail does not need another WebGL root underneath it.
 const [revealed,setRevealed]=useState(false);
 // Directory overlays retain this engine in the same visit. Only a new
 // handoff should defer engine creation while the previous visit is retained.
 const waitForStrip=!!inlineRoom && !revealed && !window.history.state?.placeSearch &&
   (path.startsWith('/directory/') || path.startsWith('/events/')) &&
   !!(window.history.state?.fromDrawer || window.history.state?.eventFromBrowse);
 const revealStrip=useCallback(()=>setRevealed(true),[]);
 const [legacyDetail,setLegacyDetail]=useState<{kind:'event';record:Event}|{kind:'place';record:Business}|null>(null);
 const [expandedPlace,setExpandedPlace]=useState(false);
 const [legacyError,setLegacyError]=useState('');
 const [authOpen,setAuthOpen]=useState(()=>['login','register'].includes(params.get('auth')||''));
 usePageSeo(`${({mapz:'PlaceZ',outzide:'OutZide',boardz:entry.room==='boardz'?'Glitz':'Haüz',afterz:'Afterz',zaydark:'ZayDark'})[mode]} · Zaylist`,'Events, places, outdoor destinations, community boards, Afterz and adult-gated ZayDark.');
 useEffect(()=>{if(['login','register'].includes(new URLSearchParams(search).get('auth')||''))setAuthOpen(true);},[search]);
 const veilRoom=MAP_DRAWER_ROOMS[ROOM_BY_MODE[mode]];
 const destinationId=outzDestinationSelection(path,params,mode);
 const veiled=!!veilRoom && MAP_STRIP_VEIL[veilRoom.id];
 const nativeDetail=!!destinationId || (inlineRoom ? pinOpen && !veiled && mode!=='outzide'
   : !isNeedz && (mode==='mapz' || mode==='boardz') && !!selectedBookmark.selectedId);
 const DestinationCard=useContext(DestinationCardRenderer);
 const outdoor=mode==='outzide';
 const [drawerOpen,setDrawerOpen]=useState(true);
 const inlineAccent=inlineRoom==='gigz' ? 'var(--room-gigz-ink)' : inlineRoom==='boardz' ? 'var(--room-glitz)'
   : inlineRoom==='houz' ? 'var(--room-hauz)' : null;
 const controlAccent=inlineAccent ?? (isNeedz ? 'var(--green-acid)' : isRidez ? 'var(--neon-orange)' : entry.room==='eventz' ? 'var(--room-eventz)' : entry.room==='boardz' ? 'var(--yellow)' : MAP_DRAWER_ROOMS[ROOM_BY_MODE[mode]]?.accentVar ?? 'var(--neon-cyan)');
 const [resourceFilter,setResourceFilter]=useState<Set<string>|null>(null);
 const [venueFilter,setVenueFilter]=useState<Set<string>|null>(null);
 const [eventFilter,setEventFilter]=useState<Set<string>|null>(null);
 const resourcePins=useQuery<NeedzWaypoint[]>({
   queryKey:['/api/needz/map-waypoints'],
   enabled:isNeedz,
   queryFn:async({signal})=>{
     const response=await fetch('/api/needz/map-waypoints',{signal,cache:'no-store'});
     if(!response.ok)throw Error('Needz waypoints unavailable');
     return response.json();
   },
 });
 const ridePins=useQuery<PublicRideWaypoint[]>({
   queryKey:['/api/ridez/waypoints'],
   enabled:isRidez,
   refetchInterval:30_000,
   queryFn:async({signal})=>{
     const response=await fetch('/api/ridez/waypoints',{signal,cache:'no-store'});
     if(!response.ok)throw Error('Ridez waypoints unavailable');
     return response.json();
   },
 });
 const worldStore=useMemo(()=>{
   // A tap uses the same committed set of markers as the visible drawer.
   const store: ReturnType<typeof createMapWorldStore> = createMapWorldStore(id=>{
     const point=store.getSnapshot().points.find(item=>item.id===id);
     if(!point)return;
     const target=new URL(window.location.href);
     target.searchParams.delete('item');
     const state={...window.history.state};
     if('resource' in point){
       target.searchParams.set('resource',point.resource);
       target.searchParams.set('resourcePin',point.id);
       target.searchParams.delete('community');
       state.needzDetailFromBrowse=true;
     }else{
       target.searchParams.delete('event');
       target.searchParams.set('rideEvent',String(point.eventId));
       target.searchParams.set('rideDate',point.occurrence);
       state.ridezDetailFromMap=true;
     }
     window.history.pushState(state,'',target.pathname+target.search+target.hash);
     setDrawerOpen(true);
   });
   return store;
 },[user?.id]);
 const ridezPoints=useMemo(()=>isRidez && ridePins.isSuccess ? ridezMapMarkers(ridePins.data) : [],[isRidez,ridePins.data,ridePins.isSuccess]);
 const rideEvent=params.get('rideEvent'),rideDate=params.get('rideDate');
 const selectedRide=ridezPoints.find(point=>String(point.eventId)===rideEvent && point.occurrence===rideDate);
 const selectedPoint=isNeedz ? params.get('resourcePin') : selectedRide?.id ?? null;
 const sharedLayer=entry.room==='placez'||entry.room==='eventz'||entry.room==='needz'||entry.room==='ridez' ? entry.room
   : inlineRoom==='scenez' ? 'placez' : null;
 useLayoutEffect(()=>{
   const points=isNeedz ? needzMapMarkers(resourcePins.data ?? [],resourceFilter,selectedPoint) : ridezPoints;
   worldStore.update({room:sharedLayer,points,selected:selectedPoint,venues:entry.room==='placez'?venueFilter:null,events:eventFilter,desktopChrome:!hostDrawer,
     main:inlineRoom ? {room:inlineRoom, mode:mode==='boardz'?'boardz':'mapz', veiled} : undefined});
 },[worldStore,sharedLayer,isNeedz,resourcePins.data,ridezPoints,resourceFilter,selectedPoint,venueFilter,eventFilter,hostDrawer,inlineRoom,mode,veiled,entry.room]);
 const closeSelectedRide=useCallback(()=>{
   if(window.history.state?.ridezDetailFromMap){window.history.back();return;}
   const url=new URL(window.location.href);
   url.searchParams.delete('rideEvent');
   url.searchParams.delete('rideDate');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
 },[]);
 const previousMode=useRef(mode);
 useEffect(()=>{
   if(previousMode.current===mode)return;
   previousMode.current=mode;
   setDrawerOpen(true);
   setLegacyDetail(null);
   setLegacyError('');
 },[mode]);
 const closeDestination=()=>{
   if (window.history.state?.mapDestination===destinationId) { window.history.back(); return; }
   window.history.replaceState(window.history.state,'',outzDestinationClosedUrl(new URL(window.location.href)));
   // Synchronize the pinned runtime's selection without remounting its map.
   window.dispatchEvent(new PopStateEvent('popstate',{state:window.history.state}));
 };
 const drawerTrigger=useRef<HTMLElement|null>(null);
 const previousDestination=useRef(destinationId);
 useEffect(()=>{
   if(previousDestination.current&&!destinationId&&drawerTrigger.current?.isConnected) drawerTrigger.current.focus({preventScroll:true});
   previousDestination.current=destinationId;
 },[destinationId]);
 const openDestination=useCallback((id:string, section:DestinationSection='Conditions',wallPostId?:string)=>{
   drawerTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
   const url=new URL(window.location.href);
   url.searchParams.set('mode','outzide');
   url.searchParams.set('item',id);
   url.searchParams.delete('wall');
   if(wallPostId)url.searchParams.set('wallPost',wallPostId);else url.searchParams.delete('wallPost');
   url.searchParams.delete('tab');
   if(section!=='Conditions') url.searchParams.set('tab',section);
   window.history.pushState({...window.history.state,mapDestination:id},'',url.pathname+url.search+url.hash);
 },[]);
 const tab=params.get('tab');
 const drawerSections: DestinationSection[]=['Wall','Your Trip','People','Rides','Mizzed','Carpool','Buddy Finder','Beach community'];
 const initialSection=drawerSections.find(section=>section===tab)??(params.get('wall')==='1'?'Wall':tab==='community'?(isValidBeachId(destinationId??'')?'Beach community':'Wall'):'Conditions');
 const bookmark=isNeedz ? undefined : selectedBookmark.native;
 const bookmarkKind=bookmark?.kind,bookmarkId=bookmark?.id;
 useEffect(()=>{
  const request=bookmarkKind&&bookmarkId?{kind:bookmarkKind,id:bookmarkId}:undefined;
  setLegacyDetail(null);setExpandedPlace(false);setLegacyError('');if(!request)return;
  const controller=new AbortController();
  void fetch(`/api/${request.kind==='event'?'events':'directory'}/${encodeURIComponent(request.id)}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('This bookmarked record is unavailable.');const record=await response.json();if(!record||String(record.id)!==request.id)throw Error('The bookmarked source returned an invalid record.');setLegacyDetail(request.kind==='event'?{kind:'event',record}:{kind:'place',record});}).catch(reason=>{if(!controller.signal.aborted)setLegacyError(reason instanceof Error?reason.message:'Bookmarked record could not load.');});
  return()=>controller.abort();
 },[bookmarkKind,bookmarkId]);
 // Keep the original chrome material for standalone map bookmarks.
 useEffect(() => {
   if (mapRoom) return;
   const applyMaterial = () => {
     const dock = document.querySelector<HTMLElement>('nav.z-mobile-dock');
     if (!dock || (dock.dataset.glassPiece && !dock.dataset.mapMaterial)) return;
     dock.dataset.glassPiece = 'dock';
     dock.dataset.mapMaterial = 'true';
     dock.style.setProperty('--piece', 'var(--map-dock-override, '+controlAccent+')');
   };
   applyMaterial();
   const observer = new MutationObserver(records => {
     if (records.some(record => Array.from(record.addedNodes).some(node => node instanceof Element &&
       (node.matches('nav.z-mobile-dock') || node.querySelector('nav.z-mobile-dock'))))) applyMaterial();
   });
   observer.observe(document.body, {childList:true,subtree:true});
   return () => {
     observer.disconnect();
     const dock=document.querySelector<HTMLElement>('nav.z-mobile-dock[data-map-material]');
     if (dock) {
       delete dock.dataset.glassPiece;
       delete dock.dataset.mapMaterial;
       dock.style.removeProperty('--piece');
     }
   };
 }, [controlAccent, mapRoom]);
 const closeLegacy=()=>{if(window.history.state?.mapListing){window.history.back();return;}setLegacyDetail(null);setLegacyError('');const url=new URL(window.location.href);url.searchParams.delete('event');url.searchParams.delete('place');if(mapRoom)url.searchParams.set('mapRoom',mapRoom);window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);};
 useEffect(()=>{
  let disposed=false;let cleanup:(()=>void)|undefined;let releaseStyles:(()=>void)|undefined;
  setError('');
  setPinOpen(false);
  if(outdoor || waitForStrip)return;
  setPhase('opening');
  // A delayed style or tile remains eligible to finish. Do not discard a
  // running engine or replace it with an illustration on a slow connection.
  const timer=window.setTimeout(()=>{if(!disposed)setPhase('slow');},15_000);
  const report=({webgl2,loaded}:{webgl2:boolean;loaded:boolean})=>{
    if(disposed || (webgl2 && !loaded))return;
    window.clearTimeout(timer);
    setPhase(webgl2?'ready':'unsupported');
  };
  const load=async()=>{
   const acquired=await acquirePinnedMapModule();releaseStyles=acquired.release;
   if(disposed||!node.current){releaseStyles();return;}
   const module=acquired.module;
   const {record,normalized}=entry;
   if(normalized && path===window.location.pathname && search===window.location.search.slice(1)){
     window.history.replaceState(window.history.state,'',path+'?'+normalized+window.location.hash);
   }
   const result=module.mount(node.current,{
     initialMode:record.mode,selectedId:record.selectedId,
     loginHref:(record.mode==='mapz'?'/placez/map':'/map')+'?mode='+record.mode+'&auth=login',
     placezRenderer,worldStore,onNavigate:goToListing,onRuntime:report,
     onPinOpen:(open:boolean)=>{if(!disposed)setPinOpen(open);},
   });
   cleanup=()=>result.unmount();
   window.dispatchEvent(new CustomEvent('zaylist:map-ready',{detail:{map:'unified',release:release.tag}}));
  };
  void load().then(()=>{if(!disposed)quietRetries.current=0;}).catch(reason=>{if(disposed)return;window.clearTimeout(timer);console.warn('[map] engine failed to start',reason);
   if(quietRetries.current<2){quietRetries.current+=1;window.setTimeout(()=>{if(!disposed)setAttempt(v=>v+1);},1200*quietRetries.current);return;}
   setError(reason instanceof Error?reason.message:'Map could not load.');});
  return()=>{disposed=true;window.clearTimeout(timer);queueMicrotask(()=>{cleanup?.();releaseStyles?.();});};
 // Navigation within an engine is handled by the mounted map. Changes
 // to camera coordinates or a selected marker must not replace it.
 },[attempt,user?.id,placezRenderer,outdoor,worldStore,goToListing,waitForStrip]);
 useEffect(()=>{
  if(mode!=='mapz'||waitForStrip||!node.current)return;
  return installSelectedHologramMini(node.current);
 },[mode,entry.room,path,selectedBookmark.selectedId,waitForStrip,attempt]);
 const detailOpen=nativeDetail || !!legacyDetail;
 const drawerWorld=mode==='afterz'||mode==='zaydark'||isNeedz;
 // When the map can't start, raise the drawer so the world's controls are right there.
 useEffect(()=>{if(error&&drawerWorld)setDrawerOpen(true);},[error,drawerWorld]);
 return <section className="zaylist-unified-map" aria-label="Zaylist five-mode map" data-live-mode={mode} data-inline-room={inlineRoom} data-drawer-open={drawerOpen} data-detail-open={detailOpen || undefined} data-host-discovery={!mapRoom && !nativeDetail && ['mapz','outzide','afterz','zaydark'].includes(mode) ? mode : undefined} data-outz-destination={DestinationCard ? destinationId : undefined} data-outdoor-drawer={outdoor&&drawerOpen?'open':undefined} data-map-release={outdoor?'outzide-terrain':release.tag} data-map-commit={outdoor?undefined:release.commit} style={{position:'fixed',inset:0,zIndex:45,background:'var(--z-black,#050506)','--world-control':controlAccent} as CSSProperties}>
  {outdoor ? <Suspense fallback={<p role="status" className="unified-outz-card-loading">Opening Outzide map…</p>}>
    {/* Guide (maps/map-family, owner direction Dec 29 2026): OutZide guests see the map; opening waypoint details requests signup. */}
    <OutzideTerrain openDestination={user ? openDestination : ()=>setAuthOpen(true)} active={!!destinationId} drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen}/>
    {!mapRoom && <MobileBottomNav/>}
  </Suspense> : <div ref={node} data-map-covered={inlineRoom && veiled || undefined} onClickCapture={event=>{
    if(!mapRoom || !(event.target instanceof Element) || event.defaultPrevented || event.button!==0 ||
      event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)return;
    const link=event.target.closest<HTMLAnchorElement>('a[href]');
    if(!link || link.target || link.hasAttribute('download') || link.origin!==window.location.origin ||
       !/^\/(?:directory|scenez|z|events|boardz|needz)(?:\/|$)/.test(link.pathname))return;
    event.preventDefault();
    event.stopPropagation();
    goToListing(link.href);
  }} style={{width:'100%',height:'100%',position:'relative',isolation:nativeDetail ? 'auto' : 'isolate'}}/>}
  {current && placezPortals}
  {current && destinationId && DestinationCard && <Suspense fallback={<p className="unified-outz-card-loading" role="status">Opening destination…</p>}>
    <DestinationCard key={JSON.stringify([destinationId,initialSection,params.get('wallPost')])} placeId={destinationId} onClose={closeDestination}
      initial={initialSection} wallPostId={params.get('wallPost')??undefined}/>
  </Suspense>}
  {(!error || drawerWorld || mapRoom) && <NeedzMapFilter.Provider value={isNeedz ? setResourceFilter : null}>
  <PlacezMapFilter.Provider value={entry.room==='placez' && hostDrawer ? setVenueFilter : null}>
  <EventzMapFilter.Provider value={entry.room==='eventz' ? setEventFilter : null}>
  <RidezMapSelection.Provider value={selectedRide ? {selection:selectedRide,onClose:closeSelectedRide} : null}><Suspense fallback={null}>
    {/* Keep controls, dock measurements and scroll positions live under a pin.
        Isolate the inactive sheet so its fixed descendants stay below the pin. */}
    <div inert={detailOpen} style={detailOpen ? {isolation:'isolate'} : undefined}>
    {mapRoom ? <>
      {veilRoom && <MapStripVeil room={veilRoom}/>}
      <MainMap.Provider value={inlineRoom}>
        <DiscoveryDrawer mapRoom={mapRoom} inlineMap={!!inlineRoom} mapDrawerOpen={drawerOpen}
          onMapDrawerOpenChange={setDrawerOpen} onMapReveal={waitForStrip ? revealStrip : undefined}/>
      </MainMap.Provider>
    </> : <MapDrawers open={drawerOpen} onOpenChange={setDrawerOpen} mode={mode} onOpenDestination={openDestination} needz={isNeedz}/>}
    </div>
  </Suspense></RidezMapSelection.Provider></EventzMapFilter.Provider></PlacezMapFilter.Provider></NeedzMapFilter.Provider>}
  {/* Kinder map fallback (Dec 14). Afterz and ZayDark keep their drawers (invites, requests, host tools) with a small
      note on top. Other worlds get a plain full-screen note. The engine's technical reason goes to the console only. */}
  {inlineRoom && !waitForStrip && !outdoor && !veiled && !detailOpen && <WorldMapStatus phase={error?'failed':phase} retry={retryMap}/>}
  {!inlineRoom&&error&&drawerWorld&&<div role="alert" className="unified-map-resting">Map's resting. Everything still works below. <button type="button" onClick={retryMap}>Retry</button></div>}
  {!inlineRoom&&error&&!drawerWorld&&<div role="alert" style={{position:'absolute',inset:0,display:'grid',placeContent:'center',padding:24,background:'var(--z-black,#050506)',color:'white',gap:16}}><h1>Map's resting</h1><p>The map didn't load on this device. Everything else still works.</p><button type="button" onClick={retryMap}>Retry map</button><a href="/b?drawer=eventz">Browse events without the map</a><a href="/">Back to Zaylist</a></div>}
  {legacyError&&<div role="alert" style={{position:'absolute',top:80,left:16,right:16,padding:16,background:'var(--z-black)',color:'white',zIndex:300}}>{legacyError} <button onClick={closeLegacy}>Dismiss</button></div>}
  <InDrawer.Provider value>
  {current&&legacyDetail&&<Suspense fallback={<p role="status">Loading bookmarked details…</p>}>{legacyDetail.kind==='event'?<EventCard event={legacyDetail.record} onClose={closeLegacy} openPlanning={isRidez}/>:!expandedPlace?<MapPlacePreview place={legacyDetail.record} onExpand={()=>setExpandedPlace(true)} onClose={closeLegacy} onRequireAuth={()=>setAuthOpen(true)}/>:<PlaceModal place={legacyDetail.record} onClose={closeLegacy} onRequireAuth={()=>setAuthOpen(true)}/>}</Suspense>}
  </InDrawer.Provider>
  {current&&authOpen&&!user&&<AuthModal defaultTab={params.get("auth")==="register"?"register":"login"} onClose={()=>{setAuthOpen(false);const url=new URL(window.location.href);url.searchParams.delete('auth');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}}/>}
 </section>;
}
