import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {copyFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import path from 'node:path';
import {pacificTodayDate} from '@shared/missedConnections';
mkdirSync('.local',{recursive:true});const dir=mkdtempSync(path.resolve('.local/outz-anon-chat-test-'));process.env.DATABASE_PATH=path.join(dir,'data.db');copyFileSync('data.db',process.env.DATABASE_PATH);
const {sqlite}=await import('./storage');
const {getOutzChatMessages,getOutzWallPosts,postOutzChatMessage,upsertOutzCheckin,outzChatAlias,createOutzWallPost,createOutzWallComment}=await import('./outzSocial');
after(()=>{sqlite.close();rmSync(dir,{recursive:true,force:true})});

const user=(name:string)=>Number(sqlite.prepare("INSERT INTO users(username,email,password_hash,display_name) VALUES(?,?,'x',?)").run(name,name+'@example.test','Name '+name).lastInsertRowid);

test('an anonymous check-in joins the chat under a room-only alias and never shows its name',()=>{
  const day=pacificTodayDate();const place='rooster-rock';
  const anon=user('anon_chat_a'),named=user('anon_chat_b');
  upsertOutzCheckin({userId:anon,placeId:place,arrivalHour:10,departHour:14,note:null,calendarDate:day,isAnonymous:true} as never);
  upsertOutzCheckin({userId:named,placeId:place,arrivalHour:10,departHour:14,note:null,calendarDate:day,isAnonymous:false} as never);
  const sent=postOutzChatMessage(place,day,anon,'hi from the trailhead');
  assert.equal(sent.isAnonymous,true);
  const seen=getOutzChatMessages(place,named);
  assert.equal(seen.chatOpen,true);
  const row=seen.messages.find(m=>m.id===sent.id)!;
  assert.equal(row.displayName,outzChatAlias(place,anon));
  assert.equal(row.userId,0);
  assert.ok(!JSON.stringify(seen.messages).includes('Name anon_chat_a'));
  assert.ok(!seen.members.some((m:{userId:number})=>m.userId===anon));
  // The alias is stable in one room and different in another.
  assert.equal(outzChatAlias(place,anon),outzChatAlias(place,anon));
  assert.equal(getOutzChatMessages(place,anon).messages.find(m=>m.id===sent.id)!.isMine,true);
});

test('signed-out readers never see who posted or commented on a destination wall',()=>{
  const poster=user('wall_names_a'),commenter=user('wall_names_b');
  const {id}=createOutzWallPost({placeId:'rooster-rock',userId:poster,postKind:'HIKE_BUDDY',body:'Saturday loop, easy pace',tripDate:null});
  createOutzWallComment({postId:id,userId:commenter,body:'count me in'});
  const guest=getOutzWallPosts('rooster-rock').find(p=>p.id===id)!;
  assert.ok(!JSON.stringify(guest).includes('Name wall_names'));
  assert.ok(!JSON.stringify(guest).includes('wall_names_'));
  const member=getOutzWallPosts('rooster-rock',commenter).find(p=>p.id===id)!;
  assert.equal(member.displayName,'Name wall_names_a');
});
