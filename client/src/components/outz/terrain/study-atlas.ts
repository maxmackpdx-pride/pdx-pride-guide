import type {Map as LibreMap} from 'maplibre-gl';

const root='/outzide-map/terrain/oregon-atlas/';
type Atlas={tileSize:number;minzoom:number;maxzoom:number;tiles:string[];attribution?:string[]};
export async function readOregonAtlas():Promise<Atlas|null> {
  try{
    const response=await fetch(root+'manifest.json');
    if(!response.ok)return null;
    return await response.json();
  }catch{return null;}
}
export function oregonTileRequest(atlas:Atlas|null) {
  const tiles=new Set(atlas?.tiles);
  return (url:string)=>{
    const path=new URL(url,location.href).pathname;
    if(!path.startsWith(root+'tiles/'))return {url};
    const tile=path.slice((root+'tiles/').length).replace(/\.webp$/,'');
    return {url:tiles.has(tile)?url:root+'empty.webp'};
  };
}
export function addOregonAtlas(map:LibreMap, atlas:Atlas|null) {
  if(!atlas?.tiles.length)return false;
  map.addSource('oregon-atlas',{
    type:'raster',tiles:[location.origin+root+'tiles/{z}/{x}/{y}.webp'],tileSize:atlas.tileSize,
    minzoom:atlas.minzoom,maxzoom:atlas.maxzoom,bounds:[-124.8,41.97,-116.44,46.35],
    attribution:atlas.attribution?.join(' · ')??'USGS The National Map · Mapterhorn terrain',
  });
  map.addLayer({id:'oregon-atlas',type:'raster',source:'oregon-atlas',minzoom:7,maxzoom:12,paint:{
    'raster-opacity':['interpolate',['linear'],['zoom'],7,0,8,.12,9,.35,10,.65,10.8,.65,12,0],
    'raster-fade-duration':180,
  }},'usgs-imagery');
  return true;
}
