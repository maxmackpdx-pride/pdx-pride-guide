import {useCallback, useMemo, useEffect, useRef, useState} from 'react';
import {maplibre} from '@/lib/maplibre';
import type {Map as LibreMap, CameraOptions, Marker} from 'maplibre-gl';
import {MapPin, RotateCcw, SlidersHorizontal, X} from 'lucide-react';
import {useTerrainDestinations} from './catalog';
import {outzCategoryLabel} from '@shared/outzCategoryLabel';
import {featuredIds, destinationAreas, forestShapes} from './study-map-catalog';
import {DestinationZipline} from './destination-zipline';
import {bundleTitle, waypointOffset} from './study-bundle';
import {createStudyWaypoint, addWaypointStem} from './study-waypoint';
import {readOregonAtlas, oregonTileRequest, addOregonAtlas} from './study-atlas';
import {addTerrain, createContourSource, mountHoodStyle, resolveTone, toneDefaults, toneFields, updateTerrain, type Tone} from './study-terrain';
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
  const [panel,setPanel] = useState<'tune'|null>(null);
  const [activity,setActivity] = useState('');
  const [tone,setTone] = useState<Tone>(toneDefaults);
  const [trails,setTrails] = useState(true);
  const [contours,setContours] = useState(false);
  const [relief,setRelief] = useState(true);
  const [pitch,setPitch] = useState(55);
  const [bearing,setBearing] = useState(-20);
  const [ready,setReady] = useState(false);
  const [mapError,setMapError] = useState('');
  const [copyStatus,setCopyStatus] = useState('');
  const filtered=useMemo(()=>places.filter(place=>!activity||activity===place.category),[places,activity]);
  const areas=useMemo(()=>destinationAreas(places),[places]);
  const [atlasReady,setAtlasReady]=useState(false);
  const activityOptions=[...new Set(places.map(place=>place.category))].sort();
  const select = useCallback((id:string)=>{
    openDestination(id);
  },[openDestination]);

  useEffect(()=>{
    const container=host.current;
    if(!container)return;
    let disposed=false;
    let map:LibreMap|undefined;
    const updateCamera=()=>{
      if(!map)return;
      setPitch(Math.round(map.getPitch()));
      setBearing(Math.round(map.getBearing()));
    };
    const timeout=window.setTimeout(()=>{
      if(!disposed&&!map?.loaded()){setMapError('Map still loading. You can browse destinations below.');setDrawerOpen(true);}
    },20000);
    const init=async()=>{
      const [style,atlas]=await Promise.all([fetch('/outzide-map/terrain/basemap.json').then(response=>response.json()),readOregonAtlas()]);
      if(disposed)return;
      map=new maplibre.Map({container,style:mountHoodStyle(style),...start,minZoom:5,maxZoom:16,maxPitch:75,maxTileCacheSize:72,transformRequest:oregonTileRequest(atlas)});
      mapRef.current=map;
      map.addControl(new maplibre.NavigationControl({visualizePitch:true}),'top-right');
      map.on('moveend',updateCamera);
      map.once('load',()=>{
        if(!map||disposed)return;
        clearTimeout(timeout);
        addTerrain(map,dem);
        setAtlasReady(addOregonAtlas(map,atlas));
        setMapError('');
        setReady(true);
        window.dispatchEvent(new CustomEvent('zaylist:map-ready',{detail:{map:'outzide',release:'outzide-terrain'}}));
      });
    };
    void init().catch(()=>{if(!disposed){setMapError('The map could not load. You can still browse destinations.');setDrawerOpen(true);}});
    return ()=>{disposed=true;clearTimeout(timeout);map?.remove();mapRef.current=null;};
  },[setDrawerOpen]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!ready)return;
    updateTerrain(map,tone);
    map.setLayoutProperty('forest-trails','visibility',trails?'visible':'none');
    map.setLayoutProperty('contours','visibility',contours&&relief?'visible':'none');
    map.setTerrain(relief?{source:'relief',exaggeration:1}:null);
  },[ready,tone,trails,contours,relief]);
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
      setPanel(null);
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
  const recipe=JSON.stringify({scene,relief,pitch,bearing,trails,contours,tone,resolved:resolveTone(tone)},null,2);
  const leaveBundle=()=>{
    if(!group)return;
    mapRef.current?.easeTo({...group.returnView,duration:preference.matches?0:450});
    setPanel(null);
    setGroup(null);
  };
  return <main className="outz-new-map" inert={active}>
    <header className="outz-new-header">
      <a href="/outzide/places" aria-label="Outzide destinations on Zaylist"><img src="/outzide-native/outzide-full.png" alt="Outzide"/></a>
      <label><span className="sr-only">National forest or area</span><select aria-label="National forest or area" value={scene} onChange={event=>move(event.target.value)}>
        <optgroup label="National forests">{scenes.slice(0,3).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>
        <optgroup label="Other areas">{scenes.slice(3).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>
      </select></label>
    </header>
    <div ref={host} className="outz-new-canvas" aria-label="Interactive Outzide terrain map"/>
    {group&&!panel&&!drawerOpen&&<DestinationZipline key={group.members.map(p=>p.id).join(',')} places={group.members} title={group.title} onOpen={select} paused={active}/>}
    {catalogError&&<p className="outz-new-status" role="alert">Destination data could not load. <button onClick={retry}>Retry</button></p>}
    {mapError&&<p className="outz-new-status" role="status">{mapError}</p>}
    <div className="outz-new-tools">
      <button type="button" aria-pressed={relief} onClick={()=>{
        const next=!relief;setRelief(next);mapRef.current?.easeTo({pitch:next?55:0,duration:preference.matches?0:350});
      }}>3D</button>
      <button type="button" aria-label="Reset map view" onClick={()=>move(scene)}><RotateCcw size={18}/></button>
    </div>
    <section className="outz-new-discovery" aria-label="Outzide discovery">
      <div className="outz-new-sheet-heading">
        <div><h1>{group?group.title:scenes.find(item=>item.id===scene)?.name}</h1><p>{group?`${group.members.length} places`:`${places.filter(p=>featuredIds.has(p.id)).length} featured · ${areas.filter(a=>!featuredIds.has(a.anchor.id)).length} area bundles`}</p></div>
        <div>
          <button type="button" aria-expanded={drawerOpen} onClick={()=>{setPanel(null);setDrawerOpen(!drawerOpen);}}><MapPin size={16}/> {drawerOpen?'Close drawer':'Explore'}</button>
          <button type="button" aria-expanded={panel==='tune'} onClick={()=>{setDrawerOpen(false);setPanel(panel==='tune'?null:'tune');}}><SlidersHorizontal size={16}/> Tune</button>
          {group&&!panel&&!drawerOpen&&<button type="button" aria-label="Back to map overview" onClick={leaveBundle}><X size={17}/></button>}
          {panel&&<button type="button" aria-label="Close discovery panel" onClick={()=>{setPanel(null);}}><X size={17}/></button>}
        </div>
      </div>
      {panel==='tune'&&<div className="outz-new-sheet-body outz-new-tune">
        <label>Activity<select value={activity} onChange={e=>{setGroup(null);setActivity(e.target.value);}}>
          <option value="">All activities</option>{activityOptions.map(k=><option value={k} key={k}>{outzCategoryLabel(k,k)}</option>)}
        </select></label>
        <div className="outz-new-layers">
          <button aria-pressed={trails} onClick={()=>setTrails(!trails)}>Trails</button>
          <button aria-pressed={contours} onClick={()=>setContours(!contours)}>High-elevation contours</button>
          {atlasReady&&<span>Oregon imagery</span>}
        </div>
        <label>Pitch <output>{pitch}°</output><input aria-label="Pitch" type="range" min={0} max={75} value={pitch} onChange={event=>{const next=Number(event.target.value);setPitch(next);mapRef.current?.setPitch(next);}}/></label>
        <label>Rotation <output>{bearing}°</output><input aria-label="Rotation" type="range" min={-180} max={180} value={bearing} onChange={event=>{const next=Number(event.target.value);setBearing(next);mapRef.current?.setBearing(next);}}/></label>
        {toneFields.map(field=><label key={field.key}>{field.label} <output>{tone[field.key]}</output><input aria-label={field.label}
          type="range" min={field.min} max={field.max} value={tone[field.key]} onChange={event=>setTone({...tone,[field.key]:Number(event.target.value)})}/></label>)}
        <label>Map settings<textarea aria-label="Map settings" value={recipe} readOnly rows={6}/></label>
        <div className="outz-new-layers"><button type="button" onClick={()=>setTone(toneDefaults)}>Reset color</button><button type="button" onClick={async()=>{
          try{await navigator.clipboard.writeText(recipe);setCopyStatus('Copied.');}catch{setCopyStatus('Select and copy the settings above.');}
        }}>Copy settings</button><small role="status">{copyStatus}</small></div>
      </div>}
    </section>
  </main>;
}
