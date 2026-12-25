import assert from "node:assert/strict";
import {once} from "node:events";
import test from "node:test";
import Database from "better-sqlite3";
import express from "express";
import {registerVenueRooms,roomEditorVenues} from "./venueRooms";

test("Placez directory and entrance editing share one public room, with independent grants",async t=>{
  const db=new Database(":memory:");
  assert.deepEqual(roomEditorVenues(db,2),[]);
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,status TEXT DEFAULT 'active');
    INSERT INTO users(id,username) VALUES (1,'owner'),(2,'guide'),(3,'another');
    CREATE TABLE businesses(id INTEGER PRIMARY KEY,name TEXT,owner_id INTEGER,address TEXT,
      type TEXT DEFAULT 'venue',status TEXT DEFAULT 'OPEN',active INTEGER DEFAULT 1);
    INSERT INTO businesses(id,name,owner_id,address) VALUES (7,'Hall',1,'100 Main'),(9,'Annex',3,'100 Main');
    CREATE TABLE events(id INTEGER PRIMARY KEY, name TEXT, starts TEXT);
    INSERT INTO events VALUES (12,'Phase','2030-05-18 21:00'),(13,'Echo','2030-05-18 22:00');
  `);
  const app=express();
  app.use(express.json());
  let visible=true;
  registerVenueRooms(app,db,(req,res,next)=>{
    if (!req.get("viewer")) return res.sendStatus(401);
    Object.assign(req,{session:{userId:Number(req.get("viewer"))}});next();
  },(venue,id)=>visible && venue===7 && [12,13].includes(id));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>{server.close();db.close();});
  await once(server,"listening");
  const address=server.address();
  assert.ok(address && typeof address!=="string");
  const base="http://127.0.0.1:"+address.port;
  const pub="/api/directory/7/rooms",manage="/api/hub/workspace/places/7/rooms";
  async function call(url:string,viewer:number,status:number,body?:object,origin=base){
    const response=await fetch(base+url,{
      headers:{...(viewer?{viewer:String(viewer)}:{}),origin,"Content-Type":"application/json"},
      method:!body?"GET":url.endsWith("/rooms")?"POST":"PATCH",
      body:body?JSON.stringify(body):undefined,
    });
    assert.equal(response.status,status,url);
    return response.status===401?null:response.json();
  }
  const gallery={name:"East Studio",type:"Gallery",entrance:"East entrance",editorUsername:"@guide"};
  const shows=()=>db.prepare("SELECT * FROM events ORDER BY id").all();
  const initial=shows();
  const main=await call(manage,1,201,{name:"Main room",type:"Stage",entrance:"Lobby"});
  const east=await call(manage,1,201,gallery);
  const target=manage+"/"+east.id;
  const update={revision:1,entrance:"East entrance, blue gallery door"};
  await t.test("Only the venue owner can create rooms and delegate, never by address or event link",async()=>{
    await call(manage,0,401);
    await call(manage,2,403,gallery);
    await call(manage,3,403);
    await call(manage,1,409,{...gallery,name:"east studio"});
    await call(target,2,403,{...update,editorUsername:"another"});
    await call(manage+"/"+main.id,2,403,update);
    await call(manage.replace("/7/","/9/")+"/"+east.id,3,403,update);
    await call(target,2,400,{...update,starts:"11:00"});
    await call(target,2,403,update,"https://other.invalid");
    const desk=await call(manage,2,200);
    assert.equal(desk.owner,false);
    assert.equal(desk.rooms.length,1);
    assert.equal(desk.rooms[0].name,gallery.name);
    assert.equal(desk.rooms[0].editorUsername,undefined);
    assert.deepEqual(roomEditorVenues(db,2),[{id:7,name:"Hall",roomOnly:true}]);
  });
  await t.test("Only the owner can assign a public venue show. Stale writes and private shows stay out",async()=>{
    const path="/api/hub/workspace/places/7/shows/";
    const data={roomId:main.id,previousRoomId:null};
    await call(path+12,2,403,data);
    await call(path+17,1,403,data);
    await call(path+12,1,200,data);
    await call(path+12,1,409,{...data,roomId:east.id});
    await call(path+13,1,200,{...data,roomId:east.id});
    visible=false;
    assert.deepEqual((await call(pub,0,200)).rooms.map((r:{eventIds:number[]})=>r.eventIds),[[],[]]);
    await call(path+12,1,403,data);
    visible=true;
  });
  await t.test("Updating the entrance leaves other rooms, address and showtimes unchanged",async()=>{
    const changed=await call(target,2,200,update);
    assert.equal(changed.revision,2);
    await call(target,1,409,update);
    const directory=await call(pub,0,200);
    assert.deepEqual(directory.rooms,[
      {id:east.id,eventIds:[13],name:gallery.name,type:"Gallery",entrance:update.entrance},
      {id:main.id,eventIds:[12],name:"Main room",type:"Stage",entrance:"Lobby"},
    ]);
    assert.deepEqual(shows(),initial);
    assert.deepEqual(db.prepare("SELECT address FROM businesses WHERE id=7").get(),{address:"100 Main"});
    assert.equal((await call(manage,1,200)).rooms[0].entrance,update.entrance);
  });
  await t.test("An owner transfer or revoked assignment stops writes, closed listings hide their rooms",async()=>{
    await call(target,1,200,{...update,revision:2,editorUsername:""});
    await call(target,2,403,{...update,revision:3});
    await call(target,1,200,{...update,revision:3,editorUsername:"guide"});
    db.exec("UPDATE businesses SET owner_id=3 WHERE id=7; UPDATE businesses SET owner_id=1 WHERE id=7;");
    assert.deepEqual(roomEditorVenues(db,2),[]);
    await call(target,2,403,{...update,revision:4});
    db.exec("UPDATE businesses SET active=0 WHERE id=7;");
    await call(pub,0,404);
    await call(manage,1,404);
  });
});
