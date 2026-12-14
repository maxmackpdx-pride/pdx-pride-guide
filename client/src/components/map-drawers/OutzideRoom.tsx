/**
 * Five Map Drawers — OUTZIDE room.
 *
 * Page 1: the What's Next box (no plan? it says so, and points at the
 * rails), the Featured rail (buddies and carpools, live feed), the
 * Places-to-go rail (the real destination catalog — a destination shows
 * a photo only where the catalog carries one, never a stand-in), and the
 * category tiles: FAVORITES / PEOPLE / RIDES (Buddy lives under People).
 * Page 2: the bulletin board.
 */
import { useLocation } from "wouter";
import { lazy, Suspense, useMemo, useState } from "react";
import { MAP_DRAWER_ROOMS } from "./config";
import { MapDrawerShell, type DrawerSubPage } from "./MapDrawerShell";
import { DrawerBoard } from "./DrawerBoard";
import { WideShortCard, CountdownChip } from "./cards";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import type { OpenDestination } from "@/components/outz/MapDestinationCommunity";
import { useDrawerClock } from "@/components/drawers/useDrawerClock";
import { pacificCalendarDate } from "@shared/missedConnections";
import { openOutzideCountdownItem } from "@/lib/outzideDrawerApi";
import type { RoomBoardPost } from "./hooks";
import type { OutzideCountdownItem } from "@shared/outzideDrawer";
const DestinationRail=lazy(()=>import("@/pages/OutzidePlacesPage").then(m=>({default:m.DrawerDestinationRail})));
import { useDrawerPlans, useOutzideFeatured, useRoomBoardPosts } from "./hooks";
import { useHearts } from "@/hooks/useHearts";
import { nextOutzideCountdown, upcomingOutzidePlans } from "@shared/outzideDrawer";
import { formatPacificDateTime } from "@/lib/countdown";
import BuddyPreferenceSelect from "@/components/outz/BuddyPreferenceSelect";
import type { BuddyPreference } from "@shared/outzBuddy";

const TILES = ["FAVORITES", "PEOPLE", "RIDES"] as const;
type Tile = (typeof TILES)[number];

function FavoritesPage({onOpen}: {onOpen:OpenDestination}) {
  const {user}=useAuth();
  const [auth,setAuth]=useState(false);
  const hearts = useHearts();
  if (!user) return <><button className="md-action" onClick={()=>setAuth(true)}>Sign in to see favorites</button>{auth&&<AuthModal onClose={()=>setAuth(false)}/>}</>;
  if (hearts.isError) return <button className="md-action" onClick={()=>void hearts.refetch()}>Retry favorites</button>;
  if (hearts.isPending) return <p className="md-status" role="status">Loading favorites…</p>;
  const mine = (hearts.data ?? []).filter(h => h.kind === "outz" || h.kind === "place");
  if (!mine.length) return <p className="md-status">No hearted destinations yet.</p>;
  return (
    <div className="md-stack">
      {mine.map(h => (
        <WideShortCard
          key={`${h.kind}:${h.ref}`}
          title={h.title}
          meta={h.subtitle ?? undefined}
          imageUrl={h.image}
          onOpen={() => { if(h.kind==="outz")onOpen(h.ref);else window.location.assign(h.href); }}
        />
      ))}
    </div>
  );
}

function DestinationActivity({rides,onOpen,onPost}: {rides:boolean;onOpen:OpenDestination;onPost:(p:RoomBoardPost)=>void}) {
  const board=useRoomBoardPosts("outzide");
  const mine=useDrawerPlans();
  const [filter, setFilter] = useState<BuddyPreference | null>(null);
  const posts=(board.data??[]).filter(p=>rides?p.ride:filter?p.buddyPreference===filter:p.people||p.kind==="MISSED_CONNECTION");
  const ridesPlanned=(mine.data?.upcoming??[]).filter(p=>p.plans?.carpools.length);
  return <div className="md-stack">
    {rides&&ridesPlanned.map(p=><WideShortCard key={p.event.id+":"+p.event.dateStart} title={p.event.title} meta="Your ride"
      onOpen={()=>openOutzideCountdownItem(p.event)}/>)}
    {!rides && <BuddyPreferenceSelect filter value={filter} onChange={setFilter} />}
    {board.isPending&&<p role="status">Loading destination posts…</p>}
    {board.isError&&<button onClick={()=>void board.refetch()}>Retry destination posts</button>}
    {board.isSuccess&&!posts.length&&<p className="md-status">{rides?"No destination carpool posts yet.":"No buddy or Mizzed posts yet."}</p>}
    {posts.map(p=><WideShortCard key={p.id} title={p.body||p.title} meta={[p.buddyPreference,p.placeName].filter(Boolean).join(" · ")} onOpen={()=>onPost(p)}/>)}
    {rides&&<p className="md-status">Choose a destination to view rides or make a public carpool post.</p>}
    <h3 className="md-section">{rides?"Find rides by destination":"Meet people by destination"}</h3>
    <Suspense fallback={<p role="status">Loading destinations…</p>}>
      <DestinationRail onOpen={id=>onOpen(id,rides?"Rides":"People")}/>
    </Suspense>
  </div>;
}

export default function OutzideRoom({onOpen}: {onOpen:OpenDestination}) {
  const [,navigate] = useLocation();
  const room = MAP_DRAWER_ROOMS.outzide;
  const [tile, setTile] = useState<Tile | null>(null);
  const featured = useOutzideFeatured();
  const board = useRoomBoardPosts("outzide");
  const now = useDrawerClock();
  function openPost(post:RoomBoardPost) {
    if(!post.placeId||post.placeId==="__openplans"){
      navigate("/boardz?board=outz&post="+encodeURIComponent("outz:"+post.id), {state:{fromDrawer:true}});
      return;
    }
    onOpen(post.placeId,post.ride?"Carpool":post.kind==="MISSED_CONNECTION"?"Mizzed":"Buddy Finder",post.id);
  }
  function openPlan(plan:OutzideCountdownItem){
    if(plan.kind==="carpool"&&plan.placeId) {
      onOpen(plan.placeId,plan.beachRide?"Beach community":"Carpool",plan.wallPostId);
    } else if(plan.kind==="buddy"){
      window.location.assign("/events/"+plan.id+"?date="+encodeURIComponent(pacificCalendarDate(plan.dateStart)??""));
    } else openOutzideCountdownItem(plan);
  }
  const plans = useMemo(() => upcomingOutzidePlans(featured.data ?? [], now), [featured.data, now]);
  const next = useMemo(
    () => nextOutzideCountdown([], featured.data ?? [], now, 1)[0],
    [featured.data, now],
  );

  const sub: DrawerSubPage = tile
    ? {
        id: tile,
        title: tile,
        node: tile === "FAVORITES" ? <FavoritesPage onOpen={onOpen}/> : <DestinationActivity rides={tile==="RIDES"} onOpen={onOpen} onPost={openPost}/>,
      }
    : null;

  return (
    <MapDrawerShell
      room={room}
      sub={sub}
      onCloseSub={() => setTile(null)}
      pages={[
        {
          id: "room",
          label: "OUTZIDE",
          node: (
            <div className="md-room">
              <section aria-label="Places to go">
                <h3 className="md-section">PLACES TO GO</h3>
                <Suspense fallback={<p role="status">Loading destinations…</p>}><DestinationRail onOpen={onOpen}/></Suspense>
              </section>
              <section className="md-whats-next" aria-label="What's next">
                <h3 className="md-section">WHAT'S NEXT</h3>
                {next
                  ? (
                    <>
                      <button type="button" className="md-action" onClick={()=>openPlan(next)}>{next.title}</button>
                      <span>{formatPacificDateTime(next.dateStart, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                      <CountdownChip dateStart={next.dateStart} />
                    </>
                  )
                  : featured.isPending?<p role="status">Loading plans…</p>:featured.isError?<button onClick={()=>void featured.refetch()}>Retry plans</button>:<p>No upcoming outdoor plans.</p>}
              </section>
              <div className="md-tiles" role="group" aria-label="Outzide categories">
                {TILES.map(t => (
                  <button key={t} type="button" className="md-tile" onClick={() => setTile(t)}>{t}</button>
                ))}
              </div>
              {plans.length>0&&<section aria-label="Featured">
                <h3 className="md-section">FEATURED</h3>
                {featured.isPending && <p className="md-status" role="status">Loading featured…</p>}
                {featured.isError && <p className="md-status" role="alert">Featured could not load.</p>}
                {featured.isSuccess && !plans.length && <p className="md-status">No buddies or carpools coming up.</p>}
                <div className="md-stack">
                  {plans.map(plan => (
                    <WideShortCard
                      key={`${plan.kind}-${plan.id}`}
                      title={plan.title}
                      meta={`${plan.kind === "buddy" ? "Buddy" : "Carpool"} · ${formatPacificDateTime(plan.dateStart, { month: "short", day: "numeric" })}${plan.venueName ? ` · ${plan.venueName}` : ""}`}
                      imageUrl={plan.posterImageUrl}
                      onOpen={() => openPlan(plan)}
                    />
                  ))}
                </div>
              </section>}

            </div>
          ),
        },
        {
          id: "board",
          label: "BOARD",
          node: (
            <DrawerBoard
              posts={board.data} onOpen={openPost}
              loading={board.isPending}
              error={board.isError}
              emptyText="Nothing pinned yet. Buddy and carpool posts land here."
            />
          ),
        },
      ]}
    />
  );
}
