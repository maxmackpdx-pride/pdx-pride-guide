import { type Map as LibreMap, type StyleSpecification, type ImageSourceSpecification } from 'maplibre-gl';
import contours from 'maplibre-contour';

const demTiles = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const cyan = getComputedStyle(document.documentElement).getPropertyValue('--neon-cyan').trim();
const orange = getComputedStyle(document.documentElement).getPropertyValue('--neon-orange').trim();
const art: {id:string, filename:string, coordinates:ImageSourceSpecification['coordinates'], minzoom?:number}[] = [
  {id:'study-hood', filename:'hood-blend.webp', coordinates:[[-121.728515625,45.3984499763],[-121.640625,45.3984499763],[-121.640625,45.33670191],[-121.728515625,45.33670191]]},
  {id:'study-gorge', filename:'gorge-blend.webp', coordinates:[[-122.16796875,45.64476822],[-122.080078125,45.64476822],[-122.080078125,45.58328976],[-122.16796875,45.58328976]]},
  {id:'study-silver-falls', filename:'silver-falls.webp', coordinates:[[-122.783203125,44.96479793033102],[-122.51953125,44.96479793033102],[-122.51953125,44.77793589631623],[-122.783203125,44.77793589631623]], minzoom:10.5},
];
export const toneDefaults = {mix:80, contrast:20, saturation:45, brightness:50, vibrancy:45, hue:0, sharpness:20, dehaze:15, structure:45, hdr:20};
export type Tone = typeof toneDefaults;
export const toneFields: {key:keyof Tone; label:string; min:number; max:number}[] = [
  {key:'mix',label:'Layer blend',min:0,max:100}, {key:'contrast',label:'Contrast',min:-100,max:100},
  {key:'saturation',label:'Saturation',min:-100,max:100}, {key:'brightness',label:'Brightness',min:0,max:100},
  {key:'vibrancy',label:'Vibrancy',min:-100,max:100}, {key:'hue',label:'Color hue',min:-180,max:180},
  {key:'sharpness',label:'Sharpness',min:0,max:100}, {key:'dehaze',label:'Dehaze',min:0,max:100},
  {key:'structure',label:'Terrain structure',min:0,max:100}, {key:'hdr',label:'HDR',min:0,max:100},
];
export function mountHoodStyle(style:StyleSpecification) {
  return { ...style, layers:style.layers.map(layer =>
    layer.type==='line' && (/^waterway/.test(layer.id) || /^(highway_|(?:road|bridge|tunnel)_)/.test(layer.id))
      ? {...layer,layout:{...layer.layout,visibility:'none' as const}}
      : layer,
  )};
}
export function addTerrain(map:LibreMap, dem:InstanceType<typeof contours.DemSource>) {
  const firstLabel = map.getStyle().layers.find(layer=>layer.type==='symbol')?.id;
  map.addSource('relief',{type:'raster-dem',tiles:[demTiles],encoding:'terrarium',tileSize:512,maxzoom:13,
    attribution:'<a href="https://mapterhorn.com/attribution/">Mapterhorn</a>'});
  map.setTerrain({source:'relief',exaggeration:1});
  map.addLayer({id:'shade',type:'hillshade',source:'relief',paint:{'hillshade-exaggeration':.45,
    'hillshade-shadow-color':'rgb(3, 16, 9)','hillshade-highlight-color':'rgb(139, 171, 67)'}});
  map.addSource('usgs-imagery',{type:'raster',tiles:['https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'],
    tileSize:256,maxzoom:16, attribution:'USDA / USGS The National Map'});
  map.addLayer({id:'usgs-imagery',type:'raster',source:'usgs-imagery',paint:{'raster-opacity':.2,'raster-saturation':.45,
    'raster-contrast':.2,'raster-brightness-min':.02,'raster-brightness-max':.96}},firstLabel);
  for (const entry of art) {
    map.addSource(entry.id,{type:'image',url:'/outzide-map/terrain/'+entry.filename,coordinates:entry.coordinates});
    map.addLayer({id:entry.id,type:'raster',source:entry.id,minzoom:entry.minzoom},firstLabel);
  }
  const water = map.getLayer('water');
  if (water?.type==='fill') {
    map.setPaintProperty('water','fill-color',cyan);
    map.setPaintProperty('water','fill-opacity',.18);
    map.addLayer({id:'water-accent',type:'fill',source:water.source,'source-layer':'water',
      filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':cyan,'fill-opacity':.11}},firstLabel);
  }
  map.addSource('forest-trails',{type:'geojson',data:'/outzide-map/routes.json',attribution:'U.S. Forest Service trails'});
  map.addLayer({id:'forest-trails',type:'line',source:'forest-trails',paint:{'line-color':cyan,'line-width':1.3,
    'line-opacity':.7,'line-dasharray':[2,2]}},firstLabel);
  map.addSource('contour-data',{type:'vector',maxzoom:15,tiles:[dem.contourProtocolUrl({multiplier:3.28084,
    thresholds:{11:[500,2000],13:[200,1000],15:[100,500]},contourLayer:'contours',elevationKey:'ele',levelKey:'level'})]});
  map.addLayer({id:'contours',type:'line',source:'contour-data','source-layer':'contours',minzoom:11.5,
    filter:['all',['>=',['get','ele'],800],['==',['get','level'],1]],layout:{visibility:'none'},
    paint:{'line-color':orange,'line-width':1,'line-opacity':.24}},firstLabel);
}
export function createContourSource() {
  return new contours.DemSource({id:'outzide-field-dem',url:demTiles,encoding:'terrarium',maxzoom:13,worker:true,cacheSize:16});
}
function clamp(value:number, low:number, high:number) {return Math.max(low,Math.min(high,value));}
export function resolveTone(tone:Tone) {
  const delta=(key:keyof Tone)=>tone[key]-toneDefaults[key];
  return {
    'raster-opacity': 1-tone.mix/100,
    'raster-contrast': clamp(tone.contrast/100+delta('sharpness')*.0015+delta('dehaze')*.0015+delta('hdr')*.001,-1,1),
    'raster-saturation': clamp(tone.saturation/100+delta('vibrancy')*.006+delta('hdr')*.0015,-1,1),
    'raster-brightness-min': clamp(.02+delta('brightness')*.004-delta('dehaze')*.0005,0,.5),
    'raster-brightness-max': clamp(.96+delta('brightness')*.004+delta('hdr')*.0005,.5,1),
    'raster-hue-rotate': tone.hue,
    'raster-resampling': tone.sharpness>=70?'nearest':'linear',
  } as const;
}
export function updateTerrain(map:LibreMap, tone:Tone) {
  if (!map.getLayer('usgs-imagery')) return;
  for (const [key,value] of Object.entries(resolveTone(tone))) map.setPaintProperty('usgs-imagery',key as keyof ReturnType<typeof resolveTone>,value);
  for (const entry of art) map.setPaintProperty(entry.id,'raster-opacity',clamp(tone.mix/80,0,1));
  map.setPaintProperty('shade','hillshade-exaggeration',clamp(tone.structure/100+(tone.sharpness-toneDefaults.sharpness)*.002,0,1));
}
