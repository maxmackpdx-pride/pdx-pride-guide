import type { FilterSpecification, Map as NativeMap } from 'maplibre-gl';
import { cell, coverageAt, key, loadCell, mask, type Coverage, type Detail } from './contract';
import { outsideOnly } from './extrusion';
import { citySurface, surfaceId, type Resident } from './surface';

const maskId='zay-city-unfinished', firstZoom=9;
const maxActive=4;
const deadline=15000;

// Keep the existing map beneath staged coverage. A held or unknown child
// never becomes visible because a sibling or coarse parent was accepted.
export function installCity(map:NativeMap, data:Coverage, own:(active:boolean)=>void, retry:()=>void){
  const root=map.getContainer();
  const visible=new Map<string,Resident>(), cached=new Map<string,Resident>();
  const requests=new Map<string,AbortController>();
  const saved=new Map<string,FilterSpecification|null>();
  let disposed=false, interrupted=false, owned=false, mounted=false;
  let wanted=new Map<string,Detail>();
  const canvas=map.getCanvas();
  const previousDescription=canvas.getAttribute('aria-description');
  function describeCanvas(missing:boolean){
    if(missing)canvas.setAttribute('aria-description','City coverage coming soon in this area.');
    else if(previousDescription===null)canvas.removeAttribute('aria-description');
    else canvas.setAttribute('aria-description',previousDescription);
  }
  const label=document.createElement('div');
  label.className='city-status';label.dataset.cityLabel='';label.setAttribute('role','status');
  label.hidden=true;
  const credits=installCredits(root);
  const geometry=mask(data);
  // Fill the base underneath admitted high terrain as well. On a tilted
  // camera an elevated southern edge projects north of its z=0 cutout.
  // The opaque, verified terrain renders over this bed. Never expose a
  // geometric hole when a visible child is still being fetched.
  const bed={type:'Polygon' as const,coordinates:[geometry.coordinates[0][0]]};
  // MapLibre within() ignores polygons. The native distance operator also
  // handles polygon interiors and intersections, including tilted extrusions.
  const outside: FilterSpecification=['>', ['distance',{type:'Polygon',coordinates:[data.outline]}],0];

  const oldEffects=['demo-mapz-ground-lights','demo-mapz-bridge-decks'];
  function retireEffects() {
    // These are custom layers and are omitted by getStyle().layers.
    if(!owned || disposed || interrupted)return;
    for(const id of oldEffects)if(map.getLayer(id))map.removeLayer(id);
  }
  function setOwned(active:boolean) {
    if(owned===active)return;
    owned=active;credits.visible(active);own(active);if(active)queueMicrotask(retireEffects);
  }
  function isMissing(x:number,y:number) {
    const p=map.unproject([x,y]);
    return coverageAt(data,p.lng,p.lat)==='coming-soon';
  }
  // The label is anchored only where the whole chip fits over unfinished
  // geography. It never claims an admitted area, intercepts a pan or sits in
  // the drawer. Its sampling does not dispatch requests.
  function describe() {
    if(disposed || interrupted)return;
    const {lng,lat}=map.getCenter(), location=coverageAt(data,lng,lat);
    const active=map.getZoom()>=firstZoom;
    const center=key(...cell(lng,lat));
    const status=!active?'outside':location==='ready'&&wanted.has(center)&&!visible.has(center)?'loading':location;
    if (root.dataset.cityCoverage!==status){
      root.dataset.cityCoverage=status;describeCanvas(status==='coming-soon');
    }
    const width=root.clientWidth, height=root.clientHeight;
    const drawer=root.closest('.zaylist-unified-map')?.querySelector<HTMLElement>('.mobile-home__band, [data-map-drawer]');
    const band=drawer?.getBoundingClientRect();
    const bottom=band && band.width>=width*.65 ? Math.min(height,band.top) : height;
    if(active && bottom>155 && width>158){
      // The grip occupies the center of the bottom strip. A narrow wedge
      // can fit next to it even when the usual center anchor is clear.
      const side=Math.max(68,Math.min(width*.32,width/2-76));
      const xs=[width/2,side,width-side,width/2-82,width/2+82];
      if(width>=700)xs.push(width*.15,width*.85);
      const ys=[Math.min(height*.34,Math.max(104,bottom*.65)),bottom-22,bottom-43,bottom*.45,bottom*.82];
      for(const y of ys)for(const x of xs){
        if(x<66 || x>width-66 || y<96 || y+21>=bottom || !isMissing(x,y))continue;
        if(band && bottom-y<45 && Math.abs(x-width/2)<72)continue;
        if(![-62,0,62].every(dx=>[-17,17].every(dy=>isMissing(x+dx,y+dy))))continue;
        if(label.textContent!=='Coming soon')label.textContent='Coming soon';
        label.style.left=Math.round(x)+'px'; label.style.top=Math.round(y)+'px';
        label.hidden=false;return;
      }
    }
    label.hidden=true;
  }

  const drawerChanged=(event:TransitionEvent)=>{
    if(event.target instanceof Element && event.target.matches('.mobile-home__sheet,.mobile-home__band'))describe();
  };
  function cancelAll() {
    for (const request of requests.values())request.abort();
    requests.clear();wanted.clear();visible.clear();cached.clear();
  }
  function pump() {
    if(disposed || interrupted)return;
    for (const [id,row] of wanted) {
      if(requests.size>=maxActive)break;
      if(visible.has(id)||requests.has(id))continue;
      const controller=new AbortController();
      requests.set(id,controller);
      const timer=window.setTimeout(()=>controller.abort(),deadline);
      void loadCell(row,controller.signal).then(payload=>{
        if(disposed||interrupted||requests.get(id)!==controller||!wanted.has(id))return;
        const cell={row,data:payload};visible.set(id,cell);cached.set(id,cell);
        map.triggerRepaint();describe();
      }).catch(()=>{
        if(!disposed && !interrupted && requests.get(id)===controller && wanted.has(id))retry();
      }).finally(()=>{
        window.clearTimeout(timer);
        if(requests.get(id)===controller) {requests.delete(id);pump();}
      });
    }
  }
  function refresh(){
    if(disposed || interrupted || !mounted)return;
    const bounds=map.getBounds();
    const [left,top]=cell(bounds.getWest(),bounds.getNorth());
    const [right,bottom]=cell(bounds.getEast(),bounds.getSouth());
    const center=map.getCenter(),[cx,cy]=cell(center.lng,center.lat);
    const active=map.getZoom()>=firstZoom;
    const distance=(d:Detail)=>(d.x-cx)**2+(d.y-cy)**2;
    const candidates=active?[...data.tiles.values()].filter(d=>d.x>=left && d.x<=right && d.y>=top && d.y<=bottom):[];
    wanted=new Map(candidates.sort((a,b)=>distance(a)-distance(b)).map(d=>[key(d.x,d.y),d]));
    setOwned(active && (wanted.size>0 || coverageAt(data,center.lng,center.lat)!=='outside'));
    for(const [id,r] of requests) if(!wanted.has(id)){requests.delete(id);r.abort();}
    for(const id of visible.keys()) if(!wanted.has(id))visible.delete(id);
    for(const id of wanted.keys()) {
      const hit=cached.get(id);
      if(hit){cached.delete(id);cached.set(id,hit);visible.set(id,hit);}
    }
    for(const id of cached.keys()) if(cached.size>12 && !wanted.has(id))cached.delete(id);
    pump();describe();map.triggerRepaint();
  }
  function bind() {
    if(disposed || interrupted)return;
    const layers=map.getStyle()?.layers;
    if(!layers)return;
    try {
      // Keep old extrusions outside the actual polygon. Suppress double
      // roofs inside it, including the vendor's late-added building layer.
      for(const layer of layers){
        if(layer.type!=='fill-extrusion' || saved.has(layer.id))continue;
        const prior=map.getFilter(layer.id)??null;
        saved.set(layer.id,prior);
        map.setFilter(layer.id,outsideOnly(prior,outside));
      }
      const before=layers.find(layer=>layer.type==='symbol')?.id;
      if(!map.getSource(maskId))map.addSource(maskId,{type:'geojson',data:bed,tolerance:0,maxzoom:18});
      if(!map.getLayer(maskId))map.addLayer({id:maskId,source:maskId,type:'fill',minzoom:firstZoom,
        paint:{'fill-color':'rgb(90,94,101)','fill-opacity':.78,'fill-antialias':false}},before);
      if(!map.getLayer(surfaceId))map.addLayer(citySurface(visible,retry),before);
      mounted=true;refresh();
    } catch {retry();}
  }
  function reload() {
    saved.clear();mounted=false;
    queueMicrotask(bind);
  }
  function onStyle(){
    if(owned && !disposed && oldEffects.some(id=>map.getLayer(id)))queueMicrotask(retireEffects);
    if(!disposed && mounted && !interrupted &&
       map.getStyle()?.layers.some(l=>l.type==='fill-extrusion'&&!saved.has(l.id))) queueMicrotask(bind);
  }
  function lose(){interrupted=true;credits.visible(false);label.hidden=true;cancelAll();}
  function regain(){
    interrupted=false;credits.visible(owned);
    if(map.getLayer(surfaceId))map.removeLayer(surfaceId);
    queueMicrotask(bind);
  }
  function dispose() {
    disposed=true;credits.remove();label.remove();describeCanvas(false);cancelAll();
    document.removeEventListener('transitionend',drawerChanged);
    map.off('style.load',reload);map.off('styledata',onStyle);
    map.off('move',describe);map.off('moveend',refresh);map.off('resize',refresh);
    map.off('webglcontextlost',lose);map.off('webglcontextrestored',regain);
    if(!map.getStyle())return;
    for(const id of [surfaceId,maskId])if(map.getLayer(id))map.removeLayer(id);
    if(map.getSource(maskId))map.removeSource(maskId);
    for(const [id,value] of saved)if(map.getLayer(id))map.setFilter(id,value);
  }
  root.appendChild(label);
  document.addEventListener('transitionend',drawerChanged);
  map.on('style.load',reload);map.on('styledata',onStyle);
  map.on('move',describe);map.on('moveend',refresh);map.on('resize',refresh);
  map.on('webglcontextlost',lose);map.on('webglcontextrestored',regain);
  bind();
  return dispose;
}

// Credits belong to the geographic surface, independently of world and
// drawer state. No contribution by any specific DEM sample is inferred.
function installCredits(root:HTMLElement) {
  const button=document.createElement('button');
  button.type='button'; button.className='city-credits'; button.hidden=true;
  button.textContent='City of Portland · Terrain credits';
  button.setAttribute('aria-haspopup','dialog');
  const sheet=document.createElement('dialog');
  sheet.className='city-sources';
  sheet.setAttribute('aria-label','Map sources and accuracy');
  const heading=document.createElement('h2');
  heading.textContent='Map sources';
  const close=document.createElement('button');
  close.type='button'; close.textContent='Close';
  sheet.append(heading,close);
  const paragraph=(text:string)=>{
    const p=document.createElement('p');p.textContent=text;sheet.append(p);
  };
  const link=(name:string,href:string)=>{
    const a=document.createElement('a');
    a.href=href; a.textContent=name; a.target='_blank'; a.rel='noopener noreferrer';
    sheet.append(a);
  };
  paragraph('This map is an illustration. Heights, road widths and elevations are approximate. The vertical reference is unresolved. Do not use for surveying or navigation.');
  link('City of Portland open data','https://www.portlandmaps.com/bps/arpa/tos.pdf');
  link('Mapterhorn terrain and attribution','https://mapterhorn.com/attribution/');
  link('USGS 3D Elevation Program','https://www.usgs.gov/3d-elevation-program');
  paragraph('Terrain may include both USGS and Copernicus data. Where Copernicus data contributes, the following notices apply.');
  paragraph('produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved');
  paragraph('The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.');
  link('Copernicus WorldDEM-30 licence','https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf#page=2');
  button.onclick=()=>{if(!sheet.open)sheet.showModal();};
  close.onclick=()=>sheet.close();
  sheet.onkeydown=event=>event.stopPropagation();
  (root.closest('.zaylist-unified-map')??root).append(button);
  document.body.append(sheet);
  return {
    visible(active:boolean){ button.hidden=!active; if(!active && sheet.open)sheet.close(); },
    remove(){ if(sheet.open)sheet.close(); sheet.remove(); button.remove(); }
  };
}
