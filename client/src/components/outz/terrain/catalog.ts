import {useMemo} from 'react';
import {useQuery} from '@tanstack/react-query';
import type {OutzBrowseCatalogRow} from '@shared/outz';
import {apiRequest} from '@/lib/queryClient';
import {destinationIdentity} from '@/lib/outzDestinationBrowse';
import {featuredIds} from './study-map-catalog';

export type Entity = {
  id:string; name:string; category:string; accent:string; coordinates:[number,number];
  state?:string; region?:string; activities?:string[];
  details:{bundleArea?:string;special:boolean};
};
type Row = OutzBrowseCatalogRow & Pick<Entity,'state'|'region'|'activities'>;

export function useTerrainDestinations(){
  const catalog = useQuery<{places:Row[]}>({
    queryKey:['/outzide-map/places.json'],
    queryFn:()=>apiRequest('GET','/outzide-map/places.json').then(r=>r.json()),
    staleTime:300000,
  });
  const forests = useQuery<Record<string,string>>({
    queryKey:['/outzide-map/bundle-areas.json'],
    queryFn:()=>apiRequest('GET','/outzide-map/bundle-areas.json').then(r=>r.json()),
    staleTime:Infinity,
  });
  const places=useMemo(()=> (catalog.data?.places??[]).flatMap((row):Entity[]=>{
    if(row.lat==null || row.lng==null || !Number.isFinite(row.lat) || !Number.isFinite(row.lng))return [];
    const identity=destinationIdentity(row.name,row.kind,row.kind);
    return [{id:row.id,name:row.name,category:row.kind,accent:identity.categoryAccent,
      coordinates:[row.lng,row.lat],state:row.state,region:row.region,activities:row.activities,
      details:{bundleArea:forests.data?.[row.id],special:featuredIds.has(row.id)}}];
  }),[catalog.data,forests.data]);
  return {places,error:catalog.isError||forests.isError,retry:()=>{void catalog.refetch();void forests.refetch();}};
}
