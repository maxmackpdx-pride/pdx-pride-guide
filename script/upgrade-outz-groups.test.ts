import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import {createHash} from 'node:crypto'
import {migrateTripWorld} from './upgrade-outz-groups'
import {registerMemberGroups,memberGroupInbox} from '../server/memberGroups'
import {registerOutzTrips} from '../server/outzTrips'
import express from 'express'
import {ensureChatModeration} from '../server/chatModeration'
function legacy(){
 const db=new Database(':memory:')
 // Taken from master 4dbdd73e, server/memberGroups.ts ensureMemberGroups
 const ddl=`
    CREATE TABLE IF NOT EXISTS member_chat_groups (
      id TEXT PRIMARY KEY, world TEXT NOT NULL CHECK(world IN ('scenez','zaydark')),
      title TEXT NOT NULL COLLATE NOCASE, founder INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(world,title)
    );
    CREATE TABLE IF NOT EXISTS member_group_credits (
      id TEXT PRIMARY KEY, creator INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_day TEXT NOT NULL, refunded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS group_credits_account ON member_group_credits(creator,created_day);
    CREATE TABLE IF NOT EXISTS member_group_people (
      group_id TEXT NOT NULL REFERENCES member_chat_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_read_id INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(group_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS group_people_account ON member_group_people(user_id,group_id);
    CREATE TABLE IF NOT EXISTS member_group_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, group_id TEXT NOT NULL REFERENCES member_chat_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL,
      created_at INTEGER NOT NULL, request_id TEXT NOT NULL, UNIQUE(user_id,request_id)
    );
    CREATE INDEX IF NOT EXISTS group_message_feed ON member_group_messages(group_id,id);
    CREATE INDEX IF NOT EXISTS group_message_rate ON member_group_messages(user_id,created_at);
    CREATE TABLE IF NOT EXISTS member_group_reports (
      message_id INTEGER NOT NULL REFERENCES member_group_messages(id) ON DELETE CASCADE,
      reporter INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(message_id,reporter)
    );
  ALTER TABLE member_chat_groups ADD COLUMN history TEXT NOT NULL DEFAULT 'all' CHECK(history IN ('all','from_join'));
ALTER TABLE member_group_people ADD COLUMN joined_after_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE member_group_messages ADD COLUMN alias TEXT;
`
 db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,status TEXT DEFAULT 'active',shadow_banned INTEGER DEFAULT 0,username TEXT,display_name TEXT DEFAULT 'Test'); INSERT INTO users(id) VALUES(1),(2),(3);CREATE TABLE member_blocks(blocker_user_id,blocked_user_id);CREATE TABLE outz_destination_follows(user_id,place_id,place_name,PRIMARY KEY(user_id,place_id))")
 db.exec(ddl)
 ensureChatModeration(db)
 db.exec(`INSERT INTO member_chat_groups VALUES('x','scenez','Friends',1,'from_join'),('y','zaydark','Friends',NULL,'all');
 INSERT INTO member_group_people VALUES('x',1,4,1,3),('x',2,2,0,1),('y',3,0,0,0);
 INSERT INTO member_group_messages VALUES(4,'x',1,'synthetic',12,'a',NULL),(6,'y',3,'legacy',17,'b','alias'),(99,'x',1,'gone',19,'c',NULL);
 DELETE FROM member_group_messages WHERE id=99;
 INSERT INTO member_group_reports VALUES(4,2);
 INSERT INTO member_group_credits VALUES('x',1,'2027-03-13',0);
 INSERT INTO chat_mod_restrictions(room,member,action) VALUES('group:x',2,'mute');`)
 return db
}
const dump=(db:Database.Database)=>['member_chat_groups','member_group_people','member_group_messages','member_group_reports','member_group_credits','chat_mod_restrictions','sqlite_sequence'].map(t=>db.prepare('SELECT rowid,* FROM '+t+' ORDER BY rowid').all())
test('original DDL, both worlds, IDs, permissions, aliases, FKs, history, sequence, rerun',()=>{
 const db=legacy(),before=dump(db)
 assert.equal(migrateTripWorld(db),'migrated')
 assert.deepEqual(dump(db),before)
 assert.equal(migrateTripWorld(db),'unchanged')
 assert.throws(()=>db.exec("INSERT INTO member_chat_groups VALUES('a','scenez','friends',NULL,'all')"))
 assert.throws(()=>db.exec("INSERT INTO member_chat_groups VALUES('a','unknown','x',NULL,'all')"))
 assert.throws(()=>db.exec("INSERT INTO member_group_people VALUES('no',1,0,0,0)"))
 db.exec("INSERT INTO member_chat_groups VALUES('t','outz-trip','same',NULL,'from_join'),('u','outz-trip','same',NULL,'from_join')")
 assert.deepEqual(db.pragma('foreign_key_check'),[])
 assert.equal(db.pragma('foreign_keys',{simple:true}),1)
 db.close()
})
for(const stage of ['snapshot','dropped','restored'])test('rollback at '+stage,()=>{
 const db=legacy(),before=dump(db),schema=db.prepare('SELECT * FROM sqlite_master').all()
 assert.throws(()=>migrateTripWorld(db,at=>{if(at===stage)throw Error('fault')}),/fault/)
 assert.deepEqual(db.prepare('SELECT * FROM sqlite_master').all(),schema)
 assert.deepEqual(dump(db),before);assert.deepEqual(db.pragma('foreign_key_check'),[])
 assert.equal(migrateTripWorld(db),'migrated');db.close()
})
test('unknown relationship fails closed',()=>{
 const db=legacy();db.exec('CREATE TABLE unknown(g REFERENCES member_chat_groups(id))')
 const before=dump(db);assert.throws(()=>migrateTripWorld(db),/dependency/);assert.deepEqual(dump(db),before);db.close()
})
test('empty transcript retains previous sequence, existing indexes survive',()=>{
 const db=legacy()
 db.exec("DELETE FROM member_group_messages; CREATE INDEX custom_lookup ON member_group_people(muted,user_id)")
 assert.equal(migrateTripWorld(db),'migrated')
 assert.equal(db.prepare("INSERT INTO member_group_messages(group_id,user_id,body,created_at,request_id) VALUES('x',2,'after',30,'new')").run().lastInsertRowid,100)
 assert(db.prepare("SELECT 1 FROM sqlite_master WHERE name='custom_lookup'").get());db.close()
})
test('empty database preserves absence of sequence and reenabling is a no-op',()=>{
 const db=legacy()
 db.exec('DELETE FROM member_group_messages;DELETE FROM sqlite_sequence;DELETE FROM member_group_people;DELETE FROM member_chat_groups')
 const before=dump(db);assert.equal(migrateTripWorld(db),'migrated')
 assert.deepEqual(dump(db),before);assert.equal(migrateTripWorld(db),'unchanged');db.close()
})

const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
test('backup fingerprint, restored copy, changed snapshot, constraints and child schema drift',()=>{
 const db=legacy(),image=db.serialize(),copy=new Database(image)
 const before=dump(db)
 assert.throws(()=>migrateTripWorld(db,undefined,'stale'),/Snapshot mismatch/)
 assert.deepEqual(dump(db),before)
 assert.equal(migrateTripWorld(db,undefined,hash(image)),'migrated')
 assert.deepEqual(dump(db),before)
 assert.deepEqual(dump(copy),before)
 assert.throws(()=>copy.exec("INSERT INTO member_chat_groups VALUES('t','outz-trip','same',NULL,'from_join')"))
 copy.exec("ALTER TABLE member_group_people ADD COLUMN unreviewed TEXT")
 assert.throws(()=>migrateTripWorld(copy),/Unexpected member schema/)
 db.pragma('foreign_keys=OFF')
 assert.throws(()=>migrateTripWorld(db),/foreign keys/)
 copy.close();db.close()
})
test('upgraded host matches privately, keeps old access and history, survives real registration twice',async t=>{
 let db=legacy();const now=Date.parse('2027-03-13T14:00:00Z')
 t.after(()=>db.close())
 db.exec("INSERT INTO outz_destination_follows VALUES(1,'trail','Synthetic Trail'),(2,'trail','Synthetic Trail'),(3,'trail','Synthetic Trail')")
 const before=dump(db)
 assert.equal(migrateTripWorld(db,undefined,hash(db.serialize())),'migrated')
 assert.deepEqual(dump(db),before)
 const auth:express.RequestHandler=(req,res,next)=>{
   const id=Number(req.get('x-fixture'))
   if(!id){res.sendStatus(401);return}
   req.session={userId:id} as unknown as typeof req.session;next()
 }
 async function start(){
  const app=express()
  app.use(express.json())
  registerMemberGroups(app,db,auth,()=>{},()=>now)
  registerOutzTrips(app,db,auth,()=>now)
  app.get('/api/chats/mine',auth,(req,res)=>{res.json(memberGroupInbox(db,req,now))})
  const s=app.listen(0,'127.0.0.1')
  await new Promise<void>(r=>s.once('listening',r))
  t.after(()=>{s.close()})
  const origin='http://127.0.0.1:'+(s.address() as {port:number}).port
  return async (id:number,url:string,status=200,body?:object)=>{
   const r=await fetch(origin+url,{method:body?'POST':'GET',headers:{origin,'x-fixture':String(id),'content-type':'application/json'},body:JSON.stringify(body)})
   const text=await r.text()
   assert.equal(r.status,status,url+' '+text.slice(0,100))
   return status===200?JSON.parse(text):null
  }
 }
 db.exec(`CREATE TABLE outz_auto_windows(member,place,day,slot,PRIMARY KEY(member,place,day,slot));
 INSERT INTO outz_auto_windows VALUES(2,'trail','2027-03-15','Morning')`)
 let call=await start()
 db.exec(`INSERT INTO outz_availability VALUES(2,'trail','["2027-03-15"]','[]','',1)`)
 // Two independent SQLite reopens, fresh Express registration each time.
 for(let i=0;i<2;i++){
   const snapshot=db.serialize()
   db.close()
   db=new Database(snapshot)
   assert.equal(migrateTripWorld(db),'unchanged')
   call=await start()
   assert.deepEqual(dump(db),before)
   assert.deepEqual(db.pragma('foreign_key_check'),[])
 }
 const inbox='/api/chats/mine',trips='/api/outz/trip-days',groups='/api/member-groups/',day='Monday'
 const submit=(id:number)=>call(id,trips,204,{place:'trail',action:'submit-weekly',windows:[{day,slot:'Morning'}]})
 const rooms=async(id:number)=>(await call(id,inbox)).filter((r:{kind:string})=>r.kind==='OUTZ_TRIP')
 assert.equal((await call(1,groups+'scenez/x')).messages[0].body,'synthetic')
 await call(3,groups+'scenez/x',403)
 await call(1,groups+'zaydark/y',403)
 await call(0,trips,401)
 await submit(1);assert.equal((await rooms(1)).length,0)
 await Promise.all([submit(1),submit(2),submit(2),submit(1)])
 assert.equal((await rooms(1)).length,1);assert.equal((await rooms(2)).length,1)
 assert.deepEqual(await rooms(3),[])
 assert.equal(db.prepare("SELECT count(*) FROM member_chat_groups WHERE world='outz-trip'").pluck().get(),1)
 assert.equal(db.prepare("SELECT founder FROM member_chat_groups WHERE world='outz-trip'").pluck().get(),null)
 assert.deepEqual(dump(db)[4],before[4])
 const room=(await rooms(1))[0].id,url=groups+'outz-trip/'+room
 assert.equal((await rooms(2))[0].id,room)
 await call(1,url+'/exit',403,{action:'delete'})
 await call(2,url+'/exit',403,{action:'step-down'})
 assert.equal((await call(1,url)).founder,false)
 await call(3,url,404);await call(3,url+'/join',404,{})
 await call(3,groups+'outz-trip',404)
 assert(!(JSON.stringify(await call(3,groups+'scenez'))).includes(room))
 db.prepare("INSERT INTO member_group_messages(group_id,user_id,body,created_at,request_id) VALUES(?,1,'private',?,'early')").run(room,now)
 assert.equal(migrateTripWorld(db),'unchanged')
 call=await start()
 await submit(3)
 assert.equal((await rooms(3))[0].id,room)
 assert.equal((await call(3,url)).messages.length,0)
 assert.equal((await call(2,url)).messages.length,1)
 assert.equal((await call(1,url)).members,3)
 db.exec("INSERT INTO member_blocks VALUES(1,3)")
 await call(3,url,404)
 assert.equal((await rooms(2)).length,0)
 assert.equal((await call(1,groups+'scenez/x')).messages[0].body,'synthetic')
 assert.deepEqual(db.pragma('foreign_key_check'),[])
})

test('failed upgrade leaves public titles and legacy data intact, no scheduling or trip join',async t=>{
 const db=legacy(),app=express(),before=dump(db)
 t.after(()=>db.close())
 assert.throws(()=>migrateTripWorld(db,stage=>{if(stage==='restored')throw Error('abort')}),/abort/)
 const auth:express.RequestHandler=(req,res,next)=>{req.session={userId:1} as unknown as typeof req.session;next()}
 app.use(express.json())
 registerMemberGroups(app,db,auth,()=>{})
 registerOutzTrips(app,db,auth,Date.now)
 assert.deepEqual(dump(db),before)
 assert(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='outz_trips'").get())
 const server=app.listen(0,'127.0.0.1')
 await new Promise<void>(r=>server.once('listening',r))
 t.after(()=>{server.close()})
 const origin='http://127.0.0.1:'+(server.address() as {port:number}).port
 const post={method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({place:'trail',action:'submit-weekly',windows:[{day:'Monday',slot:'Morning'}]})}
 assert.equal((await fetch(origin+'/api/outz/trip-days',post)).status,404)
 assert.equal((await fetch(origin+'/api/member-groups/outz-trip/x/join',post)).status,404)
 assert.deepEqual(dump(db),before)
})

test('fresh host on UTC Sunday, Pacific Saturday to Sunday, distinct destinations and retries',async t=>{
 const db=new Database(':memory:'),app=express()
 t.after(()=>db.close())
 db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,status TEXT DEFAULT 'active',shadow_banned INTEGER DEFAULT 0,username TEXT,display_name TEXT DEFAULT 'Test'); INSERT INTO users(id) VALUES(1),(2),(3),(4),(5);CREATE TABLE member_blocks(blocker_user_id,blocked_user_id);CREATE TABLE outz_destination_follows(user_id,place_id,place_name,PRIMARY KEY(user_id,place_id)); INSERT INTO outz_destination_follows VALUES(1,'a','Trail A'),(2,'a','Trail A'),(3,'b','Trail B'),(4,'a','Trail A'),(5,'a','Trail A')")
 let now=Date.parse('2027-01-03T07:59:59Z')
 const auth:express.RequestHandler=(req,res,next)=>{req.session={userId:Number(req.get('x-fixture'))} as unknown as typeof req.session;next()}
 app.use(express.json())
 registerMemberGroups(app,db,auth,()=>{},()=>now)
 registerOutzTrips(app,db,auth,()=>now)
 app.get('/api/chats/mine',auth,(req,res)=>{res.json(memberGroupInbox(db,req,now))})
 const server=app.listen(0,'127.0.0.1')
 await new Promise<void>(r=>server.once('listening',r))
 t.after(()=>{server.close()})
 const origin='http://127.0.0.1:'+(server.address() as {port:number}).port
 const headers=(id:number)=>({origin,'content-type':'application/json','x-fixture':String(id)})
 const submit=async(id:number,date:string,place='a',status=204)=>{
  const r=await fetch(origin+'/api/outz/trip-days',{method:'POST',headers:headers(id),body:JSON.stringify({action:'submit-weekly',windows:[{day:date,slot:'Morning'}],place})})
  assert.equal(r.status,status);await r.text()
 }
 const inbox=async(id:number)=>await (await fetch(origin+'/api/chats/mine',{headers:headers(id)})).json() as {id:string;title:string}[]
 const sunday='Sunday',monday='Monday'
 await submit(1,sunday);await submit(3,sunday,'b');await submit(2,'2027-01-10','a',400)
 assert.deepEqual(await inbox(1),[]);assert.deepEqual(await inbox(3),[])
 now=Date.parse('2027-01-03T08:00:00Z')
 await submit(2,monday);await submit(1,sunday);now=Date.parse('2029-02-01T00:01:00Z')
 assert.deepEqual(await inbox(1),[]);assert.deepEqual(await inbox(2),[])
 await Promise.all([submit(4,monday),submit(2,monday),submit(4,monday),submit(2,monday)])
 const a=await inbox(2),b=await inbox(4)
 assert.equal(a.length,1);assert.equal(b.length,1);assert.equal(a[0].id,b[0].id)
 assert.match(a[0].title,/Monday/)
 for(const n of [1,3,5])assert.deepEqual(await inbox(n),[])
 assert.equal(db.prepare("SELECT count(*) FROM member_chat_groups").pluck().get(),1)
 assert.equal(db.prepare("SELECT count(*) FROM member_group_credits").pluck().get(),0)
 assert.equal(db.prepare("SELECT count(*) FROM member_group_people").pluck().get(),2)
 assert.deepEqual(db.pragma('foreign_key_check'),[])
})

async function windowHost(t:import('node:test').TestContext){
 const db=legacy(),app=express(),now=Date.parse('2027-01-02T20:00:00Z')
 t.after(()=>db.close())
 db.exec("INSERT INTO users(id) VALUES(4),(5);INSERT INTO outz_destination_follows SELECT id,'a','Trail A' FROM users")
 migrateTripWorld(db)
 const auth:express.RequestHandler=(req,res,next)=>{req.session={userId:Number(req.get('x-fixture'))} as unknown as typeof req.session;next()}
 app.use(express.json())
 registerMemberGroups(app,db,auth,()=>{},()=>now)
 registerOutzTrips(app,db,auth,()=>now)
 app.get('/api/chats/mine',auth,(req,res)=>{res.json(memberGroupInbox(db,req,now))})
 const server=app.listen(0,'127.0.0.1')
 await new Promise<void>(r=>server.once('listening',r))
 t.after(()=>{server.close()})
 const origin='http://127.0.0.1:'+(server.address() as {port:number}).port
 const url='/api/outz/trip-days',day='Monday'
 const call=async(id:number,path:string,body?:object,status=body?204:200)=>{
   const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json','x-fixture':String(id)},body:JSON.stringify(body)})
   const text=await r.text();assert.equal(r.status,status,path+' '+text.slice(0,140))
   return status===200?JSON.parse(text):null
 }
 const choose=(id:number,...slots:string[])=>call(id,url,{action:'submit-weekly',place:'a',windows:slots.map(slot=>({day,slot}))})
 const rooms=async(id:number)=>(await call(id,'/api/chats/mine')).filter((x:{kind:string})=>x.kind==='OUTZ_TRIP') as {title:string;id:string}[]
 return {db,call,url,choose,rooms,day}
}
test('mixed windows stay separate, shared weekday and window only, retries and withdrawal',async t=>{
 const {db,call,url,choose,rooms,day}=await windowHost(t)
 await choose(1,'Morning');await choose(2,'Afternoon')
 assert.deepEqual(await rooms(1),[]);assert.deepEqual(await rooms(2),[])
 const data={action:'submit-weekly',place:'a',windows:[{day,slot:'Afternoon'},{day,slot:'Morning'},{day:'Tuesday',slot:'Morning'}]}
 await Promise.all([call(3,url,data),call(3,url,data)])
 const a=await rooms(1),b=await rooms(2)
 assert.equal(a.length,1);assert.equal(b.length,1);assert.notEqual(a[0].id,b[0].id)
 assert.equal((await rooms(3)).length,2)
 for(const [id,group,other,slot,hidden] of [[1,a[0],b[0],'Morning','Afternoon'],[2,b[0],a[0],'Afternoon','Morning']] as const){
   const path='/api/member-groups/outz-trip/'
   const projection=JSON.stringify([await call(id,url),await rooms(id),await call(id,path+group.id)])
   assert(projection.includes(day)&&projection.includes(slot))
   assert(!projection.includes(hidden)&&!projection.includes('Tuesday'))
   await call(id,path+other.id,undefined,404)
 }
 assert.equal(db.prepare('SELECT count(*) FROM member_group_messages').pluck().get(),2)
 await choose(3,'Morning')
 await choose(4,'Afternoon')
 assert.deepEqual(await rooms(4),[])
 assert.equal((await rooms(3)).length,2)
 await call(3,url,{place:'a',action:'stop'})
 assert.equal((await call(3,url))[0].windows.length,0)
 await call(3,'/api/member-groups/outz-trip/'+a[0].id+'/exit',{action:'leave'})
 assert.deepEqual(await rooms(3),b)
 assert(db.prepare('SELECT 1 FROM outz_destination_follows WHERE user_id=3').get())
})
test('both choose both, no redundant room, new afternoon match and pairwise blocking',async t=>{
 const {db,choose,rooms}=await windowHost(t)
 await Promise.all([choose(1,'Afternoon','Morning'),choose(2,'Morning','Afternoon')])
 await choose(1,'Morning','Morning','Afternoon')
 assert.equal((await rooms(1)).length,1)
 assert.match((await rooms(2))[0].title,/Morning/)
 db.exec("INSERT INTO member_blocks VALUES(2,3)")
 await choose(3,'Afternoon')
 assert.equal((await rooms(1)).length,2)
 assert.equal((await rooms(2)).length,1)
 assert.match((await rooms(3))[0].title,/Afternoon/)
 assert.equal(db.prepare('SELECT count(*) FROM member_group_people').pluck().get(),7)
 assert.equal(db.prepare('SELECT count(*) FROM member_group_credits').pluck().get(),1)
})
test('no old day-only or guessed slot consent, no overnight requests',async t=>{
 const {db,call,url,choose,rooms,day}=await windowHost(t)
 db.exec(`CREATE TABLE outz_auto_days(member,place,day,PRIMARY KEY(member,place,day));
 CREATE TABLE outz_auto_windows(member,place,day,slot);
 INSERT INTO outz_auto_windows VALUES(1,'a','2027-01-03','Morning');
 INSERT INTO outz_auto_days VALUES(1,'a','2027-01-03');
 INSERT INTO outz_availability VALUES(1,'a','["2027-01-03"]','[]','',1)`)
 registerOutzTrips(express(),db,(_req,_res,next)=>next(),Date.now)
 await call(1,url,{action:'submit-windows',windows:[{day:'2027-01-03',slot:'Morning'}],place:'a'},400)
 await call(1,url,{action:'submit-weekly',windows:[{day:'2027-01-03',slot:'Morning'}],place:'a'},400)
 await call(1,url,{action:'submit-days',days:[day],place:'a'},400)
 for(const slot of ['Day','Overnight','Both','morning','',null])await call(1,url,{action:'submit-weekly',place:'a',windows:[{day,slot}]},400)
 await choose(2,'Morning','Afternoon')
 assert.deepEqual(await rooms(1),[]);assert.deepEqual(await call(1,url),[])
 await choose(1,'Afternoon')
 assert.match((await rooms(1))[0].title,/Afternoon/)
})
test('day-only group survives a window upgrade without inheriting consent or accepting newcomers',async t=>{
 const {db,call,url,choose,rooms,day}=await windowHost(t)
 db.exec(`INSERT INTO member_chat_groups VALUES('old','outz-trip','Trail A · 2027-01-03 PT',NULL,'from_join');
 INSERT INTO member_group_people VALUES('old',1,0,0,0),('old',2,0,0,0);
 INSERT INTO member_group_messages VALUES(101,'old',1,'old group only',55,'oldrequest',NULL);
 INSERT INTO outz_trips VALUES('rev','old',NULL,'a','2027-01-03','Day','joined',1799049600000,1799049600000);
 INSERT INTO outz_seats VALUES('rev',1,'p1',1),('rev',2,'p2',1);`)
 const detail='/api/member-groups/outz-trip/'
 assert.equal((await call(1,detail+'old')).messages[0].body,'old group only')
 await choose(3,'Morning','Afternoon')
 assert.deepEqual(await rooms(3),[])
 await choose(1,'Morning')
 const match=(await rooms(3))[0]
 assert.notEqual(match.id,'old')
 assert.equal((await call(3,detail+match.id)).messages.length,0)
 await call(3,detail+'old',undefined,404)
 assert.equal((await call(2,detail+'old')).members,2)
 assert.deepEqual(await call(2,url),[]);assert.equal((await rooms(2))[0].id,'old')
 assert.equal(db.prepare('SELECT count(*) FROM member_group_messages').pluck().get(),3)
})

test('overlapping weekdays introduce once, different peers may share a second day',async t=>{
 const {call,url,rooms}=await windowHost(t)
 const submit=(id:number,...days:string[])=>call(id,url,{action:'submit-weekly',place:'a',windows:days.map(day=>({day,slot:'Morning'}))})
 await submit(1,'Monday','Saturday')
 await submit(2,'Saturday','Monday')
 await submit(1,'Monday','Saturday')
 assert.equal((await rooms(1)).length,1)
 assert.match((await rooms(1))[0].title,/Monday/)
 await submit(3,'Saturday')
 assert.equal((await rooms(1)).length,2)
 assert.equal((await rooms(3)).length,1)
 assert.match((await rooms(3))[0].title,/Saturday/)
})
