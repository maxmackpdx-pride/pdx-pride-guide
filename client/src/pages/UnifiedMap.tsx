import { DestinationCardRenderer, type DestinationSection } from '@/components/outz/MapDestinationCommunity';
import { useCallback, useContext, useLayoutEffect } from 'react';
import './UnifiedOutzideCard.css';
import { isValidBeachId } from '@shared/riverBrats';
import { MapPlacePreview } from '@/components/MapCardPresentation';
import {useMapPlacezRenderer} from '@/components/placez/MapPlacezBridge';
import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import type {Event} from '@shared/schema';
import type {Business} from '@/pages/Directory';
import {canonicalBoardBookmark,mapBookmark,outzDestinationSelection,outzDestinationClosedUrl} from '@/lib/mapBookmarks';
const AfterzMapDrawer = lazy(() => import("@/components/afterz/NightDrawer").then(module => ({default: module.AfterzMapDrawer})));
const MapDrawers = lazy(() => import("@/components/map-drawers/MapDrawers"));
import "./MapControls2.css";
import type { CSSProperties } from "react";
import { MAP_DRAWER_ROOMS, ROOM_BY_MODE, MAP_DRAWERS_V2_ENABLED } from "@/components/map-drawers/config";
const OutzideTerrain = lazy(() => import("@/components/outz/terrain/StudyMap"));
const MobileBottomNav = lazy(() => import("@/components/MobileBottomNav"));
const PlacezMapDrawer = lazy(() => import("@/components/places/PlacezMapDrawer"));
const EventCard=lazy(()=>import('@/components/events/EventzExpanded'));
const PlaceModal=lazy(()=>import('@/components/PlaceModal'));
import {useSearch} from 'wouter';
import {useAuth} from '@/context/AuthContext';
import AuthModal from '@/components/AuthModal';
import {usePageSeo} from '@/hooks/usePageSeo';
import release from '@shared/mapReleaseLock.json';
import {acquirePinnedMapModule} from '@/lib/pinnedMapModule';
import "@/components/ui/mobile-dock-shell.css";


import { readRoom } from '@shared/discoveryRooms';
import { fullMapHref } from '@/components/demo-b/fullMap';
import { MapStripVeil } from '@/components/map-drawers/MapDrawerShell';
import '@/components/map-drawers/map-drawers.css';
const DiscoveryDrawer = lazy(() => import('@/components/home/MobileHome'));

type Mode='mapz'|'outzide'|'boardz'|'afterz'|'zaydark';
function initialMode():Mode {
 const candidate=new URLSearchParams(window.location.search).get('mode');
 if(['mapz','outzide','boardz','afterz','zaydark'].includes(candidate??''))return candidate as Mode;
 const layer=new URLSearchParams(window.location.search).get('layer');
 return ['gigz','giftz','sellz','mizzed','houz','housing'].includes(layer??'')?'boardz':window.location.pathname.startsWith('/outzide')?'outzide':'mapz';
}
/** One native engine loaded from a checksum-verified, pinned release artifact.
 * The component owns its styles/root and tears both down when leaving maps. */
export default function UnifiedMap(){
 const node=useRef<HTMLDivElement>(null);
 const {renderer:placezRenderer,portals:placezPortals}=useMapPlacezRenderer();
 const {user}=useAuth();const search=useSearch();
 const [attempt,setAttempt]=useState(0),[error,setError]=useState('');
 const [legacyDetail,setLegacyDetail]=useState<{kind:'event';record:Event}|{kind:'place';record:Business}|null>(null);
 const [expandedPlace,setExpandedPlace]=useState(false);
 const [legacyError,setLegacyError]=useState('');
 const [authOpen,setAuthOpen]=useState(()=>['login','register'].includes(new URLSearchParams(window.location.search).get('auth')||''));
 usePageSeo(`${({mapz:'PlaceZ',outzide:'OutZide',boardz:'Boardz',afterz:'Afterz',zaydark:'ZayDark'})[initialMode()]} · Zaylist`,'Events, places, outdoor destinations, community boards, Afterz and adult-gated ZayDark.');
 useEffect(()=>{if(['login','register'].includes(new URLSearchParams(search).get('auth')||''))setAuthOpen(true);},[search]);
 const params=new URLSearchParams(search);
 const selectedBookmark=mapBookmark(params,initialMode());
 const mode=selectedBookmark.mode;
 const requestedRoom=readRoom(params.get('mapRoom'));
 const mapRoom=requestedRoom==='hub' ? null : requestedRoom;
 const veilRoom=MAP_DRAWER_ROOMS[ROOM_BY_MODE[mode]];
 const nativeDetail=params.has('item') || (mode==='outzide' && (params.has('place') || params.has('guestPlace'))) || window.location.pathname.startsWith('/outzide/share/');
 const DestinationCard=useContext(DestinationCardRenderer);
 const outdoor=mode==='outzide';
 const [drawerOpen,setDrawerOpen]=useState(true);
 const controlAccent=MAP_DRAWER_ROOMS[ROOM_BY_MODE[mode]]?.accentVar ?? 'var(--neon-cyan)';
 const previousMode=useRef(mode);
 useEffect(()=>{
   if(previousMode.current===mode)return;
   previousMode.current=mode;
   setDrawerOpen(true);
   setLegacyDetail(null);
   setLegacyError('');
 },[mode]);
 const destinationId=outzDestinationSelection(window.location.pathname,params,mode);
 const closeDestination=()=>{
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
   window.history.pushState(window.history.state,'',url.pathname+url.search+url.hash);
 },[]);
 const tab=params.get('tab');
 const drawerSections: DestinationSection[]=['Wall','Your Trip','People','Rides','Mizzed','Carpool','Buddy Finder','Beach community'];
 const initialSection=drawerSections.find(section=>section===tab)??(params.get('wall')==='1'?'Wall':tab==='community'?(isValidBeachId(destinationId??'')?'Beach community':'Wall'):'Conditions');
 const bookmark=selectedBookmark.native;
 const bookmarkKind=bookmark?.kind,bookmarkId=bookmark?.id;
 useEffect(()=>{
  const request=bookmarkKind&&bookmarkId?{kind:bookmarkKind,id:bookmarkId}:undefined;
  setLegacyDetail(null);setExpandedPlace(false);setLegacyError('');if(!request)return;
  const controller=new AbortController();
  void fetch(`/api/${request.kind==='event'?'events':'directory'}/${encodeURIComponent(request.id)}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('This bookmarked record is unavailable.');const record=await response.json();if(!record||String(record.id)!==request.id)throw Error('The bookmarked source returned an invalid record.');setLegacyDetail(request.kind==='event'?{kind:'event',record}:{kind:'place',record});}).catch(reason=>{if(!controller.signal.aborted)setLegacyError(reason instanceof Error?reason.message:'Bookmarked record could not load.');});
  return()=>controller.abort();
 },[bookmarkKind,bookmarkId]);
 // The pinned release has no chrome opt-out. The 2.0 host owns navigation
 // only when it supplies the drawer. The portal lives directly under body;
 // never capture another screen's dock or disable the map's own map tools.
 useLayoutEffect(() => {
   if (!mapRoom || outdoor) return;
   const root = node.current;
   if (!root) return;
   const select = 'header.production-chrome, [data-mode-switcher]';
   const dockSelect = 'body > nav.z-mobile-dock';
   const retired = new Map<HTMLElement, { hidden: boolean; inert: boolean }>();
   const retire = (element: HTMLElement) => {
     if (retired.has(element)) return;
     retired.set(element, { hidden: element.hidden, inert: element.inert });
     element.hidden = true;
     element.inert = true;
     element.dataset.mapHostChrome = 'retired';
   };
   const update = () => {
     root.querySelectorAll<HTMLElement>(select).forEach(retire);
     document.querySelectorAll<HTMLElement>(dockSelect).forEach(retire);
   };
   const observer = new MutationObserver(records => {
     if (records.some(record => Array.from(record.addedNodes).some(element =>
       element instanceof HTMLElement &&
       (element.matches(select + ', ' + dockSelect) || element.querySelector(select))
     ))) update();
   });
   observer.observe(root, { childList:true, subtree:true });
   observer.observe(document.body, { childList:true });
   update();
   return () => {
     observer.disconnect();
     retired.forEach(({hidden,inert}, element) => {
       element.hidden = hidden;
       element.inert = inert;
       delete element.dataset.mapHostChrome;
     });
   };
 }, [mapRoom, outdoor]);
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
 const closeLegacy=()=>{setLegacyDetail(null);setLegacyError('');const url=new URL(window.location.href);url.searchParams.delete('event');url.searchParams.delete('place');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);};
 useEffect(()=>{
  let disposed=false;let cleanup:(()=>void)|undefined;let releaseStyles:(()=>void)|undefined;
  setError('');
  if(outdoor)return;
  const load=async()=>{
   const acquired=await acquirePinnedMapModule();releaseStyles=acquired.release;
   if(disposed||!node.current){releaseStyles();return;}
   const module=acquired.module;
   const params=new URLSearchParams(window.location.search);
   const bookmark=mapBookmark(params,initialMode());
   if(bookmark.mode==='boardz' && bookmark.selectedId && !params.has('item')){
    const url=new URL(window.location.href);url.search=canonicalBoardBookmark(params,bookmark.selectedId).toString();
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   }else if(bookmark.mode!==initialMode()){const url=new URL(window.location.href);url.searchParams.set('mode',bookmark.mode);window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}
   const result=module.mount(node.current,{initialMode:bookmark.mode,selectedId:bookmark.mode==='outzide'?outzDestinationSelection(window.location.pathname,params,bookmark.mode):bookmark.selectedId,loginHref:(bookmark.mode==='mapz'?'/placez/map':'/map')+'?mode='+bookmark.mode+'&auth=login',placezRenderer});
   cleanup=()=>result.unmount();
   window.dispatchEvent(new CustomEvent('zaylist:map-ready',{detail:{map:'unified',release:release.tag}}));
  };
  void load().catch(reason=>{if(!disposed)setError(reason instanceof Error?reason.message:'Map could not load.');});
  return()=>{disposed=true;cleanup?.();releaseStyles?.();};
 },[attempt,user?.id,placezRenderer,outdoor,mapRoom]);
 return <section className="zaylist-unified-map" aria-label="Zaylist five-mode map" onClickCapture={event=>{
   if (!mapRoom || !(event.target instanceof Element)) return;
   const next=event.target.closest<HTMLElement>('[data-mode-switcher] button[data-mode]')?.dataset.mode;
   if (!next || next===mode) return;
   const room=next==='mapz' ? 'placez' : readRoom(next);
   if (!room || room==='hub') return;
   event.stopPropagation();
   const target=new URL(fullMapHref(room), window.location.origin);
   for (const key of ['lat','lng','zoom','pitch','bearing']) {
     const value=params.get(key);
     if (value!==null) target.searchParams.set(key,value);
   }
   window.location.assign(target.href);
 }} data-live-mode={mode} data-drawer-open={drawerOpen && !nativeDetail && !legacyDetail} data-host-discovery={!nativeDetail && ['mapz','outzide','afterz','zaydark'].includes(mode) ? mode : undefined} data-outz-destination={DestinationCard ? destinationId : undefined} data-outdoor-drawer={outdoor&&drawerOpen?'open':undefined} data-map-release={outdoor?'outzide-terrain':release.tag} data-map-commit={outdoor?undefined:release.commit} style={{position:'fixed',inset:0,zIndex:45,background:'var(--z-black,#050506)','--world-control':controlAccent} as CSSProperties}>
  {outdoor ? <Suspense fallback={<p role="status" className="unified-outz-card-loading">Opening Outzide map…</p>}>
    <OutzideTerrain openDestination={openDestination} active={!!destinationId} drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen} showWorldSwitcher={!mapRoom}/>
    {!mapRoom && <MobileBottomNav/>}
  </Suspense> : <div ref={node} onClickCapture={event=>{
    const destination=(event.target as Element).closest<HTMLElement>('[data-mode-switcher] button[data-mode]')?.dataset.mode;
    if(destination && destination!==mode){
   // The native switcher retains its camera. Do not carry an invitation,
   // a subpage or a sign-up selector into a different room.
   const url=new URL(window.location.href);
   const before=url.search;
   for(const key of ['drawer','gathering','auth','via','event','place','guestPlace','wallPost','tab'])url.searchParams.delete(key);
   if(before!==url.search)window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    }
    if(mode!=='boardz' && (event.target as Element).closest('.production-chrome .site-search-trigger')) setDrawerOpen(true);
  }} style={{width:'100%',height:'100%',position:'relative',isolation:'isolate'}}/>}
  {mode==='zaydark'&&!MAP_DRAWERS_V2_ENABLED&&<div role="status" style={{position:'absolute',inset:0,zIndex:10,display:'grid',placeItems:'center',padding:24,background:'var(--z-black,#050506)',color:'var(--room-zaydark)',fontFamily:'var(--font-display)',fontWeight:800,textTransform:'uppercase',letterSpacing:'.14em',lineHeight:.86,textAlign:'center',fontSize:'clamp(2.5rem,10vw,5.5rem)',textShadow:'0 0 34px color-mix(in srgb, var(--room-zaydark) 45%, transparent)'}}>CUMING SOON</div>}
  {placezPortals}
  {destinationId && DestinationCard && <Suspense fallback={<p className="unified-outz-card-loading" role="status">Opening destination…</p>}>
    <DestinationCard key={destinationId} placeId={destinationId} onClose={closeDestination}
      initial={initialSection} wallPostId={params.get('wallPost')??undefined}/>
  </Suspense>}
  {(!error || (mode==='afterz' && params.has('gathering'))) && !legacyDetail && (!nativeDetail || (outdoor && destinationId)) && <Suspense fallback={null}>
    {mapRoom ? (!nativeDetail && <>
      {veilRoom && <MapStripVeil room={veilRoom}/>}
      <DiscoveryDrawer counts={null} mapRoom={mapRoom}/>
    </>) : (outdoor || MAP_DRAWERS_V2_ENABLED)
      ? <div hidden={nativeDetail} inert={nativeDetail}><MapDrawers open={drawerOpen} onOpenChange={setDrawerOpen} mode={mode} onOpenDestination={openDestination}/></div>
      : <>
        {mode === "afterz" && <AfterzMapDrawer/>}
        {mode === "mapz" && <PlacezMapDrawer/>}
      </>}
  </Suspense>}
  {error&&<div role="alert" style={{position:'absolute',inset:0,display:'grid',placeContent:'center',padding:24,background:'var(--z-black,#050506)',color:'white',gap:16}}><h1>Map unavailable</h1><p>{error}</p><button type="button" onClick={()=>setAttempt(v=>v+1)}>Retry map</button><a href="/b?drawer=eventz">Browse events without the map</a><a href="/">Back to Zaylist</a></div>}
  {legacyError&&<div role="alert" style={{position:'absolute',top:80,left:16,right:16,padding:16,background:'var(--z-black)',color:'white',zIndex:300}}>{legacyError} <button onClick={closeLegacy}>Dismiss</button></div>}
  {legacyDetail&&<Suspense fallback={<p role="status">Loading bookmarked details…</p>}>{legacyDetail.kind==='event'?<EventCard event={legacyDetail.record} onClose={closeLegacy}/>:!expandedPlace?<MapPlacePreview place={legacyDetail.record} onExpand={()=>setExpandedPlace(true)} onClose={closeLegacy} onRequireAuth={()=>setAuthOpen(true)}/>:<PlaceModal place={legacyDetail.record} onClose={closeLegacy} onRequireAuth={()=>setAuthOpen(true)}/>}</Suspense>}
  {authOpen&&!user&&<AuthModal defaultTab={params.get("auth")==="register"?"register":"login"} onClose={()=>{setAuthOpen(false);const url=new URL(window.location.href);url.searchParams.delete('auth');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}}/>}
 </section>;
}
