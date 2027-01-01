// Only the versioned City detail format is accepted. No remote URLs, parent
// LOD, diagnostic flags, private catalogs or synthetic fallbacks are inputs.
export type Position = [number, number];
export type Detail = {
  x: number; y: number; width: number; size: number; bytes: number;
  sha256: string; ground: [number, number]; solid: [number, number]; points: number;
};
export type Coverage = { outline: Position[]; tiles: Map<string, Detail> };
export const WIDTH = 428.42316500669716;
export const N = 65536;
const HASH = /^[a-f0-9]{64}$/;
const limit = 4_500_000;

export function key(x: number, y: number) { return x + '/' + y; }
export function cell(lng: number, lat: number): Position {
  return [Math.floor((lng + 180) / 360 * N),
    Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N)];
}
export function corner(x: number, y: number): Position {
  return [x / N * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N))) * 180 / Math.PI];
}
export function inside(ring: Position[], x: number, y: number) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) odd = !odd;
  }
  return odd;
}
export function coverageAt(data: Coverage, lng: number, lat: number) {
  return !inside(data.outline, lng, lat) ? 'outside'
    : data.tiles.has(key(...cell(lng, lat))) ? 'ready' : 'coming-soon';
}
function count(n: number, max: number) { return Number.isSafeInteger(n) && n >= 0 && n <= max; }
function mesh(v: [number, number]) {
  return Array.isArray(v) && v.length === 2 && count(v[0], 65535) && count(v[1], limit / 2)
    && v[1] % 3 === 0 && Boolean(v[0]) === Boolean(v[1]);
}
function exactKeys(value: object, keys: string) {
  return !!value && Object.keys(value).sort().join(' ') === keys;
}
export function parseCoverage(input: unknown): Coverage {
  const data = input as { schema: string; width: number; base: number; outline: Position[]; tiles: Detail[] };
  if (!exactKeys(data,'base outline schema tiles width') || data.schema !== 'city-detail/1' ||
      data.width !== WIDTH || data.base !== 9.875 ||
      !Array.isArray(data.tiles) || !data.tiles.length || data.tiles.length > 18000 ||
      !Array.isArray(data.outline) || data.outline.length < 4 || data.outline.length > 2048 ||
      !data.outline.every(v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
        && Math.abs(v[0]) < 180 && Math.abs(v[1]) < 85) ||
      String(data.outline[0]) !== String(data.outline.at(-1))) throw Error('Invalid City coverage');
  const tiles = new Map<string, Detail>();
  for (const row of data.tiles) {
    if (!exactKeys(row, 'bytes ground points sha256 size solid width x y') ||
        !count(row.x,N-1) || !count(row.y,N-1) || !count(row.bytes,limit) || row.bytes < 18 ||
        !count(row.size,limit) || typeof row.sha256 !== 'string' || !HASH.test(row.sha256) ||
        row.width !== 512 || !count(row.points, 65535) || !mesh(row.ground) || !row.ground[0] || !mesh(row.solid) ||
        row.size !== 2 * (row.ground[0]*3 + row.ground[1] + row.solid[0]*8 + row.solid[1] +
          row.points*4 + row.width**2) || tiles.has(key(row.x, row.y)) ||
        ![[0,0],[1,0],[0,1],[1,1]].every(([dx,dy]) => inside(data.outline,...corner(row.x+dx,row.y+dy))))
      throw Error('Invalid City detail');
    tiles.set(key(row.x, row.y), row);
  }
  return {outline:data.outline, tiles};
}

// Dissolve shared cell edges. Each clockwise grid boundary cuts a hole in
// the geographic gray fill. Counter-clockwise rings restore interior islands
// (including withheld cells), even below z16. Corners use a right-hand turn.
export function mask(data: Coverage): {type:'MultiPolygon';coordinates:Position[][][]} {
  const step = N+1;
  const edges = new Map<number, Set<number>>();
  function edge(a: number,b: number) {
    const reverse = edges.get(b);
    if (reverse?.delete(a)) { if (!reverse.size) edges.delete(b); return; }
    if (!edges.has(a)) edges.set(a,new Set());
    edges.get(a)!.add(b);
  }
  for (const {x,y} of data.tiles.values()) {
    const a = x + step*y;
    edge(a,a+1); edge(a+1,a+1+step); edge(a+1+step,a+step); edge(a+step,a);
  }
  const rings: { ring: Position[]; area: number }[] = [];
  const directions = [1,step,-1,-step];
  while (edges.size) {
    const start: number = edges.keys().next().value!;
    let at = start, dir = 0, area = 0;
    const ring: Position[] = [];
    do {
      const set = edges.get(at);
      if (!set) throw Error('Open City mask');
      const nextDir = [(dir+1)%4,dir,(dir+3)%4,(dir+2)%4].find(i => set.has(at+directions[i]));
      if (nextDir === undefined) throw Error('Invalid City mask');
      const next = at + directions[nextDir];
      if (at === start || dir !== nextDir) ring.push(corner(at % step,Math.floor(at/step)));
      dir = nextDir;
      area += (at % step) * Math.floor(next/step) - (next % step) * Math.floor(at/step);
      set.delete(next); if (!set.size) edges.delete(at);
      at = next;
    } while (at !== start);
    ring.push(ring[0]); rings.push({ring,area});
  }
  const coordinates: Position[][][] = [[data.outline]];
  // Largest islands first, so a nested hole always belongs to the innermost exterior.
  for (const {ring,area} of rings.sort((a,b) => Math.abs(b.area)-Math.abs(a.area))) {
    if (area < 0) coordinates.push([ring]);
    else {
      const parent = coordinates.findLast(poly=>inside(poly[0],...ring[0]));
      if (!parent) throw Error('Uncontained City cell');
      parent.push(ring);
    }
  }
  return {type:'MultiPolygon', coordinates};
}

async function bounded(stream: ReadableStream<Uint8Array>, cap: number) {
  const reader = stream.getReader();
  const bytes = new Uint8Array(cap);
  let offset=0;
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      if (value.byteLength > cap-offset) { await reader.cancel(); throw Error('Oversized City data'); }
      bytes.set(value,offset); offset += value.byteLength;
    }
  } finally { reader.releaseLock(); }
  return bytes.slice(0,offset);
}
export async function fetchCity(path: string, signal: AbortSignal, cap: number, sha?: string) {
  const res = await fetch('/city-map/'+path, {signal, mode:'same-origin', credentials:'omit',
    referrerPolicy:'no-referrer', redirect:'error', cache:sha ? 'default' : 'no-store'});
  if (!res.ok || !res.body) throw Error('City resource unavailable');
  const bytes = await bounded(res.body,cap);
  if (sha) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if (Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('') !== sha) throw Error('City integrity mismatch');
  }
  return bytes;
}
export async function readCoverage(signal: AbortSignal) {
  const decoder = new TextDecoder();
  const lock = JSON.parse(decoder.decode(await fetchCity('release.json',signal,512)));
  if (!exactKeys(lock,'manifest schema') || lock.schema !== 'city-host/1') throw Error('Invalid City release');
  if (lock.manifest === null) return null;
  if (typeof lock.manifest !== 'string' || !HASH.test(lock.manifest)) throw Error('Unpinned City release');
  return parseCoverage(JSON.parse(decoder.decode(await fetchCity(lock.manifest+'.json',signal,limit,lock.manifest))));
}

export async function unpack(row: Detail, bytes: Uint8Array) {
  if (bytes.length !== row.bytes || new DataView(bytes.buffer,bytes.byteOffset).getUint32(bytes.length-4,true) !== row.size)
    throw Error('Mismatched City payload');
  const raw=await bounded(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),row.size);
  if (raw.length !== row.size) throw Error('Truncated City payload');
  let off = 0;
  function geometry([count,length]:[number,number],columns:number) {
    const vertices=new Int16Array(raw.buffer,off,count*columns); off+=vertices.byteLength;
    const indices=new Uint16Array(raw.buffer,off,length); off+=indices.byteLength;
    for (const i of indices) if(i>=count) throw Error('Invalid City index');
    return {vertices,indices,count};
  }
  const ground=geometry(row.ground,3),solid=geometry(row.solid,8);
  const points=new Int16Array(raw.buffer,off,4*row.points); off+=points.byteLength;
  if (off + row.width*row.width*2 !== raw.byteLength) throw Error('Mismatched City surface');
  return {ground,solid,points,pixels:new Uint8Array(raw.buffer,off)};
}
export type Payload = Awaited<ReturnType<typeof unpack>>;
export async function loadCell(row: Detail,signal: AbortSignal) {
  const path = '16/' + row.x + '/' + row.y + '-' + row.sha256 + '.bin';
  return unpack(row,await fetchCity(path,signal,row.bytes,row.sha256));
}
