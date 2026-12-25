import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Dices, RotateCw } from "lucide-react";
import { placePath } from "@shared/placeSlug";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import type { Business } from "@/pages/Directory";
import { discoveryListing, visiblePlace } from "../placez/discoveryListing";
import { usePlacezClock } from "../placez/usePlacezClock";
import { pacificTime } from "../placez/placezDiscovery";

export default function PickForMe() {
  const { user } = useAuth();
  const clock = usePlacezClock();
  const [area, setArea] = useState("");
  const [seed, setSeed] = useState(0);
  const [seen, setSeen] = useState<number[] | null>(null);
  const result = useQuery<Business[]>({
    queryKey: ["/api/directory", "browse", user?.id],
    enabled: seen !== null && !!user,
    staleTime: 60000,
    refetchInterval: 60000,
    queryFn: async () => {
      const rows = await (await apiRequest("GET", "/api/directory")).json();
      if (!Array.isArray(rows)) throw Error("Directory unavailable");
      return rows.filter(visiblePlace);
    },
  });
  const now = pacificTime(clock);
  // An open location at a different branch is not a reliable recommendation.
  const available =
    seen === null
      ? []
      : (result.data || [])
          .filter(visiblePlace)
          .filter((p) => ["bar", "restaurant", "cafe", "venue"].includes(p.type))
          .map((p) => discoveryListing(p, now))
          .filter(
            (x) =>
              x.open &&
              x.locations.length <= 1 &&
              !x.tags.some((t) => ["adult-social", "adult-retail", "kink-gear"].includes(t.id)),
          );
  const areas = [...new Set(available.map(x => x.area?.trim()).filter((a): a is string => !!a))].sort();
  const options = area ? available.filter(x => x.area?.trim() === area) : available;
  const pick = options.find((x) => x.place.id === seen?.at(-1)) ?? options[Math.floor(seed * options.length)];
  function again() {
    if (!pick) return;
    const used = [...(seen || []), pick.place.id];
    const pool = options.filter((x) => !used.includes(x.place.id));
    const choices = pool.length ? pool : options.filter((x) => x !== pick);
    if (choices.length)
      setSeen([
        ...(pool.length ? used : [pick.place.id]),
        choices[Math.floor(Math.random() * choices.length)].place.id,
      ]);
  }
  return (
    <section className="hb-tile hb-wide hb-pick" aria-label="Pick for me">
      {seen === null ? (
        <button
          type="button"
          onClick={() => {
            setSeed(Math.random());
            setSeen([]);
          }}
        >
          <Dices size={20} aria-hidden /> Pick for me
        </button>
      ) : (
        <>
          <h3>Pick for me</h3>
          {result.isSuccess && (areas.length > 0 || !!area) && (
            <label className="hb-choose-area">
              Choose area
              <select value={area} onChange={event => {
                setArea(event.currentTarget.value);
                setSeed(Math.random());
                setSeen([]);
              }}>
                <option value="">All areas</option>
                {area && !areas.includes(area) && <option value={area}>{area}</option>}
                {areas.map(name => <option value={name} key={name}>{name}</option>)}
              </select>
            </label>
          )}
          {result.isLoading ? (
            <p role="status">Checking posted hours…</p>
          ) : result.isError ? (
            <>
              <p role="alert">Couldn’t check hours.</p>
              <button type="button" onClick={() => void result.refetch()}>
                Try again
              </button>
            </>
          ) : pick ? (
            <div aria-live="polite">
              <Link href={placePath(pick.place.id, pick.place.name)} state={{ fromDrawer: true }}>
                {pick.thumbnail && (
                  <img src={pick.thumbnail} alt="" onError={(e) => (e.currentTarget.hidden = true)} />
                )}
                <span>
                  <strong>{pick.place.name}</strong>
                  {[pick.area, pick.status.text].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </div>
          ) : (
            <p role="status">{area ? "No places with confirmed hours in this area right now. Try another area." :
              "No places with confirmed opening hours right now."}</p>
          )}
          {options.length > 1 && result.isSuccess ? (
            <button type="button" className="hb-again" onClick={again}>
              <RotateCw size={16} aria-hidden />
              Pick again
            </button>
          ) : result.isSuccess ? (
            <Link className="hb-again" href="/b?drawer=placez">Browse Placez</Link>
          ) : null}
        </>
      )}
    </section>
  );
}
