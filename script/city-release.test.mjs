import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {verifyCityRelease} from './verify-city-release.mjs';
import {parseCoverage,mask,coverageAt,inside,corner,unpack,WIDTH} from '../client/src/lib/city/contract.ts';
import {outsideOnly} from '../client/src/lib/city/extrusion.ts';
import {localMatrix} from '../client/src/lib/city/surface.ts';

const sha=body=>createHash('sha256').update(body).digest('hex');
const outline=[[4,52],[6,52],[6,54],[4,54],[4,52]];
const missing={schema:'city-host/1', manifest:null};
const inactive={schema:'city-public/1',manifest:null,approved:[]};
const raw=Buffer.alloc(512*512*2+24);raw.writeUInt16LE(1,20);raw.writeUInt16LE(2,22);
const compressed=gzipSync(raw);
const detail=(x,y)=>({x,y,sha256:sha(compressed),points:0,ground:[3,3],solid:[0,0],
  bytes:compressed.length,width:512,size:raw.length});
const tile=detail(33680,21350);
const make=(tiles=[tile])=>({schema:'city-detail/1',base:9.875,width:WIDTH,tiles,outline});
function temporary(t) {
  const path=mkdtempSync(join(tmpdir(),'city-release-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return (name,body)=>{if(!name)return path;writeFileSync(join(path,name),typeof body==='object'&&!Buffer.isBuffer(body)?JSON.stringify(body):body);};
}

test('rollback allows just the disabled pointer, without static demo or unlisted content',t=>{
  const file=temporary(t);file('release.json',missing);
  assert.deepEqual(verifyCityRelease(file(),inactive),{active:false,tiles:0,files:1});
  file('index.html','<div>private</div>');
  assert.throws(()=>verifyCityRelease(file(),inactive),/unlisted/);
});
test('static content requires exact independent approval, digest and index validation',t=>{
  const file=temporary(t);const data=make(),manifest=sha(JSON.stringify(data));
  file('release.json',{...missing,manifest});file(manifest+'.json',data);
  const id='16/'+tile.x+'/'+tile.y;
  mkdirSync(join(file(),'16',String(tile.x)),{recursive:true});
  const path=id+'-'+tile.sha256+'.bin';file(path,compressed);
  assert.throws(()=>verifyCityRelease(file(),inactive),/admission/);
  const lock={...inactive,manifest,approved:[{id,sha256:tile.sha256,releaseEvidence:sha('synthetic unit test')}]};
  assert.equal(verifyCityRelease(file(),lock).tiles,1);
  assert.throws(()=>verifyCityRelease(file(),{...lock,approved:[{id,sha256:tile.sha256,privateAdmitted:true}]}),/receipt/);
  assert.throws(()=>verifyCityRelease(file(),{...lock,approved:[{...lock.approved[0],id:'15/123/456'}]}),/unapproved/);
  file(path,Buffer.alloc(compressed.length));assert.throws(()=>verifyCityRelease(file(),lock),/integrity/);
});
test('unknown, absent, mixed z15, internal holes and diagonal neighbors remain distinct',()=>{
  const positions=[[0,0],[1,0],[2,0],[0,1],[2,1],[0,2],[1,2],[2,2],[3,3]];
  const d=parseCoverage(make(positions.map(([a,b])=>detail(tile.x+a,tile.y+b))));
  const polygons=mask(d).coordinates;
  for(let x=-2;x<=6;x++) for(let y=-2;y<=6;y++){
    const point=corner(tile.x+x+.5,tile.y+y+.5),ready=positions.some(([a,b])=>a===x&&b===y);
    assert.equal(coverageAt(d,...point),ready?'ready':'coming-soon');
    assert.equal(polygons.some(([outer,...holes])=>inside(outer,...point)&&holes.every(r=>!inside(r,...point))),!ready);
  }
  assert.equal(coverageAt(d,5,55),'outside');
  assert.throws(()=>parseCoverage(make([])));
  assert.throws(()=>parseCoverage(make([tile,tile])));
  assert.throws(()=>parseCoverage(make([{...tile,url:'https://invalid.example'}])));
  assert.throws(()=>parseCoverage(make([{...tile,bytes:99999999}])));
});
test('geometry dimensions and valid indices are required before upload',async()=>{
  const packed=await unpack(tile,compressed);
  assert.deepEqual([...packed.ground.indices],[0,1,2]);
  const invalid=Buffer.from(raw);invalid.writeUInt16LE(3,20);
  const wrong=gzipSync(invalid);
  await assert.rejects(unpack({...tile,bytes:wrong.length},wrong),/index/);
  await assert.rejects(unpack({...tile,size:1},compressed),/payload/);
});
test('projection is relative to the exact XYZ tile center, with no camera round trip',()=>{
  const unit=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const a=localMatrix(unit,tile.x,tile.y),b=localMatrix(unit,tile.x+1,tile.y);
  assert.equal(a[12],(tile.x+.5)/65536);assert.equal(a[13],(tile.y+.5)/65536);
  assert.ok(Math.abs(a[12]+a[0]*WIDTH-b[12])<1e-10);
});
test('spatial extrusion guard composes with earlier polygon and nested filters',()=>{
  const outside=['>',['distance',{type:'Polygon',coordinates:[outline]}],0];
  assert.deepEqual(outsideOnly(null,outside),outside);
  assert.deepEqual(outsideOnly(['==','$type','Polygon'],outside),['all',['==',['geometry-type'],'Polygon'],outside]);
  const modern=['==',['get','use'],'office'];
  assert.deepEqual(outsideOnly(modern,outside),['all',modern,outside]);
  assert.deepEqual(outsideOnly(false,outside),['all',false,outside]);
});
