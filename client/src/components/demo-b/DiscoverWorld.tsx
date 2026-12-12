import { lazy, Suspense } from "react";
import { useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import "./Discover.css";

const Needz = lazy(() => import("./DiscoverNeedz"));
const Scenez = lazy(() => import("./DiscoverScenez"));
const Outzide = lazy(() => import("./DiscoverOutzide"));
const rooms = { needz: Needz, scenez: Scenez, outzide: Outzide };
type World = keyof typeof rooms;

export default function DiscoverWorld({ world }: { world: World }) {
  "use memo";
  const {user, loading} = useAuth();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const Room = rooms[world];
  const name = {needz: "Needz", scenez: "Scenez", outzide: "Outzide"}[world];
  return <section className="bdis" data-bdis={world} aria-label={name}>
    <header className="bdis-brand">
      <img src={`/brand/tour/rev4/${world}.webp`} alt={name} draggable={false} />
    </header>
    <Suspense fallback={<p role="status">Loading {world}…</p>}>
      {loading ? <p role="status">Opening {name}…</p> : <Room key={world + search + ":" + (user?.id ?? "guest")} params={params} />}
    </Suspense>
  </section>;
}
