import {useCallback, useMemo, useEffect, useRef, useState} from 'react';
import {maplibre} from '@/lib/maplibre';
import type {Map as LibreMap, CameraOptions, Marker} from 'maplibre-gl';
import {X} from 'lucide-react';
import {MapWorldControls} from './MapWorldControls';
import {useTerrainDestinations} from './catalog';
import {outzCategoryLabel} from '@shared/outzCategoryLabel';
import {featuredIds, destinationAreas, forestShapes} from './study-map-catalog';
import {DestinationZipline} from './destination-zipline';
import {bundleTitle, waypointOffset} from './study-bundle';
import {createStudyWaypoint, addWaypointStem} from './study-waypoint';
import {readOregonAtlas, oregonTileRequest, addOregonAtlas} from './study-atlas';
import {addTerrain, createContourSource, mountHoodStyle, toneDefaults, updateTerrain} from './study-terrain';
import 'maplibre-gl/dist/maplibre-gl.css';
import './StudyMap.css';

type Place = Parameters<typeof bundleTitle>[0][number];
type Bundle = {members:Place[]; title:string; returnView:CameraOptions; exitZoom:number};
const scenes = [
  {id:'hood',name:'Mount Hood National Forest',center:[-121.695,45.373],zoom:10.7},
  {id:'pinchot',name:'Gifford Pinchot National Forest',center:[-121.86,46.02],zoom:8.7},
  {id:'willamette',name:'Willamette National Forest',center:[-122,44.35],zoom:8.5},
  {id:'gorge',name:'Columbia River Gorge',center:[-122.12,45.615],zoom:11.7},
  {id:'falls',name:'Silver Falls State Park',center:[-122.64805,44.876667],zoom:11.8},
  {id:'oregon',name:'Oregon overview',center:[-120.65,44.04],zoom:5.12},
] satisfies {id:string;name:string;center:[number,number];zoom:number}[];
const start = {center:scenes[0].center,zoom:scenes[0].zoom,pitch:55,bearing:-20};
// Guide (maps/outzide-map): the first visit frames Astoria to Madras, and a
// valid saved camera restores later visits.
const firstVisit = {bounds:[[-123.83,44.63],[-121.13,46.19]] as [[number,number],[number,number]],fitBoundsOptions:{padding:40},pitch:0,bearing:0};
const savedCameraKey = 'zaylist:outzide-camera';
function validCamera(value:{lng:number;lat:number;zoom:number;pitch:number;bearing:number}) {
  const {lng,lat,zoom,pitch,bearing}=value;
  if (![lng,lat,zoom,pitch,bearing].every(Number.isFinite) || Math.abs(lng)>180 || Math.abs(lat)>85) return null;
  return {center:[lng,lat] as [number,number],zoom,pitch,bearing};
}
function readSavedCamera() {
  try {
    const saved = JSON.parse(localStorage.getItem(savedCameraKey) ?? 'null');
    return saved && typeof saved === 'object' ? validCamera({lng:Number(saved.lng),lat:Number(saved.lat),zoom:Number(saved.zoom),pitch:Number(saved.pitch ?? 0),bearing:Number(saved.bearing ?? 0)}) : null;
  } catch { return null; }
}
function readPublicCamera() {
  const params = new URLSearchParams(location.search);
  if (!["lng", "lat", "zoom"].every(key => params.get(key)?.trim())) return readSavedCamera() ?? firstVisit;
  const camera = validCamera({lng:Number(params.get("lng")),lat:Number(params.get("lat")),zoom:Number(params.get("zoom")),
    pitch:Number(params.get("pitch") ?? start.pitch),bearing:Number(params.get("bearing") ?? start.bearing)});
  return camera ?? readSavedCamera() ?? firstVisit;
}
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const dem = createContourSource();
dem.setupMaplibre(maplibre);

export default function OutzideTerrainMap({openDestination,active,drawerOpen,setDrawerOpen}:{openDestination:(id:string)=>void;active:boolean;drawerOpen:boolean;setDrawerOpen:(open:boolean)=>void}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LibreMap|null>(null);
  const activeRef=useRef(active);
  useEffect(()=>{activeRef.current=active;},[active]);
  const [scene,setScene] = useState('hood');
  const {places,error:catalogError,retry}=useTerrainDestinations();
  const [group,setGroup] = useState<Bundle|null>(null);
  const [activity,setActivity] = useState('');
  const [trails,setTrails] = useState(true);
  const [contours,setContours] = useState(false);
  const [relief,setRelief] = useState(true);
  const [ready,setReady] = useState(false);
  const [mapError,setMapError] = useState('');
  const [mapAttempt,setMapAttempt] = useState(0);
  const filtered=useMemo(()=>places.filter(place=>!activity||activity===place.category),[places,activity]);
  const areas=useMemo(()=>destinationAreas(places),[places]);
  const activityOptions=[...new Set(places.map(place=>place.category))].sort();
  const select = useCallback((id:string)=>{
    openDestination(id);
  },[openDestination]);

  useEffect(()=>{
    const container=host.current;
    if(!container)return;
    let disposed=false;
    let map:LibreMap|undefined;
    const timeout=window.setTimeout(()=>{
      if(!disposed&&!map?.loaded()){setMapError('Map still loading. You can browse destinations below.');setDrawerOpen(true);}
    },20000);
    const init=async()=>{
      const [style,atlas]=await Promise.all([fetch('/outzide-map/terrain/basemap.json').then(response=>response.json()),readOregonAtlas()]);
      if(disposed)return;
      map=new maplibre.Map({container,attributionControl:{compact:true},style:mountHoodStyle(style),...readPublicCamera(),minZoom:5,maxZoom:16,maxPitch:75,maxTileCacheSize:72,transformRequest:oregonTileRequest(atlas)});
      mapRef.current=map;
      map.on("moveend",()=>{
        if (!map || !container.isConnected) return;
        const url = new URL(location.href);
        const center = map.getCenter().wrap();
        for (const [key,value] of Object.entries({lng:center.lng,lat:center.lat,zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()})) {
          url.searchParams.set(key,String(Number(value.toFixed(6))));
        }
        history.replaceState(history.state,"",url.pathname+url.search+url.hash);
        try { localStorage.setItem(savedCameraKey,JSON.stringify({lng:center.lng,lat:center.lat,zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()})); } catch {}
      });
      map.addControl(new maplibre.NavigationControl({visualizePitch:true}),'top-right');
      // Guide (maps/outzide-map): locate and zoom remain reachable.
      map.addControl(new maplibre.GeolocateControl({positionOptions:{enableHighAccuracy:false},trackUserLocation:false}),'top-right');
      // MapLibre initially expands compact credits, even on narrow screens.
      const credits=container.querySelector<HTMLDetailsElement>('details.maplibregl-ctrl-attrib');
      const compactCredits=()=>{
        if(!credits?.classList.contains('maplibregl-compact-show'))return;
        credits.open=false;
        credits.classList.remove('maplibregl-compact-show');
        map?.off('styledata',compactCredits);
      };
      map.on('styledata',compactCredits);
      map.once('load',()=>{
        if(!map||disposed)return;
        clearTimeout(timeout);
        addTerrain(map,dem);
        addOregonAtlas(map,atlas);
        setMapError('');
        setReady(true);
        window.dispatchEvent(new CustomEvent('zaylist:map-ready',{detail:{map:'outzide',release:'outzide-terrain'}}));
      });
    };
    void init().catch(reason=>{if(!disposed){console.warn('[outzide] map failed to start',reason);setMapError("Map's resting. Everything still works below.");setDrawerOpen(true);}});
    return ()=>{disposed=true;clearTimeout(timeout);map?.remove();mapRef.current=null;};
  },[setDrawerOpen,mapAttempt]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready)return;
    updateTerrain(map,toneDefaults);
    map.setLayoutProperty('forest-trails','visibility',trails?'visible':'none');
    map.setLayoutProperty('contours','visibility',contours&&relief?'visible':'none');
    map.setTerrain(relief?{source:'relief',exaggeration:1}:null);
  },[ready,trails,contours,relief]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready)return;
    let markers:Marker[]=[];
    let frames:Array<(frame:number)=>void>=[];
    let frame=0;
    // Apply filters to existing bundles so a nearby pin never changes families.
    const matchingIds=new Set(filtered.map(place=>place.id));
    const scopedAreas=areas.map(area=>({...area,members:area.members.filter(place=>matchingIds.has(place.id))})).filter(area=>area.members.length);
    const areaByMember=new Map(areas.flatMap(area=>area.members.map(place=>[place.id,area] as const)));
    function expand(members:Place[], title:string) {
      if(!map)return;
      const bounds = new maplibre.LngLatBounds();
      for(const place of members) if(place.coordinates)bounds.extend(place.coordinates);
      const returnView={center:map.getCenter(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()};
      const tall=map.getCanvas().clientHeight>620;
      const padding={top:tall?120:50,right:56,bottom:tall?130:65,left:42};
      const camera=map.cameraForBounds(bounds,{padding,bearing:0,maxZoom:15.5});
      if(!camera)return;
      setDrawerOpen(false);
      setGroup({members,title,returnView,exitZoom:(camera.zoom??15.5)-.65});
      map.easeTo({...camera,pitch:0,bearing:0,duration:preference.matches?0:550});
    }
    function render(){
      if (!map) return;
      for(const marker of markers)marker.remove();
      markers=[];frames=[];frame=0;
      const canvas=map.getCanvas();
      if(group) {
        if(!map.isMoving() && map.getZoom()<group.exitZoom){
          setGroup(null);
          return;
        }
        const occupied:Parameters<typeof waypointOffset>[5]=[];
        if(!map.isMoving() && !group.members.some(place=>place.coordinates && map.getBounds().contains(place.coordinates))){
          setGroup(null);
          return;
        }
        const visiblePicks=filtered.filter(place=>featuredIds.has(place.id)&&place.coordinates&&map.getBounds().contains(place.coordinates));
        for(const place of [...visiblePicks,...group.members]){
          if(!place.coordinates)continue;
          const point=map.project(place.coordinates);
          const offset:[number,number]=featuredIds.has(place.id)?[0,0]:waypointOffset(point.x,point.y,'member',canvas.clientWidth,canvas.clientHeight,occupied);
          const waypoint=createStudyWaypoint([place],()=>select(place.id));
          addWaypointStem(waypoint.button,offset);
          frames.push(waypoint.showFrame);
          markers.push(new maplibre.Marker({element:waypoint.button,anchor:'bottom',offset})
            .setLngLat(place.coordinates).addTo(map));
        }
        return;
      }
      // Always project our stable geographic areas. Screen-distance clustering
      // would reabsorb the top 25 and merge opposite sides of a large forest.
      const visible=scopedAreas.map(area=>{
        const [lng,lat]=area.anchor.coordinates;
        return {...area,...map!.project([lng,lat]),lng,lat};
      }).filter(p=>p.x>=-100 && p.y>=-100 && p.x<=canvas.clientWidth+100 && p.y<=canvas.clientHeight+100);
      const overview=map.getZoom()<9;
      const occupied:Parameters<typeof waypointOffset>[5]=[];
      visible.sort((a,b)=>Number(featuredIds.has(b.members[0].id))-Number(featuredIds.has(a.members[0].id))||b.members.length-a.members.length);
      for(const result of visible){
        const pinned=featuredIds.has(result.members[0].id);
        const unit=result.members[0].details?.bundleArea;
        const anchor=areaByMember.get(result.members[0].id);
        const title=pinned?undefined:typeof unit==='string'&&anchor?unit+' · '+anchor.anchor.name:bundleTitle(result.members);
        const waypoint=createStudyWaypoint(result.members,()=>{
          if(pinned)select(result.members[0].id);
          else expand(result.members,title!);
        },title);
        if(!pinned && typeof unit==='string'){
          waypoint.button.dataset.forest=unit;
          waypoint.button.dataset.shape=forestShapes[unit]??'ridgeline';
        }
        waypoint.button.dataset.featured=String(pinned);
        waypoint.showFrame(0);
        frames.push(waypoint.showFrame);
        let offset:[number,number]=[0,0];
        if(overview && pinned){
          occupied.push({left:result.x-15,right:result.x+15,top:result.y-34,bottom:result.y+3});
        }else if(overview){
          const proposed=occupied.slice();
          const candidate=waypointOffset(result.x,result.y,'caption',canvas.clientWidth,canvas.clientHeight,proposed);
          const onScreen=result.x>=8 && result.x<canvas.clientWidth-8 && result.y>88 && result.y<canvas.clientHeight-105;
          const room=onScreen && Math.hypot(...candidate)<32 && proposed.length>occupied.length;
          if(room){
            offset=candidate;
            occupied.push(proposed[proposed.length-1]);
          }else{
            waypoint.button.classList.add('study-waypoint-distant');
          }
        }
        waypoint.button.classList.toggle('study-waypoint-overview',overview);
        addWaypointStem(waypoint.button,offset);
        markers.push(new maplibre.Marker({element:waypoint.button,anchor:'bottom',offset}).setLngLat([result.lng,result.lat]).addTo(map));
      }
    }
    render();
    map.on('moveend',render);
    const resetMotion=()=>{if(preference.matches)for(const update of frames)update(0);};
    preference.addEventListener('change',resetMotion);
    const timer=window.setInterval(()=>{
      if(activeRef.current||document.hidden||preference.matches)return;
      frame=frame+1;
      for(const update of frames)update(frame);
    },1800);
    return ()=>{clearInterval(timer);preference.removeEventListener('change',resetMotion);map.off('moveend',render);for(const marker of markers)marker.remove();};
  },[areas,filtered,ready,select,group,setDrawerOpen]);

  const move = (id:string) => {
    const chosen=scenes.find(entry=>entry.id===id);
    if(!chosen)return;
    setScene(id);
    setGroup(null);
    mapRef.current?.flyTo({center:chosen.center,zoom:chosen.zoom,pitch:relief&&id!=='oregon'?55:0,bearing:id==='oregon'?0:-20,duration:preference.matches?0:700});
  };
  const leaveBundle=()=>{
    if(!group)return;
    mapRef.current?.easeTo({...group.returnView,duration:preference.matches?0:450});
    setGroup(null);
  };
  // Guide (maps/outzide-map): activity filters with a key that names each
  // activity rather than relying on color, a result count and a clear action.
  const keyRow=<div className="outz-map-key" role="group" aria-label="Activities">
    <span className="outz-map-count" role="status" aria-live="polite">{filtered.length} {filtered.length===1?'spot':'spots'}</span>
    {activityOptions.map(k=><button key={k} type="button" className="outz-map-chip" aria-pressed={activity===k}
      onClick={()=>{setGroup(null);setActivity(activity===k?'':k);}}>{outzCategoryLabel(k,k)}</button>)}
    {activity&&<button type="button" className="outz-map-chip outz-map-clear" onClick={()=>{setGroup(null);setActivity('');}}>Clear</button>}
  </div>;
  return <main className="outz-new-map" inert={active}>
    <MapWorldControls keyRow={keyRow}>
      <label>Area<select aria-label="National forest or area" value={scene} onChange={e=>move(e.target.value)}>
        {scenes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Activity<select value={activity} onChange={e=>{setGroup(null);setActivity(e.target.value);}}>
        <option value="">All activities</option>{activityOptions.map(k=><option value={k} key={k}>{outzCategoryLabel(k,k)}</option>)}
      </select></label>
      <label><input type="checkbox" checked={trails} onChange={e=>setTrails(e.target.checked)}/> Forest trails</label>
      <label><input type="checkbox" checked={contours} onChange={e=>setContours(e.target.checked)}/> High-elevation contours</label>
      <label><input type="checkbox" checked={relief} onChange={e=>{setRelief(e.target.checked);mapRef.current?.easeTo({pitch:e.target.checked?55:0,duration:preference.matches?0:350});}}/> 3D terrain</label>
      <button type="button" onClick={()=>move(scene)}>Reset view</button>
      <button type="button" popoverTarget="outz-map-settings" popoverTargetAction="hide">Done</button>
    </MapWorldControls>
    <div ref={host} className="outz-new-canvas" aria-label="Interactive Outzide terrain map"/>
    {group&&!drawerOpen&&<DestinationZipline key={group.members.map(p=>p.id).join(',')} places={group.members} title={group.title} onOpen={select} paused={active}/>}
    {catalogError&&<p className="outz-new-status" role="alert">Destination data could not load. <button onClick={retry}>Retry</button></p>}
    {mapError&&<p className="outz-new-status" role="status">{mapError} <button type="button" onClick={()=>{setMapError('');setMapAttempt(v=>v+1);}}>Retry</button></p>}
    {group&&!drawerOpen&&<button className="outz-leave-group" type="button" onClick={leaveBundle} aria-label="Back to map overview"><X size={18}/> {group.title}</button>}
  </main>;
}
