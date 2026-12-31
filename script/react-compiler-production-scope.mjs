/**
 * Check transforms through the actual Vite app configuration, not only an
 * isolated benchmark. Nothing here imports live user data or writes to APIs.
 * Assert each lazy route component actually receives its own memo cache.
 */
import assert from 'node:assert/strict';
import {assertCompiledFunction} from './react-compiler-function-proof.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'vite';
import {cardCompilerFunction,cardFaceModules,placezCompilerModules} from './react-compiler-card-scope.mjs';

const root=path.resolve(import.meta.dirname,'..');
const compilerMarker=/react(?:\/|_)compiler-runtime|useMemoCache|memo_cache_sentinel/;
// Check the actual B surfaces, including lazy drawer content and each card
// layout. A single compiled sibling in a module cannot prove a card compiled.
const discoveryProofs = new Map([
  ['components/DirectoryAddPlaceForm.tsx', ['DirectoryAddPlaceForm']],
  ['components/ImageUploader.tsx', ['ImageUploader']],
  ['components/InboxOverlay.tsx', ['StaffFolders', 'InboxOverlay', 'ThreadDetail']],
  ['components/Nav.tsx', ['NavLink', 'NavDropdown', 'ProfileMenuPanel', 'ProfileBoardsFolder', 'ProfileMenu', 'NotifyMenu', 'Nav']],
  ['components/PortfolioContactModal.tsx', ['PortfolioContactModal']],
  ['components/WhatsNew2.tsx', ['Welcome', 'WhatsNew2']],
  ['pages/PlacezBrowse.tsx', ['PlacezBrowse', 'DirectoryBrowse']],
  ['pages/Sellz.tsx', ['SellzGrid', 'Sellz', 'SellzComposer']],
  ['pages/Submit.tsx', ['FormProgress', 'FormSection', 'InlineFormError', 'StatusChipEl', 'PageEventForm', 'Submit']],
  ['components/board/RoomComposer.tsx', ['RoomComposer', 'RoomDialog', 'ComposerRules', 'ComposerSubmit']],
  ['components/demo-b/BuilderHost.tsx', ['BuilderContent', 'BuilderHost']],
  ['components/demo-b/DiscoverBuilder.tsx', ['Suggestion', 'DiscoverBuilder']],
  ['components/demo-b/DiscoverCommon.tsx', ['SearchBox', 'Tabs', 'Art', 'Retry']],
  ['components/demo-b/DiscoverFood.tsx', ['DiscoverFood']],
  ['components/demo-b/DiscoverNeedz.tsx', ['DiscoverNeedz']],
  ['components/demo-b/DiscoverOutzide.tsx', ['Spotlight', 'Credits', 'DiscoverOutzide']],
  ['components/demo-b/DiscoverSceneBuilder.tsx', ['CommunityForm', 'ManagedCommunity', 'DiscoverSceneBuilder']],
  ['components/demo-b/DiscoverSceneDetails.tsx', ['DiscoverSceneDetails']],
  ['components/demo-b/DiscoverScenez.tsx', ['SceneNews', 'DiscoverScenez']],
  ['components/demo-b/DiscoverTripBuilder.tsx', ['Trip', 'DiscoverTripBuilder']],
  ['components/demo-b/DiscoverWorld.tsx', ['DiscoverWorld']],
  ['components/demo-b/EventBuilder.tsx', ['Review', 'EventSteps', 'AccountBuilder', 'EventBuilder']],
  ['components/demo-b/MarketBuilder.tsx', ['InlineForm', 'Retry', 'GiftDraft', 'HousingDraft', 'ConnectionDraft', 'Draft', 'MemberBuilder', 'MarketBuilder']],
  ['components/demo-b/MarketCards.tsx', ['ListingLink', 'SavePost', 'SearchBox', 'Chips', 'Photo', 'Products', 'Gallery', 'Seller', 'RequestMeter', 'ListingPhotos', 'ShareListing', 'ListingMessage', 'HousingRequest', 'ListingActions', 'ListingDetail']],
  ['components/demo-b/MarketRooms.tsx', ['Artists', 'Glitz', 'Gigz', 'HousingCard', 'Houz', 'Mizzed']],
  ['components/demo-b/MarketWorld.tsx', ['MarketFeed', 'MarketWorld']],
  ['components/demo-b/MemberBuilders.tsx', ['MemberBuilders']],
  ['components/demo-b/MemberDeck.tsx', ['Artwork', 'Cards', 'MemberDeck']],
  ['components/demo-b/MemberHub.tsx', ['Recent', 'Overview', 'Work', 'Staff', 'MemberHub']],
  ['components/demo-b/MemberInbox.tsx', ['MemberInboxHeader', 'MemberMessages', 'PeerHandle', 'MemberAlerts']],
  ['components/demo-b/MemberProfile.tsx', ['MemberProfile']],
  ['components/demo-b/MemberProfileCard.tsx', ['Favorites', 'MemberProfileCard']],
  ['components/demo-b/MemberResourceMark.tsx', ['MemberResourceMark']],
  ['components/demo-b/NightAfterz.tsx', ['GuestLists', 'LinkedEvent', 'EventRail', 'Invitation', 'NightAfterz']],
  ['components/demo-b/NightDark.tsx', ['NightDark']],
  ['components/demo-b/NightHostBuilder.tsx', ['NightHostBuilder']],
  ['components/demo-b/NightRidez.tsx', ['RideVenues', 'RideLaunch', 'NightRidez']],
  ['components/demo-b/NightRooms.tsx', ['PartyChatButton', 'PartyChats']],
  ['components/demo-b/NightWorld.tsx', ['NightWorld']],
  ['components/demo-b/PlaceBuilder.tsx', ['PlaceBuilder', 'PlaceDraft']],
  ['components/demo-b/PortlandPreview.tsx', ['PortlandPreview']],
  ['components/demo-b/ProfileBuilder.tsx', ['SignIn', 'PrivateCards', 'Editor', 'Owner', 'ProfileBuilder']],
  ['components/demo-b/WorldBody.tsx', ['WorldBody']],
  ['components/demo-b/WorldMap.tsx', ['MapShortcut', 'WorldMapStatus']],
  ['pages/UnifiedMap.tsx', ['UnifiedMap']],
  ['components/events/DemoBEventCards.tsx', ['Art', 'Countdown', 'WideCards', 'MiniGrid', 'DemoBEventCards', 'EventSpotlight', 'DetailClock', 'DemoBEventDetail']],
  ['components/events/EventzCalendar.tsx', ['EventzCalendar', 'Flyer']],
  ['components/events/ShowDay.tsx', ['ShowDay']],
  ['components/events/GuestEventzDrawer.tsx', ['DiscoveryCalendar', 'GuestEventzDrawer']],
  ['components/home/MobileHome.tsx', ['HomeGlobe', 'MobileHome']],
  // Overview and the inbox header are checked at their current definitions
  // in MemberHub and MemberInbox. The doors countdown is inline in Overview.
  ['components/home/MobileHubBody.tsx', ['MobileHubBody']],
  ['components/home/DrawerHistory.tsx', ['Surface', 'DrawerHistory']],
  ['components/home/MobileWorldDock.tsx', ['MobileWorldDock']],
  ['components/home/useWorldSwipe.ts', ['useWorldSwipe']],
  ['components/home/MobileLip.tsx', ['MobileLip']],
  ['components/home/WorldSlider2.tsx', ['WorldSlider2']],
  ['components/home/WorldTour.tsx', ['WorldTour']],
  ['components/map-drawers/RidezPages.tsx', ['RideCard', 'RideDetails', 'DestinationPost', 'Nearby', 'MyPickup', 'StartRide', 'RidezPage', 'RideBoard']],
  ['components/placez/DiscoveryDirectory.tsx', ['DirectoryFilters', 'DiscoveryDirectory']],
  ['components/placez/DiscoveryPlace.tsx', ['Logo', 'PlaceArt', 'PlaceStatus', 'SavePlace', 'PlaceShare', 'PlaceDetail']],
]);
const inScope=[
 ...discoveryProofs.keys(),
 'components/cards/EventCard.tsx',
 'components/cards/BoardCard.tsx',
 ...placezCompilerModules.map(module=>'components/'+module+'.tsx'),
 ...cardFaceModules.map(face=>'components/'+face+(face.startsWith('board/punk/')?'.jsx':'.tsx')),
];
// Derive the route inventory from the real app shell, including lazy routes.
const app = await readFile(path.join(root, 'client/src/App.tsx'), 'utf8');
const pages = [...new Set(
  [...app.matchAll(/import\(["']\.\/pages\/([^"']+)["']\)/g)]
    .map(([, name]) => `pages/${name}.tsx`),
)];
assert.ok(pages.length > 0, 'No route modules found in App.tsx');

const server = await createServer({
  configFile: path.join(root, 'vite.config.ts'),
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
});
try {
  const compiled = [];
  const functionProofs = [];
  for (const file of new Set([...inScope, ...pages])) {
    const url = '/src/' + file;
    const transformed = await server.transformRequest(url);
    assert.ok(transformed?.code, `Vite did not transform ${url}`);
    assert.match(transformed.code, compilerMarker, `React Compiler emitted no cache: ${url}`);
    compiled.push(url);

    const place = placezCompilerModules.find(module => file === `components/${module}.tsx`);
    const names = place ? [cardCompilerFunction(place)] : [];
    if (file.startsWith('pages/')) {
      const source = await readFile(path.join(root, 'client/src', file), 'utf8');
      const entry = source.match(/export default function (\w+)/)?.[1];
      assert.ok(entry, `Missing named route component: ${url}`);
      names.push(entry);
    }
    if (file === 'components/events/FlyerBoard.tsx') names.push('FlyerBoard', 'PastCell');
    if (file === 'components/events/EventFlyerFront.tsx') names.push('PosterCell');
    for (const name of new Set([...names, ...(discoveryProofs.get(file) || [])])) {
      functionProofs.push(assertCompiledFunction(transformed.code, name, true));
    }
  }

  console.log('REACT_COMPILER_PRODUCTION_SCOPE ' + JSON.stringify({
    mode: 'app-infer-react-19',
    config: 'vite.config.ts',
    functionProofs,
    compiled,
  }));
} finally {
  await server.close();
}
