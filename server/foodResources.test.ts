import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {AddressInfo} from 'node:net';
import express from 'express';
import {NEEDZ_ZIP_ERROR, needzZipArea} from '../shared/foodResources';
import {createFoodFinder,normalizeFoodResource,foodText,registerFoodResources} from './foodResources';
const location=(id='pantry')=>({id,name:'Community Pantry',address:'123 Main St\n Portland OR 97215',location_categories:[{id:4}],grouped_location_hours:[{days:[3],open_time:'2026-11-07T17:00',close_time:'2026-11-07T18:30'}],hours_comment:'<p>1st &amp; 3rd Wednesdays only.</p>',comment:'Call for an appointment.',website:['{}','javascript:alert(1)','https://pantry.example.org'],phone:'503-555-0100',served_areas:['Local households'],location_closures:[]});
const response=(locations:unknown[],meta={page:1,count:25,total_pages:1,total_count:locations.length})=>new Response(JSON.stringify({locations,meta:{pagination:meta}}),{headers:{'Content-Type':'application/json'}});
test('retains service restrictions and recurrence, uses source weekday instead of fabricated date',()=>{
 const result=normalizeFoodResource(location())!;assert.equal(result.website,'https://pantry.example.org/');assert.equal(result.hours[0],'Wed · 5 pm to 6:30 pm');assert.match(result.notes,/1st & 3rd Wednesdays only/);assert.match(result.notes,/appointment/);assert.equal(result.onlineUrl,null);assert.equal(result.serviceArea,'Local households');
});
test('unsafe or absent websites fall back to explicit source link; source HTML stays plain text',()=>{
 const result=normalizeFoodResource({...location(),website:['{}','javascript:alert(1)'],comment:'<a href="javascript:evil()">Visit</a>'})!;assert.equal(result.website,null);assert.equal(result.sourceUrl,'https://foodfinder.oregonfoodbank.org/locations/pantry');assert.equal(result.notes.includes('<a'),false);assert.equal(foodText('&#x110000; &amp; food'),'& food');assert.equal(normalizeFoodResource({name:'Incomplete'}),null);
});
test('online ordering is explicit; appointments are not mislabeled as ordering',()=>{
 assert.equal(normalizeFoodResource({...location(),website:['https://pantry.example.org/order-online']})!.onlineLabel,'Order online');const csc=normalizeFoodResource(location('clackamas-service-center-day-and-night-markets'))!;assert.equal(csc.onlineLabel,'Appointments & delivery');assert.equal(csc.onlineUrl,'https://www.cscoregon.org/order-online');
});
test('maps ZIP and category correctly, caches requests, serves dated stale results on failure',async()=>{
 let calls=0,clock=Date.now(),fail=false;const fake=async(input:RequestInfo|URL)=>{calls++;const u=new URL(String(input));assert.equal(u.origin,'https://foodfinder.oregonfoodbank.org');assert.equal(u.searchParams.get('user_search'),'97215');assert.equal(u.searchParams.get('location_categories[]'),'4');if(fail)throw new Error('offline');return response([location()]);};const lookup=createFoodFinder(fake as typeof fetch,()=>clock);const first=await lookup('97215','groceries');assert.equal(first.resources.length,1);assert.equal(first.stale,false);await lookup('97215','groceries');assert.equal(calls,1);clock+=31*60_000;fail=true;const stale=await lookup('97215','groceries');assert.equal(stale.stale,true);assert.equal(stale.fetchedAt,first.fetchedAt);clock+=25*60*60_000;await assert.rejects(()=>lookup('97215','groceries'));
});
test('SNAP campaign and requested page return detailed rows rather than the other map pins',async()=>{
 const lookup=createFoodFinder((async(input:RequestInfo|URL)=>{const u=new URL(String(input));assert.equal(u.searchParams.get('active_campaign'),'true');assert.equal(u.searchParams.get('page'),'2');assert.equal(u.searchParams.has('location_categories[]'),false);return response([{id:'map-only',name:'Map only',address:'Address'},location('page-two')],{page:2,count:1,total_pages:2,total_count:2});}) as typeof fetch);const data=await lookup('97215','snap',2);assert.equal(data.resources[0].id,'page-two');assert.equal(data.totalPages,2);assert.match(data.sourceUrl,/campaign=1/);
});
test('concurrent lookups share one upstream request',async()=>{
 let calls=0;const lookup=createFoodFinder((async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,5));return response([location()]);}) as typeof fetch);await Promise.all([lookup('97215','meals'),lookup('97215','meals')]);assert.equal(calls,1);
});

test("Pickup detail retains a provider closure and leaves missing hours and contacts unknown",()=>{
 const pantry=normalizeFoodResource({...location(),grouped_location_hours:[],phone:null,
   location_closures:[{start_date:"2026-12-24",reason:"Holiday closure"}]})!;
 assert.deepEqual(pantry.hours,[]);
 assert.equal(pantry.phone,null);
 assert.match(pantry.notes,/2026-12-24/);
 assert.match(pantry.notes,/Holiday closure/);
 assert.doesNotMatch(pantry.notes,/open now|available today/i);
});

test('U115 public search uses the regional ZIP and food filters only, including on retry', async t=>{
  const calls: URL[]=[];
  let offline=false;
  const app=express();
  registerFoodResources(app,createFoodFinder(async input=>{
    calls.push(new URL(String(input)));
    if(offline)throw new Error('No provider response');
    return response([]);
  }));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise<void>((resolve,reject)=>server.once('listening',resolve).once('error',reject));
  const url='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/api/food-resources?';
  const get=async(query:string,status:number)=>{
    const result=await fetch(url+query);
    assert.equal(result.status,status);
    assert.equal(result.headers.get('cache-control'),'no-store');
    assert.equal(result.headers.has('set-cookie'),false);
    return result.json();
  };
  for(const zip of ['98101','10001','9721','97001-4321','9866x','97215&zip=98661','']){
    assert.equal(needzZipArea(zip),null);
    assert.deepEqual(await get('zip='+zip,400),{error:NEEDZ_ZIP_ERROR});
  }
  for(const query of ['type=other','page=101','page=0','page=1.5','type=meals&type=snap']){
    await get('zip=97215&'+query,400);
  }
  assert.equal(calls.length,0);
  for(const zip of ['97215','97401','97914','98660','98684']){
    assert.equal(needzZipArea(zip),zip.startsWith('97')?'OR':'VAN');
    const result=await get('zip='+zip+'&lat=45.51234&lng=-122.63456&member=42',200);
    assert.equal(result.zip,zip);
    assert.equal(result.total,0);
    assert.deepEqual(result.resources,[]);
    assert.doesNotMatch(JSON.stringify(result),/45\.51234|122\.63456|member/);
    assert.deepEqual(Object.fromEntries(calls.at(-1)!.searchParams),{
      user_search:zip,locale:'en',page:'1','location_categories[]':'4',
    });
  }
  offline=true;
  const failure=await get('zip=98661&type=meals',503);
  assert.equal(new URL(failure.sourceUrl).searchParams.get('q'),'98661');
  offline=false;
  const retry=await get('zip=98661&type=meals',200);
  assert.equal(retry.type,'meals');
  assert.equal(calls.at(-1)?.searchParams.get('location_categories[]'),'2');
  assert.equal(calls.length,7);
});

test('U116–117 preserve public entrance notes and listed hours on a detailed later page',async()=>{
  const finder=createFoodFinder(async()=>response([{
    ...location('second'),name:'<b>Community Pantry</b>',comment:'<p>Use the public west entrance.</p>',
    served_areas:['<strong>Local households</strong>'],lat:45.51234,lng:-122.63456,
    grouped_location_hours:[{days:[3],open_time:'2026-11-07T25:61',close_time:null}],
  }],{page:2,count:1,total_pages:2,total_count:2}));
  const result=await finder('97215','groceries',2);
  const [detail]=result.resources;
  assert.equal(detail.id,'second');
  assert.equal(detail.name,'Community Pantry');
  assert.match(detail.notes,/Use the public west entrance/);
  assert.equal(detail.serviceArea,'Local households');
  assert.deepEqual(detail.hours,['Wed']);
  assert.doesNotMatch(JSON.stringify(result),/45\.51234|122\.63456|open now|in stock|available today/i);
});
