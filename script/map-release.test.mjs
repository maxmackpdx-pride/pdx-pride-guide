import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateMapRelease} from './prepare-map-release.mjs';
const valid={repository:'maxmackpdx-pride/zaylist-maps',tag:'v1.0.0',base:'/map-assets/v1.0.0/',commit:'a'.repeat(40),sha256:'b'.repeat(64),archive:'vendor/zaylist-maps/v1.0.0.tar.gz',entry:'map.js',styles:['map.css'],stack:{react:'19.3.1','maplibre-gl':'6.16.0','@vis.gl/react-maplibre':'8.1.3',vite:'8.3.5'}};
test('only exact locked source and checksum with pinned stack accepted',()=>{assert.equal(validateMapRelease(valid),valid);for(const patch of [{tag:'latest'},{commit:'main'},{sha256:''},{base:'/map-assets/latest/'},{stack:{...valid.stack,'maplibre-gl':'4.7.1'}},{entry:'../escape.js'},{archive:'../archive.tar.gz'},{archiveParts:['vendor/zaylist-maps/v1.0.0.tar.gz.part001']}])assert.throws(()=>validateMapRelease({...valid,...patch}));});
test('new host is native ESM with cleanup, real auth and errors, not an iframe bridge',()=>{const source=readFileSync(new URL('../client/src/pages/UnifiedMap.tsx',import.meta.url),'utf8');const loader=readFileSync(new URL('../client/src/lib/pinnedMapModule.ts',import.meta.url),'utf8');assert.match(loader,/import\(\/\* @vite-ignore \*\/ entry\)/);assert.match(source,/module.mount/);assert.match(source,/cleanup\?\.\(\)/);assert.match(loader,/style of styles\)style.remove/);assert.match(source,/AuthModal/);assert.match(source,/Retry map/);assert.doesNotMatch(source,/<iframe|postMessage/);});
test('live source routes use unified page, no retired map retention owner',()=>{const source=readFileSync(new URL('../client/src/App.tsx',import.meta.url),'utf8');assert.match(source,/<Route path="\/placez\/map" component=\{UnifiedMap\}/);assert.match(source,/<Route path="\/outzide" component=\{UnifiedMap\}/);assert.doesNotMatch(source,/<RetainedMapzRoute/);});
test('preloader and server preloads reference pinned manifest rather than mutable standalone entry',()=>{const prefetch=readFileSync(new URL('../client/src/lib/prefetchMapz.ts',import.meta.url),'utf8'),server=readFileSync(new URL('../server/static.ts',import.meta.url),'utf8');assert.match(prefetch,/mapReleaseLock/);assert.doesNotMatch(prefetch,/mapzAssets|MapzMapDemo/);assert.doesNotMatch(server,/mapz-manifest\.json|outzide-manifest\.json/);assert.match(server,/file.endsWith\('\.cjs'\).*text\/javascript/);});

test('placement picker uses the pinned native engine and home uses the shared destination card',()=>{for(const file of ['client/src/components/board/BoardMapPicker.tsx']){const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');assert.match(source,/acquirePinnedMapModule/);assert.doesNotMatch(source,/<iframe|postMessage|MapzCanvas/);}const home=readFileSync(new URL('../client/src/components/home/OutzCardModal.tsx',import.meta.url),'utf8');assert.match(home,/DestinationCardById/);assert.doesNotMatch(home,/acquirePinnedMapModule/);const picker=readFileSync(new URL('../client/src/components/board/BoardMapPicker.tsx',import.meta.url),'utf8');assert.match(picker,/withinHousingBounds/);assert.match(picker,/waypoints.isSuccess/);assert.match(picker,/keepUntil/);});
test('the route shell leaves map chrome to its owner rather than mounting a duplicate',()=>{
  const app=readFileSync(new URL('../client/src/App.tsx',import.meta.url),'utf8');
  const map=readFileSync(new URL('../client/src/pages/UnifiedMap.tsx',import.meta.url),'utf8');
  assert.match(app,/const legacyChrome = !mobileHome && !unifiedMap && !mobileStandalone/);
  assert.match(app,/legacyChrome && <Nav/);
  assert.match(app,/legacyChrome && routePath.*<MobileBottomNav/);
  assert.match(map,/if \(!mapRoom \|\| outdoor\) return/);
  assert.match(map,/showWorldSwitcher=\{!mapRoom\}/);
});

test('live content artwork aliases remain current and outside immutable engine assets',()=>{const server=readFileSync(new URL('../server/static.ts',import.meta.url),'utf8');assert.match(server,/directory-logos\/\$\{req.params.file\}/);assert.match(server,/redirect\(307/);assert.match(server,/\['giftz','sellz'\]/);assert.match(server,/\['nonprofit','healthcare','realestate'\]/);});

test('embedded native consumers preserve host document scroll and sizing',()=>{for(const file of ['client/src/components/board/BoardMapPicker.tsx']){const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');assert.match(source,/const restoreDocument=preserveMapDocument\(/);assert.match(source,/release\?\.\(\);restoreDocument\(\)/);}const helper=readFileSync(new URL('../client/src/lib/preserveMapDocument.ts',import.meta.url),'utf8');assert.match(helper,/height:auto!important/);assert.match(helper,/window.scrollTo\(\.\.\.position\)/);});

test('retired standalone entry bookmarks redirect without swallowing data or camera queries',()=>{const source=readFileSync(new URL('../server/static.ts',import.meta.url),'utf8');assert.match(source,/\['\/mapz-map','\/outzide-map'\]/);assert.match(source,/prefix\+'\/index.html'/);assert.match(source,/query.delete\('guestPlace'\)/);assert.match(source,/res.redirect\(308/);});
