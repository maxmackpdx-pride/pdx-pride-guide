import type {Entity} from './catalog';
import {haversineMeters} from '@shared/geo';

type OutdoorArea={anchor:Entity;members:Entity[]};

/** Overview pins represent nearby places without changing a place's real coordinates. */
export function groupOutdoorAreas(places:Entity[],radiusKm:number):OutdoorArea[]{
 const groups:OutdoorArea[]=[];
 const individual=(p:Entity)=>p.details.special;
 for(const place of [...places].sort((a,b)=>a.id.localeCompare(b.id))){
  let nearest:OutdoorArea|undefined;
  let distance=radiusKm;
  if(!individual(place))for(const group of groups){
   if(individual(group.anchor)||group.anchor.state!==place.state)continue;
   const [lng,lat]=place.coordinates;
   const [anchorLng,anchorLat]=group.anchor.coordinates;
   const candidate=haversineMeters({lng,lat},{lng:anchorLng,lat:anchorLat})/1000;
   if(candidate>distance)continue;
   distance=candidate;
   nearest=group;
  }
  if(nearest)nearest.members.push(place);
  else groups.push({anchor:place,members:[place]});
 }
 return groups;
}
