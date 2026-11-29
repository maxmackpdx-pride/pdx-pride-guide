import {haversineMeters} from '@shared/geo';
import type {Entity} from './catalog';
import {groupOutdoorAreas} from './areas';

// Editorial picks from the eligible Outzide catalog. Membership is independent
// of the viewport, activity filters, photo rank and availability of ratings.
export const featuredIds = new Set([
  'rooster-rock','sauvie-island','silver-falls','winter-timberline','usfs-5480010324',
  'dayuse-or-ecola-state-park','dayuse-or-smith-rock-state-park','dayuse-or-oswald-west-state-park',
  'fort-stevens','cape-lookout','dayuse-or-shore-acres-state-park','atv-or-oregon-dunes-national-recreation-area',
  'fishing-or-wallowa-lake','winter-bachelor','bagby-hot-springs','umpqua-hot-springs','terwilliger-hot-springs',
  'forest-park','hoyt-arboretum','usfs-5441010324','usfs-5435010324',
  'dayuse-or-latourell-falls-trailhead-guy-w-talbot','beacon-rock','cape-disappointment','usfs-5007010324',
]);
export const bundleRadiusKm = 15 * 1.609344;
// Fixed assignments keep a forest recognizable across catalog and zoom changes.
export const forestShapes:Readonly<Record<string,'ridgeline'|'compass'|'horizon'>> = {
  "Columbia River Gorge National Scenic Area": "horizon",
  "Colville National Forest": "compass",
  "Deschutes National Forest": "compass",
  "Fremont-Winema National Forest": "horizon",
  "Gifford Pinchot National Forest": "compass",
  "Klamath National Forest": "ridgeline",
  "Mount Hood National Forest": "ridgeline",
  "Mt. Baker-Snoqualmie National Forest": "horizon",
  "Ochoco National Forest": "ridgeline",
  "Okanogan-Wenatchee National Forest": "ridgeline",
  "Olympic National Forest": "compass",
  "Rogue River-Siskiyou National Forests": "compass",
  "Siuslaw National Forest": "compass",
  "Umatilla National Forest": "horizon",
  "Umpqua National Forest": "ridgeline",
  "Wallowa-Whitman National Forest": "ridgeline",
  "Willamette National Forest": "horizon"
};

type Area = ReturnType<typeof groupOutdoorAreas>[number];
function consolidateForest(original:Area[]):Area[]{
  const featured=original.filter(area=>featuredIds.has(area.anchor.id));
  const local=original.filter(area=>!featuredIds.has(area.anchor.id));
  if(local.length<2)return original;

  const remaining=new Set(local.flatMap(area=>area.members));
  const reach=new Map([...remaining].map(anchor=>{
    const [lng,lat]=anchor.coordinates;
    const neighbors=[...remaining].filter(place=>place.state===anchor.state &&
      haversineMeters({lng,lat},{lng:place.coordinates[0],lat:place.coordinates[1]})<=bundleRadiusKm*1000);
    return [anchor,neighbors] as const;
  }));
  const merged:Area[]=[];
  while(remaining.size){
    let best:Area|undefined;
    for(const anchor of remaining){
      const members=reach.get(anchor)!.filter(place=>remaining.has(place));
      if(!best||members.length>best.members.length)best={anchor,members};
    }
    merged.push(best!);
    for(const place of best!.members)remaining.delete(place);
  }
  return merged.length<local.length?[...featured,...merged]:original;
}

export function destinationAreas(places:Entity[]){
  const byForest=new Map<string, Entity[]>();
  for(const place of places){
    const unit=String(place.details?.bundleArea??'');
    const local=byForest.get(unit)??[];
    local.push(place);
    byForest.set(unit,local);
  }
  return [...byForest].flatMap(([unit,places])=>{
    const areas=groupOutdoorAreas(places,bundleRadiusKm);
    return unit?consolidateForest(areas):areas;
  });
}
