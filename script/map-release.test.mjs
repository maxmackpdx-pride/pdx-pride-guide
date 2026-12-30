import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateMapRelease} from './prepare-map-release.mjs';
import {mapHostEntry} from './map-host-entry.mjs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const valid={repository:'maxmackpdx-pride/zaylist-maps',tag:'v1.0.0',base:'/map-assets/v1.0.0/',commit:'a'.repeat(40),sha256:'b'.repeat(64),archive:'vendor/zaylist-maps/v1.0.0.tar.gz',entry:'map.js',styles:['map.css'],stack:{react:'19.3.1','maplibre-gl':'6.16.0','@vis.gl/react-maplibre':'8.1.3',vite:'8.3.5'}};
test('only exact locked source and checksum with pinned stack accepted',()=>{assert.equal(validateMapRelease(valid),valid);for(const patch of [{tag:'latest'},{commit:'main'},{sha256:''},{base:'/map-assets/latest/'},{stack:{...valid.stack,'maplibre-gl':'4.7.1'}},{entry:'../escape.js'},{archive:'../archive.tar.gz'},{archiveParts:['vendor/zaylist-maps/v1.0.0.tar.gz.part001']}])assert.throws(()=>validateMapRelease({...valid,...patch}));});
test('new host is native ESM with cleanup, real auth and errors, not an iframe bridge',()=>{const source=readFileSync(new URL('../client/src/pages/UnifiedMap.tsx',import.meta.url),'utf8');const loader=readFileSync(new URL('../client/src/lib/pinnedMapModule.ts',import.meta.url),'utf8');assert.match(loader,/import\(\/\* @vite-ignore \*\/ entry\)/);assert.match(source,/module.mount/);assert.match(source,/cleanup\?\.\(\)/);assert.match(loader,/style of styles\)style.remove/);assert.match(source,/AuthModal/);assert.match(source,/Retry map/);assert.doesNotMatch(source,/<iframe|postMessage/);});
test('live source routes use unified page, no retired map retention owner',()=>{const source=readFileSync(new URL('../client/src/App.tsx',import.meta.url),'utf8');assert.match(source,/<Route path="\/placez\/map" component=\{UnifiedMap\}/);assert.match(source,/<Route path="\/outzide" component=\{UnifiedMap\}/);assert.doesNotMatch(source,/<RetainedMapzRoute/);});
test('preloader and server preloads reference pinned manifest rather than mutable standalone entry',()=>{const prefetch=readFileSync(new URL('../client/src/lib/prefetchMapz.ts',import.meta.url),'utf8'),server=readFileSync(new URL('../server/static.ts',import.meta.url),'utf8');assert.match(prefetch,/mapReleaseLock/);assert.doesNotMatch(prefetch,/mapzAssets|MapzMapDemo/);assert.doesNotMatch(server,/mapz-manifest\.json|outzide-manifest\.json/);assert.match(server,/file.endsWith\('\.cjs'\).*text\/javascript/);});

test('board placement uses a catalog selector and home uses the shared destination card', () => {
  const picker = readFileSync(new URL('../client/src/components/board/BoardMapPicker.tsx', import.meta.url), 'utf8');
  assert.match(picker, /locationAreas\.map/);
  assert.match(picker, /keepUntil/);
  assert.doesNotMatch(picker, /acquirePinnedMapModule|navigator\.geolocation|createPortal|<dialog/);
  const home = readFileSync(new URL('../client/src/components/home/OutzCardModal.tsx', import.meta.url), 'utf8');
  assert.match(home, /DestinationCardById/);
  assert.doesNotMatch(home, /acquirePinnedMapModule/);
});
test('the route shell leaves map chrome to its owner rather than mounting a duplicate',()=>{
  const app=readFileSync(new URL('../client/src/App.tsx',import.meta.url),'utf8');
  const map=readFileSync(new URL('../client/src/pages/UnifiedMap.tsx',import.meta.url),'utf8');
  assert.match(app,/const legacyChrome = !mobileHome && !unifiedMap && !mobileStandalone/);
  assert.match(app,/legacyChrome && <Nav/);
  assert.match(app,/legacyChrome && routePath.*<MobileBottomNav/);
  assert.match(map,/mapRoom=mobile \|\|/);
  assert.match(map,/acquirePinnedMapModule\(\)/);
  assert.match(map,/desktopChrome:!hostDrawer/);
  assert.doesNotMatch(map,/retired/);
  // Tucker, Dec 21 2026: no map switcher on any map, Outzide included.
  assert.doesNotMatch(map,/showWorldSwitcher/);
});

test('live content artwork aliases remain current and outside immutable engine assets',()=>{const server=readFileSync(new URL('../server/static.ts',import.meta.url),'utf8');assert.match(server,/directory-logos\/\$\{req.params.file\}/);assert.match(server,/redirect\(307/);assert.match(server,/\['giftz','sellz'\]/);assert.match(server,/\['nonprofit','healthcare','realestate','campground'\]/);});

test('retired standalone entry bookmarks redirect without swallowing data or camera queries',()=>{const source=readFileSync(new URL('../server/static.ts',import.meta.url),'utf8');assert.match(source,/\['\/mapz-map','\/outzide-map'\]/);assert.match(source,/prefix\+'\/index.html'/);assert.match(source,/query.delete\('guestPlace'\)/);assert.match(source,/res.redirect\(308/);});

test('the checked map host leaves picker, map tools, pins and location intact',()=>{
  const root=new URL('../',import.meta.url);
  const release=JSON.parse(readFileSync(new URL('shared/mapReleaseLock.json',root),'utf8'));
  const host=JSON.parse(readFileSync(new URL('shared/mapHostEntry.json',root),'utf8'));
  const archive=Buffer.concat(release.archiveParts.map(path=>readFileSync(new URL(path,root))));
  const sha=value=>createHash('sha256').update(value).digest('hex');
  assert.equal(sha(archive),release.sha256);
  const source=execFileSync('tar',['-xzOf','-','./'+release.entry],{input:archive,encoding:'utf8',maxBuffer:10_000_000});
  assert.throws(()=>mapHostEntry(source+' '), /pinned map host/);
  const adapted=mapHostEntry(source);
  assert.equal(sha(adapted),host.sha256);
  assert.equal(host.entry,`map-host-${host.sha256.slice(0,12)}.js`);
  assert.match(source,/id: "discovery-drawer"/);
  assert.match(adapted,/desktopChrome \? \([^]*?id: "discovery-drawer"/);
  assert.match(adapted,/worldLayer\.room === "needz" \|\| worldLayer\.room === "ridez"\) return worldLayer\.points/);
  assert.match(adapted,/worldLayer\.events\.has\(String\(event\.id\)\)/);
  assert.match(adapted,/\["public-exact","area-only"\]\.includes\(e\.disclosure\)/);
  assert.match(adapted,/e === Ut\.boardPlacements \? \{ cache: "no-store" \}/);
  assert.match(adapted,/else if \(e === "placements"\) delete r\[e\]/);
  assert.doesNotMatch(adapted, /history\.(?:push|replace)State\((?:\{\}|null),/);
  assert.match(adapted, /hostElement\.isConnected && history\.replaceState\(history.state,/);
  assert.match(adapted, /hostElement\.isConnected && history\.pushState\(history.state,/);
  for(const feature of ['className: "map-controls"','"aria-label": "Zoom in"','"aria-label": "Zoom out"','onSelect:','mountMapPicker','locate-detail','placezRenderer']) {
    assert.ok(adapted.includes(feature),feature);
  }
});
