import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {destinationAreas, bundleRadiusKm, featuredIds} from './study-map-catalog';
import {haversineMeters} from '@shared/geo';
import type {Entity} from './catalog';

test('each mapped destination appears once, with featured picks standalone and forest bundles within 15 miles',()=>{
  const catalog=JSON.parse(readFileSync('client/public/outzide-map/places.json','utf8'));
  const forests=JSON.parse(readFileSync('client/public/outzide-map/bundle-areas.json','utf8'));
  const places:Entity[]=catalog.places.filter((p:{lat?:number;lng?:number})=>Number.isFinite(p.lat)&&Number.isFinite(p.lng))
    .map((p:{id:string;name:string;kind:string;lat:number;lng:number;state:string})=>({
      id:p.id,name:p.name,state:p.state,category:p.kind,accent:'',coordinates:[p.lng,p.lat],
      details:{special:featuredIds.has(p.id),bundleArea:forests[p.id]},
    }));
  const groups=destinationAreas(places);
  assert.equal(groups.filter(g=>g.anchor.details.special).length,25);
  const seen=new Set<string>();
  for(const {anchor,members} of groups){
    for(const member of members){
      assert.ok(!seen.has(member.id),member.id);
      seen.add(member.id);
      if(member.details.special)assert.deepEqual(members,[member]);
      assert.equal(member.details.bundleArea,anchor.details.bundleArea);
      const [lng,lat]=anchor.coordinates;
      const meters=haversineMeters({lng,lat},{lng:member.coordinates[0],lat:member.coordinates[1]});
      assert.ok(meters<=bundleRadiusKm*1000,member.id);
    }
  }
  assert.equal(seen.size,places.length);
});
