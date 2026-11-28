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
import { useMemo, useState } from "react";
import { MAP_DRAWER_ROOMS } from "./config";
import { MapDrawerShell, type DrawerSubPage } from "./MapDrawerShell";
import { DrawerBoard } from "./DrawerBoard";
import { WideShortCard, PlaceRow, CountdownChip } from "./cards";
import { RidezPage } from "./RidezPages";
import { useOutzideCatalog, useOutzideFeatured, useRoomBoardPosts } from "./hooks";
import { useHearts } from "@/hooks/useHearts";
import { nextOutzideCountdown, upcomingOutzidePlans } from "@shared/outzideDrawer";
import { formatPacificDateTime } from "@/lib/countdown";

const TILES = ["FAVORITES", "PEOPLE", "RIDES"] as const;
type Tile = (typeof TILES)[number];

function FavoritesPage() {
  const hearts = useHearts();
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
          onOpen={() => { window.location.assign(h.href); }}
        />
      ))}
    </div>
  );
}

function PeoplePage() {
  const board = useRoomBoardPosts("outzide");
  const people = (board.data ?? []).filter(p => p.people);
  if (board.isPending) return <p className="md-status" role="status">Loading people…</p>;
  if (!people.length) return <p className="md-status">Nobody is looking for company right now. Post from a place page to start.</p>;
  return (
    <div className="md-stack">
      {people.map(p => (
        <WideShortCard key={p.id} title={p.title} meta={[p.authorName, p.placeName].filter(Boolean).join(" · ") || null} />
      ))}
    </div>
  );
}

export default function OutzideRoom() {
  const room = MAP_DRAWER_ROOMS.outzide;
  const [tile, setTile] = useState<Tile | null>(null);
  const catalog = useOutzideCatalog();
  const featured = useOutzideFeatured();
  const board = useRoomBoardPosts("outzide");
  const now = Date.now();

  const plans = useMemo(() => upcomingOutzidePlans(featured.data ?? [], now), [featured.data, now]);
  const next = useMemo(
    () => nextOutzideCountdown([], featured.data ?? [], now, 1)[0],
    [featured.data, now],
  );

  const sub: DrawerSubPage = tile
    ? {
        id: tile,
        title: tile,
        node: tile === "FAVORITES" ? <FavoritesPage /> : tile === "PEOPLE" ? <PeoplePage /> : <RidezPage />,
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
              <section className="md-whats-next" aria-label="What's next">
                <h3 className="md-section">WHAT'S NEXT</h3>
                {next
                  ? (
                    <>
                      <strong>{next.title}</strong>
                      <span>{formatPacificDateTime(next.dateStart, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                      <CountdownChip dateStart={next.dateStart} />
                    </>
                  )
                  : <p>No plan yet. The trail is still there — pick a place below and make one.</p>}
              </section>
              <div className="md-tiles" role="group" aria-label="Outzide categories">
                {TILES.map(t => (
                  <button key={t} type="button" className="md-tile" onClick={() => setTile(t)}>{t}</button>
                ))}
              </div>
              <section aria-label="Featured">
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
                      onOpen={() => { if (plan.href) window.location.assign(plan.href); }}
                    />
                  ))}
                </div>
              </section>
              <section aria-label="Places to go">
                <h3 className="md-section">PLACES TO GO</h3>
                {catalog.isPending && <p className="md-status" role="status">Loading destinations…</p>}
                {catalog.isError && <p className="md-status" role="alert">Destinations could not load.</p>}
                <div className="md-stack">
                  {(catalog.data?.places ?? []).map(place => (
                    <PlaceRow
                      key={place.id}
                      name={place.name}
                      meta={place.area ?? null}
                      imageUrl={place.imageUrl}
                      onOpen={() => { window.location.assign(`/outzide?place=${encodeURIComponent(place.id)}`); }}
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
              emptyText="Nothing pinned yet. Buddy and carpool posts land here."
            />
          ),
        },
      ]}
    />
  );
}
