import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outzCheckinResponse as project} from './outzCheckinResponse'
const self={id:52,userId:88,displayName:'Self',username:'example',arrivalHour:7,departHour:12,note:'private',isAnonymous:true,isMine:true,masked:false}
const other={...self,id:53,userId:89,isMine:false,isAnonymous:false,username:'second',displayName:'Other',createdAt:'never',gps:'never'}
const secret={...other,id:54,userId:90,masked:true,photoUrl:'never',displayName:'never',note:'never'}
const empty={masked:true,isAnonymous:true,isMine:false}
test('signed out and unchecked viewers get no identities or schedules',()=>{
 for (const viewer of [undefined,0,77]) assert.deepEqual(project([self,other,secret],viewer),[empty,empty,empty])
})
test('own anonymous record remains editable, masked fields never cross the wire',()=>{
 const a=project([secret,self],88)
 assert.deepEqual(a[1],empty); assert.equal(JSON.stringify(a).includes('never'),false)
 assert.equal((a[0] as typeof self).arrivalHour,7); assert.equal((a[0] as typeof self).note,'private')
})
test('masked time ordering cannot be read from the array',()=>{
 assert.deepEqual(project([secret,self,other],88),project([self,other,secret],88))
})
test('named peers do not expose schedule, note, or future database columns',()=>{
 const peer=project([self,other],88)[1];assert(!peer.masked && peer.username==='second')
 for(const k of ['arrivalHour','departHour','note','createdAt','gps'])assert(!(k in peer))
})
test('mismatched ownership, missing mask, and anonymous peers fail closed',()=>{
 assert.deepEqual(project([self,{...other,isMine:true},{...other,isAnonymous:true},{...other,masked:undefined as any}],88).slice(1),[empty,empty,empty])
})
