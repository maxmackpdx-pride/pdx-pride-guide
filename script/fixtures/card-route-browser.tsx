import {useLocation} from 'wouter';
import type {EventListing} from '@shared/multiDayEvents';
import {hasPublicEventFlags} from '@shared/publicEventVisibility';
import EventzExpanded from '@/components/events/EventzExpanded';
import {InboxSheetProvider} from '@/context/InboxSheetContext';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClientProvider} from '@tanstack/react-query';
import {queryClient} from '@/lib/queryClient';
import {AuthProvider} from '@/context/AuthContext';
import {ThemeProvider} from '@/context/ThemeContext';
import Resources from '@/pages/Resources';
import Boards from '@/pages/Boards';
import Directory from '@/pages/Directory';
import Events from '@/pages/Events';
import AdultContentGate from '@/components/AdultContentGate';
import '@/index.css';
import '@/components/ds/tokens/index.css';
import '@/components/ds/styles.css';
// Safety fixture uses the production adult gate but never loads private chat records.
function AdultGateFixture() {
  const [declined,setDeclined]=React.useState(false);
  if(declined)return <p data-testid="adult-gate-declined">Entry declined</p>;
  return <AdultContentGate onDecline={()=>setDeclined(true)}><p data-testid="adult-chat-content">Synthetic gated chat content</p></AdultContentGate>;
}
// Test-only measurements around the actual production page tree. This fixture
// intentionally uses synthetic API responses and is not a live-site benchmark.
type RouteProfileCommit = {phase:string;actualDurationMs:number;baseDurationMs:number};
declare global {
  interface Window {
    __zayWholePageProfiler?:RouteProfileCommit[];
    __zayWholePageProfilerEnabled?:boolean;
  }
}
window.__zayWholePageProfiler=[];
window.__zayWholePageProfilerEnabled=false;
const qaRoute=new URLSearchParams(location.search).get('qaRoute') || location.pathname;
// The wall navigates to /events/:id/:slug. Exercise its real link and the
// shared detail in this isolated profiler without mounting the map shell.
function ProfileFlyers() {
  const [path] = useLocation();
  const id = Number(/^\/events\/(\d+)\//.exec(path)?.[1]);
  const rows = queryClient.getQueryData<EventListing[]>(['/api/events','public-browse']);
  const selected = rows?.find(row => row.id === id && hasPublicEventFlags(row));
  return <><Events/>{selected && <EventzExpanded event={selected} onClose={() => history.back()}/>}</>;
}
// Start the shell on the same public route as the host after Vite serves the fixture.
if(qaRoute.includes('placez-shell')){
  history.replaceState(null,'',new URLSearchParams(location.search).get('entry')==='room'?'/b?drawer=placez':'/directory');
}
const MapHost=React.lazy(()=>import('@/pages/UnifiedMap'));
function PlacezShell(){
  return <React.Suspense fallback={null}><MapHost inlineRoom="placez"/></React.Suspense>;
}
const Page = qaRoute.includes('placez-shell') ? PlacezShell : qaRoute.includes('adult-gate') ? AdultGateFixture : qaRoute.includes('boards') ? Boards : qaRoute.includes('directory') ? Directory : qaRoute.includes('events') ? ProfileFlyers : Resources;
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><AuthProvider><ThemeProvider><InboxSheetProvider><React.Profiler id="zay-whole-page" onRender={(_id,phase,actualDurationMs,baseDurationMs)=>{if(window.__zayWholePageProfilerEnabled)window.__zayWholePageProfiler?.push({phase,actualDurationMs,baseDurationMs});}}><Page/></React.Profiler></InboxSheetProvider></ThemeProvider></AuthProvider></QueryClientProvider>);
