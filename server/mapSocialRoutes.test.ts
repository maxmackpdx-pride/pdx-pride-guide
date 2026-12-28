import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createServer,request as httpRequest} from 'node:http';
import express from 'express';
import session from 'express-session';
import {registerMapSocialRoutes} from './mapSocialRoutes';

async function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY)");
 const users=new Map([[7,{id:7,status:'active',displayName:'Test Seven'}],[8,{id:8,status:'active',displayName:'Test Eight'}]]);
 const sessions=new session.MemoryStore();
 const app=express();app.use(express.json());app.use(session({secret:'only-local-test-session-secret',store:sessions,resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax'}}));
 // Local harness only: production sign-in remains the site's existing auth API.
 app.post('/_test/login',(req,res)=>{req.session.userId=req.body.userId;req.session.save(()=>res.json({ok:true}));});
 registerMapSocialRoutes(app,{db:db as any,getUserById:id=>users.get(id)});
 const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${(server.address() as any).port}`;let cookie='';
 const call=async(path:string,options:{method?:string;body?:any;origin?:string;headers?:Record<string,string>}={})=>{
  const res=await fetch(base+path,{method:options.method??'GET',headers:{...(cookie?{Cookie:cookie}:{}),...(options.body===undefined?{}:{'Content-Type':'application/json'}),...(options.origin===undefined?{}:{Origin:options.origin==='self'?base:options.origin}),...options.headers},...(options.body===undefined?{}:{body:JSON.stringify(options.body)})});
  const set=res.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return res;
 };
 // Node's fetch replaces a supplied Host with the URL authority. Use the
 // native HTTP client for proxy tests so the TLS terminator's Host/proto pair
 // genuinely reaches Express. Keep the same cookie session as ordinary calls.
 const proxyCall=async(path:string,options:{method?:string;body?:any;origin?:string;headers?:Record<string,string>}={})=>{
  const payload=options.body===undefined?undefined:JSON.stringify(options.body);
  const headers={
   ...(cookie?{Cookie:cookie}:{}),
   ...(payload===undefined?{}:{'Content-Type':'application/json'}),
   ...(options.origin===undefined?{}:{Origin:options.origin==='self'?base:options.origin}),
   ...options.headers,
  };
  const res=await new Promise<Response>((resolve,reject)=>{
   const request=httpRequest(base+path,{method:options.method??'GET',headers},incoming=>{
    const chunks:Buffer[]=[];
    incoming.on('data',chunk=>chunks.push(Buffer.from(chunk)));
    incoming.on('error',reject);
    incoming.on('end',()=>{
     const responseHeaders=new Headers();
     for(const [name,value] of Object.entries(incoming.headers)){
      if(Array.isArray(value)){for(const item of value)responseHeaders.append(name,item);}
      else if(value!==undefined)responseHeaders.set(name,value);
     }
     resolve(new Response(Buffer.concat(chunks).toString('utf8'),{status:incoming.statusCode??500,headers:responseHeaders}));
    });
   });
   request.on('error',reject);
   if(payload!==undefined)request.write(payload);
   request.end();
  });
  const set=res.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
  return res;
 };
 return {app,db,users,call,proxyCall,base,sessions,close:async()=>{await new Promise<void>(r=>server.close(()=>r()));db.close();}};
}
const consent='/api/maps/v1/zaydark/consent',profiles='/api/maps/v1/social/zaydark';
test('anonymous gate leaks no profiles and every status is no-store; public demo remains labeled',async()=>{
 const h=await setup();try{
  const state=await h.call(consent);assert.deepEqual(await state.json(),{signedIn:false,adultOptIn:false});
  const blocked=await h.call(profiles,{headers:{'x-adult-confirmed':'true'}});assert.equal(blocked.status,403);assert.equal(blocked.headers.get('cache-control'),'private, no-store');assert.doesNotMatch(await blocked.text(),/Alex Demo|profiles|albums/);
  const afterz=await h.call('/api/maps/v1/social/afterz');assert.equal(afterz.status,200);const payload=await afterz.json();assert.match(payload.demoLabel,/FICTIONAL DEMO/);assert.equal(payload.content.gatherings.length,4);assert.ok(payload.content.gatherings.every((g:any)=>g.schedule.kind==='fictional-demo-night'&&!('startAt'in g)&&!('address'in g)));
  const missing=await h.call('/api/maps/v1/social/nope');assert.equal(missing.status,404);assert.equal(missing.headers.get('cache-control'),'private, no-store');
 }finally{await h.close();}
});
test('strict explicit consent requires actual account and exact same origin, then is persisted before response',async()=>{
 const h=await setup();try{
  assert.equal((await h.call(consent,{method:'POST',body:{confirmed18:true},origin:'self'})).status,401);
  await h.call('/_test/login',{method:'POST',body:{userId:7}});
  for(const options of [{origin:'https://other.example',body:{confirmed18:true}},{body:{confirmed18:true}},{origin:'self',body:{confirmed18:'true'}},{origin:'self',body:{confirmed18:false}}]){
   const denied=await h.call(consent,{method:'POST',...options});assert.ok([400,403].includes(denied.status));assert.equal(denied.headers.get('cache-control'),'private, no-store');
  }
  assert.deepEqual(await (await h.call(consent)).json(),{signedIn:true,adultOptIn:false});
  const accepted=await h.call(consent,{method:'POST',body:{confirmed18:true},origin:'self'});assert.equal(accepted.status,200);assert.deepEqual(await accepted.json(),{signedIn:true,adultOptIn:true});
  // New HTTP request reads the saved server session, not a local request flag.
  assert.deepEqual(await (await h.call(consent)).json(),{signedIn:true,adultOptIn:true});
  const content=await (await h.call(profiles)).json();assert.equal(content.content.profiles.length,16);assert.equal(content.content.mapDemos.length,4);assert.equal(content.adultGateRequired,true);
 }finally{await h.close();}
});
test('changing account, suspension and deletion revoke stale user-bound consent',async()=>{
 const h=await setup();try{
  const accept=async(id:number)=>{await h.call('/_test/login',{method:'POST',body:{userId:id}});return h.call(consent,{method:'POST',body:{confirmed18:true},origin:'self'});};
  await accept(7);await h.call('/_test/login',{method:'POST',body:{userId:8}});
  assert.deepEqual(await (await h.call(consent)).json(),{signedIn:true,adultOptIn:false});assert.equal((await h.call(profiles)).status,403);
  await accept(8);h.users.get(8)!.status='suspended';assert.deepEqual(await (await h.call(consent)).json(),{signedIn:false,adultOptIn:false});assert.equal((await h.call(profiles)).status,403);
  h.users.get(8)!.status='active';await accept(8);h.users.delete(8);assert.equal((await h.call(profiles)).status,403);assert.deepEqual(await (await h.call(consent)).json(),{signedIn:false,adultOptIn:false});
 }finally{await h.close();}
});
test('consent is bound to the server session, never query parameters or impersonation headers',async()=>{
 const h=await setup();try{
  await h.call('/_test/login',{method:'POST',body:{userId:7}});
  const accepted=await h.call(consent,{method:'POST',body:{confirmed18:true},origin:'self'});
  assert.equal(accepted.status,200);
  assert.equal((await h.call(profiles)).status,200,'authorizing session retains access');
  for(const path of [profiles,profiles+'?adultOptIn=true&signedIn=true',profiles+'?confirmed18=true']){
   // A separate cookie-free client cannot borrow another user's consent, even
   // when it supplies user/age headers and the same query flags as a UI might.
   const response=await fetch(h.base+path,{headers:{'x-user-id':'7','x-adult-confirmed':'true','x-adult-opt-in':'true'}});
   assert.equal(response.status,403,path+': independent session must be denied');
   assert.equal(response.headers.get('cache-control'),'private, no-store');
   assert.equal(response.headers.get('vary'),'Cookie');
   assert.doesNotMatch(await response.text(),/profiles|mapDemos|albums|Alex Demo/);
  }
  const anonymousState=await fetch(h.base+consent);
  assert.deepEqual(await anonymousState.json(),{signedIn:false,adultOptIn:false});
  const crossSite=await h.call(consent,{method:'POST',body:{confirmed18:true},origin:'self',headers:{'Sec-Fetch-Site':'cross-site'}});
  assert.equal(crossSite.status,403,'browser cross-site signals cannot approve consent');
  assert.equal((await h.call(profiles)).status,200,'denied impersonation cannot revoke valid first-party consent');
 }finally{await h.close();}
});
test('post-seed malformed/private content fails closed without exposing its payload',async()=>{
 const h=await setup();try{
  const row=h.db.prepare("SELECT payload FROM map_social_content WHERE mode='afterz'").get() as {payload:string};const value=JSON.parse(row.payload);value.content.gatherings[0].address='not allowed';h.db.prepare("UPDATE map_social_content SET payload=? WHERE mode='afterz'").run(JSON.stringify(value));
  const res=await h.call('/api/maps/v1/social/afterz');assert.equal(res.status,503);assert.doesNotMatch(await res.text(),/not allowed|address|Snacks/);
 }finally{await h.close();}
});
test('a mis-keyed ZayDark data row can never leak through the public Afterz endpoint',async()=>{
 const h=await setup();try{
  const row=h.db.prepare("SELECT payload FROM map_social_content WHERE mode='zaydark'").get() as {payload:string};
  h.db.prepare("UPDATE map_social_content SET payload=? WHERE mode='afterz'").run(row.payload);
  const res=await h.call('/api/maps/v1/social/afterz');assert.equal(res.status,503);assert.doesNotMatch(await res.text(),/profiles|Alex Demo|albums/);
 }finally{await h.close();}
});


test('Railway-style trusted TLS proxy preserves same-origin adult consent checks',async()=>{
 const h=await setup();try{
  h.app.set('trust proxy',1);
  await h.call('/_test/login',{method:'POST',body:{userId:7}});
  const proxied={Host:'www.zaylist.com','X-Forwarded-Proto':'https'};
  const foreign=await h.proxyCall(consent,{method:'POST',body:{confirmed18:true},origin:'https://other.example',headers:proxied});
  assert.equal(foreign.status,403,'foreign origin must not grant consent behind TLS proxy');
  const wrongScheme=await h.proxyCall(consent,{method:'POST',body:{confirmed18:true},origin:'https://www.zaylist.com',headers:{...proxied,'X-Forwarded-Proto':'http'}});
  assert.equal(wrongScheme.status,403,'scheme mismatch must not grant consent');
  assert.deepEqual(await (await h.call(consent)).json(),{signedIn:true,adultOptIn:false});
  const accepted=await h.proxyCall(consent,{method:'POST',body:{confirmed18:true},origin:'https://www.zaylist.com',headers:proxied});
  assert.equal(accepted.status,200,'trusted forwarded HTTPS and canonical host should match');
  assert.deepEqual(await accepted.json(),{signedIn:true,adultOptIn:true});
  assert.equal((await h.call(profiles)).status,200,'grant must persist in the signed-in server session');
 }finally{await h.close();}
});


test('ZayDark separate avatar preferences are account-bound, consent-gated, and never publish presence',async()=>{
  const h=await setup(); try {
    const path='/api/maps/v1/zaydark/avatar';
    const input=(account:number,settings:any)=>({method:'PUT',origin:'self',body:{account,settings}});
    const travel={mode:'anonymous',glyph:4,intent:'travel'};
    const host={mode:'profile',glyph:6,intent:'host'};
    assert.equal((await h.call(path)).status,403);
    await h.call('/_test/login',{method:'POST',body:{userId:7}});
    assert.equal((await h.call(path)).status,403);
    await h.call(consent,{method:'POST',origin:'self',body:{confirmed18:true}});
    assert.equal((await h.call(path)).status,403,'alias required');
    h.db.exec("INSERT INTO users(id) VALUES(7),(8); INSERT INTO zaydark_aliases(user_id,alias,bio) VALUES(7,'@TEST7',''),(8,'@TEST8','')");
    const empty=await h.call(path);assert.equal(empty.status,200);
    assert.equal(empty.headers.get('cache-control'),'private, no-store');
    const defaults=await empty.json();assert.equal(defaults.configured,false);assert.equal(defaults.appearance.mode,'anonymous');
    assert.equal(defaults.appearance.ring,'cyan');
    assert.equal((await h.call(path,input(8,travel))).status,403,'account mismatch');
    assert.equal((await h.call(path,{...input(7,travel),origin:'https://other.example'})).status,403);
    for(const malformed of [{...travel,ring:'red'},{...travel,glyph:9},{...travel,glyph:'4'},{...travel,mode:'ghost'},{...travel,coordinates:[-122,45]},{...travel,photoUrl:'https://untrusted.example/id'},{...travel,intent:'cyan'}]) assert.equal((await h.call(path,input(7,malformed))).status,400);
    for(const [settings,ring] of [[travel,'cyan'],[host,'red']] as const){
      const accepted=await h.call(path,input(7,settings));assert.equal(accepted.status,200);
      const saved=await accepted.json();assert.deepEqual(saved.settings,settings);
      assert.equal(saved.appearance.ring,ring);assert.equal(saved.appearance.photoTreatment,'grayscale');
      assert.equal(saved.appearance.anonymousTreatment,'white-glyph-on-black');
      assert.doesNotMatch(JSON.stringify(saved),/latitude|longitude|photoUrl|address|coordinates|user_id/);
      assert.equal((await (await h.call(path)).json()).appearance.ring,ring);
    }
    const social=await (await h.call(profiles)).json();
    assert.equal(social.content.avatarContract.rings.host,'red');
    assert.equal(social.content.avatarContract.rings.travel,'cyan');
    assert.equal(social.content.profiles.length,16,'saving appearance does not create public map presence');
    assert.doesNotMatch(JSON.stringify(social),/@TEST7|@TEST8/);
    // An active, privately hosted synthetic test party overrides travel
    // only in its owner's appearance, with no private party details.
    const now=Date.now();
    h.db.prepare("INSERT INTO zd_parties(id,host_id,host_name,title,starts_at,closes_at,address,request_key,ends_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .run('qa-party',7,'test','TEST PRIVATE PARTY',now-1000,now+60000,'TEST PRIVATE ADDRESS','qa-request',now+60000);
    const party=await (await h.call(path,input(7,travel))).json();
    assert.equal(party.settings.intent,'travel');assert.equal(party.appearance.ring,'red');assert.equal(party.hostingParty,true);
    assert.doesNotMatch(JSON.stringify(party),/TEST PRIVATE|qa-party|qa-request/);
    h.db.prepare("UPDATE zd_parties SET ends_at=? WHERE id=?").run(now-1,'qa-party');
    assert.equal((await (await h.call(path)).json()).appearance.ring,'cyan');
    await h.call('/_test/login',{method:'POST',body:{userId:8}});
    assert.equal((await h.call(path)).status,403);
    await h.call(consent,{method:'POST',origin:'self',body:{confirmed18:true}});
    const other=await (await h.call(path)).json();assert.equal(other.configured,false);
    assert.equal(other.appearance.mode,'anonymous');assert.equal(other.appearance.ring,'cyan');
    h.users.get(8)!.status='suspended'; assert.equal((await h.call(path)).status,403);
  } finally {await h.close();}
});
