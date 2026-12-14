/**
 * Five Map Drawers — PLACEZ room (the combined Events + Placez drawer).
 *
 * Page 1: the welcome line, the five category tiles (categories are
 * sub-pages inside the drawer, never buttons to somewhere else), the
 * filter chips (TONIGHT narrows the next-3-days scope to its first day;
 * ALL restores it), the next-3-days rail of the site's real event cards,
 * and Your RSVPs. Page 2: the bulletin board — rides and people posts
 * ONLY, no events (board law).
 */
import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { roomPath } from "@shared/discoveryRooms";
import { MAP_DRAWER_ROOMS } from "./config";
import { MapDrawerShell, type DrawerSubPage } from "./MapDrawerShell";
import { DrawerBoard } from "./DrawerBoard";
import { MiniEventCard, WideShortCard, PlaceRow, CountdownChip, openDrawerEvent } from "./cards";
import { RidezPage } from "./RidezPages";
import { useDrawerEvents, useDrawerPlans, useDrawerDirectory, useRoomBoardPosts } from "./hooks";
import {useAuth} from "@/context/AuthContext";
import {addCalendarDays} from "@shared/drawerFilters";
import { useHearts } from "@/hooks/useHearts";
import { pacificCalendarDate } from "@shared/missedConnections";
import { formatPacificDateTime } from "@/lib/countdown";
import type { DrawerTopEvent } from "@shared/drawerTop";

const TILES = ["FAVORITES", "RIDEZ", "RESTAURANTS", "NEEDZ", "SERVICES AND SHOPS"] as const;
type Tile = (typeof TILES)[number];
const CHIPS = ["TONIGHT", "ALL", "BARS", "CLUBS", "STAGES", "COMMUNITY"] as const;

function nextDays(events: DrawerTopEvent[], days: number, now: number) {
  const today = pacificCalendarDate(new Date(now).toISOString());
  if(!today)return [];
  const end=addCalendarDays(today,days);
  return events.filter(event=>{
    const day=pacificCalendarDate(event.dateStart);
    return day!=null && day>=today && day<end;
  })
    .sort((a, b) => +new Date(a.dateStart) - +new Date(b.dateStart));
}

function FavoritesPage() {
  const [, navigate] = useLocation();
  const {user}=useAuth();
  const hearts = useHearts();
  const events = useDrawerEvents();
  if(!user)return <a className="md-action" href="/placez/map?mode=mapz&auth=login">Sign in to see favorites</a>;
  if(hearts.isError)return <button onClick={()=>void hearts.refetch()}>Retry favorites</button>;
  if (hearts.isPending) return <p className="md-status" role="status">Loading favorites…</p>;
  if (!hearts.data?.length) return <p className="md-status">Nothing hearted yet. Hearts you tap anywhere land here.</p>;
  return (
    <div className="md-stack">
      {hearts.data.map(h => {
        const event = h.kind === "event" ? events.data?.find(e => String(e.id) === h.ref) : undefined;
        return (
          <div className="md-fav-row" key={`${h.kind}:${h.ref}`}>
            <WideShortCard
              title={h.title}
              meta={h.subtitle ?? undefined}
              imageUrl={h.image}
              onOpen={() => /^\/(?!\/)/.test(h.href) ? navigate(h.href, {state:{fromDrawer:true}}) : window.location.assign(h.href)}
            />
            {event && <CountdownChip dateStart={event.dateStart} />}
          </div>
        );
      })}
    </div>
  );
}

function DirectoryPage({ match, empty }: { match: (type: string) => boolean; empty: string }) {
  const [, navigate] = useLocation();
  const directory = useDrawerDirectory();
  if (directory.isPending) return <p className="md-status" role="status">Loading…</p>;
  if(directory.isError)return <button onClick={()=>void directory.refetch()}>Retry directory</button>;
  const rows = (directory.data ?? []).filter(b => match(`${b.type} ${b.description ?? ""}`.toLowerCase()));
  if (!rows.length) return <p className="md-status">{empty}</p>;
  return (
    <div className="md-stack">
      {rows.map(b => (
        <PlaceRow
          key={b.id}
          name={b.name}
          meta={[b.neighborhood, b.address].filter(Boolean).join(" · ") || null}
          imageUrl={b.imageUrl}
          onOpen={() => navigate(`/directory/${b.id}`, {state:{fromDrawer:true}})}
        />
      ))}
    </div>
  );
}

export default function PlacezRoom() {
  const room = MAP_DRAWER_ROOMS.placez;
  const [tile, setTile] = useState<Tile | null>(() => new URLSearchParams(location.search).get("drawer") === "ridez" ? "RIDEZ" : null);
  function closeTile(){
    setTile(null);
    const url = new URL(location.href);
    if(url.searchParams.get("drawer")==="ridez"){
      url.searchParams.delete("drawer");
      history.replaceState(history.state, "", url.pathname+url.search+url.hash);
    }
  }
  const [chip, setChip] = useState<(typeof CHIPS)[number]>("ALL");
  const events = useDrawerEvents();
  const plans = useDrawerPlans();
  const board = useRoomBoardPosts("placez");
  const now = Date.now();

  const rail = useMemo(() => {
    const scoped = nextDays(events.data ?? [], chip === "TONIGHT" ? 1 : 3, now);
    if (chip === "TONIGHT" || chip === "ALL") return scoped;
    const needle = chip.toLowerCase().replace(/s$/, "");
    return scoped.filter(e =>
      `${(e as any).category ?? ""} ${((e as any).tags ?? []).join(" ")} ${e.venueName ?? ""}`.toLowerCase().includes(needle),
    );
  }, [events.data, chip, now]);

  const sub: DrawerSubPage = tile
    ? {
        id: tile,
        title: tile,
        node:
          tile === "FAVORITES" ? <FavoritesPage />
          : tile === "RIDEZ" ? <RidezPage />
          : tile === "RESTAURANTS" ? <DirectoryPage match={t => /restaurant|food|cafe|kitchen|bar & grill/.test(t)} empty="No restaurants in the directory yet." />
          : tile === "NEEDZ" ? <><Link className="md-action" href={roomPath("needz")} state={{ fromDrawer: true }}>Find help by situation</Link><DirectoryPage match={t => /resource|nonprofit|mutual|pantry|shelter|clinic|support/.test(t)} empty="Open Needz for services and step-by-step guides." /></>
          : <DirectoryPage match={t => /shop|store|salon|service|repair|studio/.test(t)} empty="No services or shops in the directory yet." />,
      }
    : null;

  return (
    <MapDrawerShell
      room={room}
      sub={sub}
      onCloseSub={closeTile}
      pages={[
        {
          id: "room",
          label: "PLACEZ",
          node: (
            <div className="md-room">
              <section aria-label="Next 3 days">
                <h3 className="md-section">NEXT 3 DAYS</h3>
                {events.isPending && <p className="md-status" role="status">Loading events…</p>}
                {events.isError && <p className="md-status" role="alert">Events could not load. <button onClick={()=>void events.refetch()}>Retry</button></p>}
                {events.isSuccess && !rail.length && <p className="md-status">Nothing in this scope. Try ALL.</p>}
                <div className="md-rail">
                  {rail.map(e => <MiniEventCard key={e.id+":"+e.dateStart} event={e} />)}
                </div>
              </section>
              <div className="md-tiles" role="group" aria-label="Placez categories">
                {TILES.map(t => (
                  <button key={t} type="button" className="md-tile" onClick={() => setTile(t)}>{t}</button>
                ))}
              </div>
              <div className="md-chips" role="group" aria-label="Event filters">
                {CHIPS.map(c => (
                  <button
                    key={c}
                    type="button"
                    className={`md-chip${chip === c ? " md-chip--on" : ""}`}
                    aria-pressed={chip === c}
                    onClick={() => setChip(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <section aria-label="Your RSVPs">
                <h3 className="md-section">YOUR RSVPS</h3>
                {!plans.data && <p className="md-status">Sign in to see your RSVPs here.</p>}
                {plans.data && !plans.data.upcoming.length && <p className="md-status">No RSVPs yet.</p>}
                <div className="md-stack">
                  {(plans.data?.upcoming ?? []).map((p, i) => (
                    <WideShortCard
                      key={`${p.event.id}-${i}`}
                      title={p.event.title}
                      meta={formatPacificDateTime(p.event.dateStart, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      imageUrl={p.event.posterImageUrl}
                      onOpen={() => openDrawerEvent(p.event)}
                    />
                  ))}
                </div>
              </section>
            </div>
          ),
        },
        {
          id: "board",
          label: "BOARD",
          node: (
            <DrawerBoard
              posts={board.data}
              loading={board.isPending}
              error={board.isError}
              emptyText="Nothing pinned yet. Rides and people posts land here · never events."
            />
          ),
        },
      ]}
    />
  );
}
