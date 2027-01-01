import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {posix} from 'node:path';

// The old card barrel, linked panels and standalone routes have been retired.
// Guard quoted loader targets as well as static imports (including CSS and SW lists).
const retired = new Set([
  "client/src/components/AffiliatePosterCard.tsx",
  "client/src/components/EventsHero.css",
  "client/src/components/EventsHero.tsx",
  "client/src/components/FloatingInbox.tsx",
  "client/src/components/MapComposerOverlay.tsx",
  "client/src/components/MapWorldPanel.tsx",
  "client/src/components/ResourceMapPanel.css",
  "client/src/components/ResourceMapPanel.tsx",
  "client/src/components/ScheduleCard.css",
  "client/src/components/ScheduleCard.tsx",
  "client/src/components/ScheduleHero.tsx",
  "client/src/components/ZDeck.css",
  "client/src/components/ZDeck.tsx",
  "client/src/components/board/CorkBackground.tsx",
  "client/src/components/board/MapBoardCards.css",
  "client/src/components/board/MapBoardCards.tsx",
  "client/src/components/cards/index.ts",
  "client/src/components/demo-b/PortlandPreview.tsx",
  "client/src/components/events/EventsDoorOpener.css",
  "client/src/components/events/EventsDoorOpener.tsx",
  "client/src/components/events/EventsFilterDrawer.css",
  "client/src/components/events/EventsFilterDrawer.tsx",
  "client/src/components/events/SponsorRailCard.css",
  "client/src/components/events/SponsorRailCard.tsx",
  "client/src/components/events/ThisWeekRail.css",
  "client/src/components/events/ThisWeekRail.tsx",
  "client/src/components/home/DiscoveryLinks.css",
  "client/src/components/home/DiscoveryLinks.tsx",
  "client/src/components/home/HomeDiscover.css",
  "client/src/components/home/HomeDiscover.tsx",
  "client/src/components/home/HomeWorldCard.css",
  "client/src/components/home/HomeWorldCard.tsx",
  "client/src/components/home/InfrastructureGrid.css",
  "client/src/components/home/InfrastructureGrid.tsx",
  "client/src/components/home/TonightPanel.css",
  "client/src/components/home/TonightPanel.tsx",
  "client/src/components/home/WorldFanCarousel.css",
  "client/src/components/home/WorldFanCarousel.tsx",
  "client/src/components/home/homeWorldMotifs.ts",
  "client/src/components/housing/HousingComposerOverlay.tsx",
  "client/src/components/housing/HousingTagFilter.tsx",
  "client/src/components/hub/HubAdminFolder.tsx",
  "client/src/components/hub/HubPanel.tsx",
  "client/src/components/places/PlacezMapDrawer.tsx",
  "client/src/components/profile/PastEventsPanel.css",
  "client/src/components/profile/PastEventsPanel.tsx",
  "client/src/components/resources/distinctResourceMotifs.ts",
  "client/src/components/ui/chromatic-lens.tsx",
  "client/src/components/ui/glass-inversion-bands.tsx",
  "client/src/components/ui/glow-effect.tsx",
  "client/src/components/ui/input-otp.tsx",
  "client/src/components/ui/input.tsx",
  "client/src/components/ui/label.tsx",
  "client/src/components/ui/mobile-glass-lite.css",
  "client/src/components/ui/mobile-glass-lite.tsx",
  "client/src/components/ui/mobile-liquid-glass.tsx",
  "client/src/components/ui/multistep-form.tsx",
  "client/src/components/ui/separator.tsx",
  "client/src/components/ui/sheet.tsx",
  "client/src/components/ui/skeleton.tsx",
  "client/src/components/ui/smooth-drawer.tsx",
  "client/src/components/ui/toggle.tsx",
  "client/src/components/ui/tooltip.tsx",
  "client/src/components/wallpaper/circuitWallpaperEngine.ts",
  "client/src/components/wallpaper/circuitWallpaperShaders.ts",
  "client/src/hooks/useAttendanceSummariesLive.ts",
  "client/src/lib/dockLens.ts",
  "client/src/lib/eventCardInteraction.test.ts",
  "client/src/lib/eventCardInteraction.ts",
  "client/src/lib/floatingInboxNeon.ts",
  "client/src/lib/floatingInboxPosition.ts",
  "client/src/lib/glassEdgeRefraction.ts",
  "client/src/lib/homeToday.ts",
  "client/src/lib/mapDrawerNavigation.ts",
  "client/src/lib/mapLayerFilters.test.ts",
  "client/src/lib/mapLayerFilters.ts",
  "client/src/lib/mapRouteRetention.test.ts",
  "client/src/lib/mapRouteRetention.ts",
  "client/src/lib/mobileDockScroll.ts",
  "client/src/lib/ownMapPostings.ts",
  "client/src/lib/useHomeWorlds.ts",
  "client/src/pages/Darkroom.css",
  "client/src/pages/LivingMap.css",
  "client/src/pages/Schedule.css",
  "client/src/pages/Schedule.tsx",
  "client/src/pages/ScheduleToolbar.css",
  "client/src/pages/profile/SharePopover.tsx",
  "script/mapz-drawer-navigation.test.mjs",
  "script/mapz-houz-drawer.test.mjs",
  "script/own-map-postings.test.mjs"
]);
test('retired card, route and map files are not loaded or precached',()=>{
  const sources=['client/src','client/public','script','server','shared'].flatMap(root=>
    readdirSync(root,{recursive:true,encoding:'utf8'}).map(file=>root+'/'+file)
  ).filter(file=>/\.(?:[cm]?[jt]sx?|html|css|webmanifest)$/.test(file));
  sources.push('package.json','client/index.html','vite.config.ts');
  const hits=new Set<string>();
  const dynamic:string[]=[];
  for(const file of sources){
    if(file.endsWith('/retiredSources.test.ts'))continue;
    const source=readFileSync(file,'utf8');
    for(const m of source.matchAll(/["'`]((?:@\/|@shared\/|\.\.?\/|\/?(?:client|script|src|shared|server)\/)[\w@./-]+)(?=[?#"'`])/g)){
      const spec=m[1];
      const path=spec.startsWith('.')?posix.join(posix.dirname(file),spec):
        spec.replace(/^\//,'').replace(/^@\//,'client/src/').replace(/^@shared\//,'shared/').replace(/^src\//,'client/src/');
      if([path,path+'.tsx',path+'.ts',path+'/index.ts'].some(value=>retired.has(value)))hits.add(file+' -> '+spec);
    }
    if(/\bimport\(\s*`[^`]*\$\{/.test(source))dynamic.push(file);
  }
  console.log('Retirement audit',JSON.stringify({targets:retired.size,sources:sources.length,computedImports:dynamic}));
  assert.deepEqual([...hits].sort(),[]);
});
