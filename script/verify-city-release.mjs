import {createHash} from 'node:crypto';
import {lstatSync, readdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';

const sha=body=>createHash('sha256').update(body).digest('hex');
const hash=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const exact=(record,fields)=>record && Object.keys(record).sort().join(' ')===fields;
function check(condition, reason){if(!condition)throw Error('City release rejected: '+reason);}
function readJSON(path){return JSON.parse(readFileSync(path,'utf8'));}

// A static release includes only separately reviewed bytes. A private
// admission, source receipt, parent or a matching filename grants nothing.
// Both the source directory and built output are checked every build.
export function verifyCityRelease(directory, admission=readJSON(new URL('../shared/cityMapAdmission.json',import.meta.url))){
  const found=new Set();
  const allowed=new Set(['release.json']);
  function visit(dir=''){
    for(const entry of readdirSync(join(directory,dir),{withFileTypes:true})){
      const name=dir+entry.name;
      if(entry.isDirectory()){visit(name+'/');continue;}
      check(entry.isFile()&&!entry.isSymbolicLink(),'link or special file');
      found.add(name);
    }
  }
  check(lstatSync(directory).isDirectory()&&!lstatSync(directory).isSymbolicLink(),'root directory');
  visit();
  const read=name=>{check(found.has(name),'missing file');return readFileSync(join(directory,name));};
  const lock=JSON.parse(read('release.json'));
  check(exact(lock,'manifest schema')&&lock.schema==='city-host/1','release pointer');
  check(exact(admission,'approved manifest schema')&&admission.schema==='city-public/1'&&
    admission.manifest===lock.manifest&&Array.isArray(admission.approved),'public admission mismatch');
  if(lock.manifest===null){
    check(admission.approved.length===0,'inactive approval list');
  }else{
    check(hash(lock.manifest),'pin required');
    const file=lock.manifest+'.json', body=read(file);
    allowed.add(file);check(body.length<=4500000 && sha(body)===lock.manifest,'manifest integrity');
    const manifest=JSON.parse(body);
    check(exact(manifest,'base outline schema tiles width') && manifest.schema==='city-detail/1' &&
      manifest.base===9.875 && manifest.width===428.42316500669716 &&
      Array.isArray(manifest.tiles) && manifest.tiles.length>0 && manifest.tiles.length===admission.approved.length &&
      Array.isArray(manifest.outline) && manifest.outline.length>=4 && manifest.outline.length<=2048 &&
      manifest.outline.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))
      && String(manifest.outline[0])===String(manifest.outline.at(-1)),'coverage shape or count');
    const approvals=new Map();
    for(const row of admission.approved){
      check(exact(row,'id releaseEvidence sha256')&&hash(row.releaseEvidence)&&hash(row.sha256)&&
        !approvals.has(row.id),'missing or duplicate public receipt');
      approvals.set(row.id,row.sha256);
    }
    for(const row of manifest.tiles){
      check(exact(row,'bytes ground points sha256 size solid width x y') &&
        [row.x,row.y,row.points].every(v=>Number.isSafeInteger(v)&&v>=0&&v<65536) &&
        row.width===512&&Number.isInteger(row.size)&&row.size>0&&row.size<=4500000&&
        Number.isInteger(row.bytes)&&row.bytes>=18&&row.bytes<=4500000&&hash(row.sha256),'geometry metadata');
      const id='16/'+row.x+'/'+row.y;
      check(approvals.get(id)===row.sha256,'unapproved, mismatched or repeated tile');
      approvals.delete(id);
      const name=id+'-'+row.sha256+'.bin', raw=read(name);
      allowed.add(name);
      check(sha(raw)===row.sha256&&raw.length===row.bytes,'tile integrity');
      const decoded=gunzipSync(raw,{maxOutputLength:row.size});
      check(decoded.length===row.size,'decoded size');
      let offset=0;
      for(const [mesh,columns] of [[row.ground,3],[row.solid,8]]){
        check(Array.isArray(mesh)&&mesh.length===2&&mesh.every(v=>Number.isSafeInteger(v)&&v>=0)&&
          mesh[0]<=65535&&mesh[1]%3===0&&Boolean(mesh[0])===Boolean(mesh[1]),'mesh metadata');
        const [vertices,indices]=mesh;
        offset+=2*vertices*columns;
        check(offset+indices*2<=row.size,'geometry overflow');
        for(let i=0;i<indices;i++,offset+=2)check(decoded.readUInt16LE(offset)<vertices,'invalid index');
      }
      check(row.ground[0]>0&&offset+row.points*8+row.width**2*2===row.size,'payload layout');
    }
    check(!approvals.size,'unused approvals');
  }
  for(const name of found)check(allowed.has(name),'unlisted asset '+name);
  return {active:lock.manifest!==null,tiles:admission.approved.length,files:allowed.size};
}

if(process.argv[1] && resolve(process.argv[1])===import.meta.filename)
  console.log(verifyCityRelease(resolve(process.argv[2]??'client/public/city-map')));
