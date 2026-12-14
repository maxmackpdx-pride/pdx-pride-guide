import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import express from 'express';

// Actual router and storage against a disposable copy, never the tracked seed or live database.
mkdirSync('.local', { recursive: true });
const directory = mkdtempSync(path.resolve('.local/community-ownership-'));
process.env.DATABASE_PATH = path.join(directory, 'data.db');
copyFileSync('data.db', process.env.DATABASE_PATH);
const { sqlite } = await import('./storage');
const { registerCommunityRoutes } = await import('./communities');
const app = express(); app.use(express.json());
app.use((req:any, _res, next) => { req.session = { userId: Number(req.get('x-fixture-user')) || undefined }; next(); });
registerCommunityRoutes(app, (req:any,res,next) => req.session.userId ? next() : res.sendStatus(401));
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${(server.address() as {port:number}).port}`;
after(async () => { await new Promise<void>((resolve,reject) => server.close(e => e ? reject(e) : resolve())); sqlite.close(); rmSync(directory,{recursive:true,force:true}); });
async function call(method:string, endpoint:string, userId?:number, body?:unknown) {
  const response = await fetch(base + endpoint, {method, headers:{'content-type':'application/json', ...(userId ? {'x-fixture-user':String(userId)} : {})}, ...(body === undefined ? {} : {body:JSON.stringify(body)})});
  return { status:response.status, body:response.status===204 ? null : await response.text().then(t=>{try{return JSON.parse(t)}catch{return t}}) as any };
}
function user(name:string) { return Number(sqlite.prepare("INSERT INTO users(username,email,password_hash,display_name,status) VALUES(?,?,?,?,'active')").run(`own_${name}`,`${name}@ownership.invalid`,'not-a-password',`Real ${name}`).lastInsertRowid); }
const owner=user('owner'), heir=user('heir'), bystander=user('bystander');
function community(slug:string) {
  const id=`com_ownership_${slug}`;
  sqlite.prepare("INSERT INTO communities(id,slug,name,description,visibility,membership_policy,rules) VALUES(?,?,?,?,'public','open','[]')").run(id,slug,slug,'Synthetic ownership fixture');
  for(const [uid,role] of [[owner,'owner'],[heir,'member'],[bystander,'member']] as const) sqlite.prepare("INSERT INTO community_memberships(community_id,user_id,role,status) VALUES(?,?,?,'active')").run(id,uid,role);
  return id;
}
const roleOf=(id:string,uid:number)=>(sqlite.prepare('SELECT role FROM community_memberships WHERE community_id=? AND user_id=?').get(id,uid) as {role:string}).role;

test('ownership moves only when the offered member accepts; decline, expiry and outsiders leave it alone', async () => {
  const id=community('ownership-offer'), url='/api/communities/ownership-offer';
  assert.equal((await call('POST',url+'/transfer-ownership',bystander,{userId:heir})).status,403);
  const sent=await call('POST',url+'/transfer-ownership',owner,{userId:heir});
  assert.equal(sent.status,200); assert.equal(sent.body.offered,true);
  // Nothing changes hands on send.
  assert.equal(roleOf(id,owner),'owner'); assert.equal(roleOf(id,heir),'member');
  assert.equal((await call('GET',url,heir)).body.ownershipOffer.direction,'incoming');
  assert.equal((await call('GET',url,owner)).body.ownershipOffer.toUserId,heir);
  assert.equal((await call('GET',url,bystander)).body.ownershipOffer,null);
  assert.equal((await call('POST',url+'/transfer-ownership/accept',bystander)).status,409);
  // Decline keeps the owner and clears the offer.
  assert.equal((await call('POST',url+'/transfer-ownership/decline',heir)).body.declined,true);
  assert.equal(roleOf(id,owner),'owner');
  assert.equal((await call('POST',url+'/transfer-ownership/accept',heir)).status,409);
  // An expired offer can't be accepted.
  await call('POST',url+'/transfer-ownership',owner,{userId:heir});
  sqlite.prepare("UPDATE community_ownership_offers SET expires_at='2000-01-01T00:00:00.000Z' WHERE community_id=?").run(id);
  assert.equal((await call('POST',url+'/transfer-ownership/accept',heir)).status,409);
  assert.equal(roleOf(id,owner),'owner');
  // A fresh offer, accepted, swaps the roles once.
  await call('POST',url+'/transfer-ownership',owner,{userId:heir});
  assert.equal((await call('POST',url+'/transfer-ownership/accept',heir)).body.accepted,true);
  assert.equal(roleOf(id,heir),'owner'); assert.equal(roleOf(id,owner),'moderator');
  assert.equal((await call('POST',url+'/transfer-ownership/accept',heir)).status,409, 'a second tap never repeats it');
  const actions=(sqlite.prepare('SELECT action FROM community_moderation_audit WHERE community_id=? ORDER BY id').all(id) as Array<{action:string}>).map(r=>r.action);
  for (const action of ['ownership_offered','ownership_declined','ownership_transferred']) assert.ok(actions.includes(action), action);
});

test('the offered member must still be active when they accept', async () => {
  const id=community('ownership-removed'), url='/api/communities/ownership-removed';
  await call('POST',url+'/transfer-ownership',owner,{userId:heir});
  sqlite.prepare("UPDATE community_memberships SET status='removed' WHERE community_id=? AND user_id=?").run(id,heir);
  assert.equal((await call('POST',url+'/transfer-ownership/accept',heir)).status,409);
  assert.equal(roleOf(id,owner),'owner');
});

test('mods can sign a chat message "Mod"; the room sees only the label and members cannot claim it', async () => {
  const id=community('mod-label'), url='/api/communities/mod-label/chat';
  sqlite.prepare("UPDATE community_memberships SET role='moderator' WHERE community_id=? AND user_id=?").run(id,heir);
  assert.equal((await call('PUT',url+'/settings',owner,{mode:'chat'})).status,200);
  for (const uid of [owner,heir,bystander]) assert.equal((await call('POST',url+'/join',uid,{})).body.joined,true);
  assert.equal((await call('GET',url,heir)).body.canPostAsMod,true);
  assert.equal((await call('GET',url,bystander)).body.canPostAsMod,false);
  assert.equal((await call('POST',url,heir,{body:'Keep it kind in here.',postAs:'mod'})).status,201);
  assert.equal((await call('POST',url,bystander,{body:'Pretending',postAs:'mod'})).status,403);
  assert.equal((await call('POST',url,heir,{body:'Signed as me.'})).status,201);
  const seen=(await call('GET',url,bystander)).body.messages;
  const modded=seen.find((m:any)=>m.body==='Keep it kind in here.');
  assert.equal(modded.displayName,'Mod'); assert.equal(modded.username,'mod'); assert.equal(modded.photoUrl,null);
  assert.equal(seen.find((m:any)=>m.body==='Signed as me.').displayName,'Real heir');
  const mine=(await call('GET',url,heir)).body.messages.find((m:any)=>m.body==='Keep it kind in here.');
  assert.equal(mine.isMine,true); assert.equal(mine.asMod,true);
  // Staff tracing keeps the real sender.
  assert.equal((sqlite.prepare("SELECT user_id FROM community_chat_messages WHERE community_id=? AND as_mod=1").get(id) as {user_id:number}).user_id,heir);
});
