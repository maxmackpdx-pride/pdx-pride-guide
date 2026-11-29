import { useAuth } from "@/context/AuthContext";
import EventPlanning from "@/components/events/EventPlanning";
import { invalidateOutzideFeatured } from "@/lib/outzideDrawerApi";
/** Shared Ridez discovery for the PlaceZ and Outzide map drawers.
 * A public destination listing is not an offer-specific private request.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { formatPacificDateTime } from "@/lib/countdown";
import {
  beachCheckinDateOptions,
  formatBeachCheckinDateLabel,
} from "@shared/riverBrats";
import { RIDEZ_PUBLIC_POST_NOTICE } from "@shared/ridezPrivacy";
import { useOutzideCatalog, useOutzideFeatured, useDrawerPlans } from "./hooks";
import {
  upcomingOutzidePlans,
  type OutzideCountdownItem,
} from "@shared/outzideDrawer";
import { WideShortCard } from "./cards";

function RideCard({
  item,
  onView,
}: {
  item: OutzideCountdownItem;
  onView: (item: OutzideCountdownItem) => void;
}) {
  return (
    <div className="md-ride-card">
      <WideShortCard
        title={item.title}
        meta={`${item.dateOnly ? formatBeachCheckinDateLabel(item.dateStart) : formatPacificDateTime(item.dateStart, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${item.venueName ? ` · ${item.venueName}` : ""}`}
        imageUrl={item.posterImageUrl}
        onOpen={() => onView(item)}
      />
    </div>
  );
}

function RideDetails({
  item,
  onDone,
}: {
  item: OutzideCountdownItem;
  onDone: () => void;
}) {
  return (
    <div className="md-verify">
      <h3>{item.venueName || item.title}</h3>
      <p>This offer is on the destination wall.</p>
      {item.href && (
        <a className="md-action" href={item.href}>
          View destination
        </a>
      )}
      <button
        type="button"
        data-ride-back
        className="md-action"
        onClick={onDone}
      >
        Back to rides
      </button>
    </div>
  );
}

function OfferForm() {
  const catalog = useOutzideCatalog();
  const client = useQueryClient();
  const [placeId, setPlaceId] = useState("");
  const [tripDate, setTripDate] = useState(() => beachCheckinDateOptions()[0]);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const offer = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/outz/wall", {
        placeId,
        postKind: "CARPOOL_OFFER",
        body: note || "Offering a ride",
        tripDate,
      }),
    onSuccess: () => {
      setSent(true);
      void invalidateOutzideFeatured(client);
      for (const key of [
        "/api/outz/board",
        "/api/outz/board/counts",
        "/api/outz/wall",
      ]) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    },
  });
  if (sent) return <p className="md-verify__state">PUBLIC OFFER POSTED</p>;
  return (
    <form
      className="md-offer"
      onSubmit={(e) => {
        e.preventDefault();
        if (placeId) offer.mutate();
      }}
    >
      <label>
        Going to
        <select
          value={placeId}
          onChange={(e) => setPlaceId(e.target.value)}
          required
        >
          <option value="">Choose a destination…</option>
          {(catalog.data?.places ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Trip day
        <select
          value={tripDate}
          onChange={(e) => setTripDate(e.target.value)}
          required
        >
          {beachCheckinDateOptions().map((day) => (
            <option key={day} value={day}>
              {formatBeachCheckinDateLabel(day)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Note (optional)
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder="e.g. 2 seats, leaving from SE Portland"
        />
      </label>
      <p>{RIDEZ_PUBLIC_POST_NOTICE}</p>
      <button
        type="submit"
        className="md-action"
        disabled={offer.isPending || !placeId}
      >
        {offer.isPending ? "Posting…" : "Post public offer"}
      </button>
      {offer.isError && <p role="alert">The ride could not post. Try again.</p>}
    </form>
  );
}

type EventOffer = {
  id: number;
  eventId: number;
  occurrence: string;
  title: string;
  poster: string | null;
  remaining: number;
  kind: "home" | "afterz" | "carpool";
};
type SeatRequest = Pick<
  EventOffer,
  "id" | "eventId" | "occurrence" | "title" | "kind" | "poster"
> & { status: "pending" | "declined" };
export function RidezPage() {
  const { user } = useAuth();
  const [selected, setSelected] = useState<Pick<
    EventOffer,
    "eventId" | "occurrence" | "title" | "kind"
  > | null>(null);
  const requests = useQuery<SeatRequest[]>({
    queryKey: ["/api/events/mine/ride-requests", user?.id],
    enabled: !!user,
    queryFn: () =>
      apiRequest("GET", "/api/events/mine/ride-requests").then((r) => r.json()),
    refetchInterval: 10000,
    gcTime: 0,
  });
  const offers = useQuery<EventOffer[]>({
    queryKey: ["/api/night/ride-waypoints", user?.id],
    enabled: !!user,
    queryFn: () =>
      apiRequest("GET", "/api/night/ride-waypoints").then((r) => r.json()),
    refetchInterval: 15000,
    gcTime: 0,
  });
  const offerCard = (o: EventOffer) => (
    <WideShortCard
      key={o.id}
      title={o.title}
      imageUrl={o.poster}
      meta={
        o.remaining + " " + (o.remaining === 1 ? "seat" : "seats") + " left"
      }
      onOpen={() => setSelected(o)}
    />
  );
  const featured = useOutzideFeatured();
  const plans = useDrawerPlans();
  const [viewing, setViewing] = useState<OutzideCountdownItem | null>(null);
  const rides = useMemo(
    () =>
      upcomingOutzidePlans(
        (featured.data ?? []).filter((i) => i.kind === "carpool"),
        Date.now(),
      ),
    [featured.data],
  );
  const accepted = (plans.data?.upcoming ?? []).filter(
    (p) => p.plans?.carpools.length,
  );

  const detailOpen = !!selected || !!viewing;
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef<{ card: HTMLElement; scroll: number } | null>(null);
  useLayoutEffect(() => {
    const scroll = list.current?.closest<HTMLElement>(".md-scroll");
    if (!scroll || !previous.current) return;
    if (detailOpen) {
      scroll.scrollTop = 0;
      scroll
        .querySelector<HTMLElement>("[data-ride-back]")
        ?.focus({ preventScroll: true });
    } else {
      scroll.scrollTop = previous.current.scroll;
      previous.current.card.focus({ preventScroll: true });
      previous.current = null;
    }
  }, [detailOpen]);

  return (
    <>
      {selected ? (
        <div className="md-stack">
          <button
            data-ride-back
            className="md-action"
            onClick={() => setSelected(null)}
          >
            Back to rides
          </button>
          <h3>{selected.title}</h3>
          <EventPlanning
            eventId={selected.eventId}
            occurrenceDate={selected.occurrence}
            section="rides"
            initialDirection={
              selected.kind === "carpool" ? "arriving" : "departing"
            }
          />
        </div>
      ) : viewing ? (
        <RideDetails item={viewing} onDone={() => setViewing(null)} />
      ) : null}
      <div
        className="md-ridez"
        hidden={detailOpen}
        ref={list}
        onClickCapture={(e) => {
          const card = (e.target as HTMLElement).closest<HTMLElement>(
            ".md-wide-short",
          );
          const scroll = card?.closest<HTMLElement>(".md-scroll");
          if (card && scroll)
            previous.current = { card, scroll: scroll.scrollTop };
        }}
      >
        <div className="md-ridez__panels">
          <section aria-label="Going">
            <h3>GOING</h3>
            {featured.isPending && (
              <p className="md-status" role="status">
                Loading rides…
              </p>
            )}
            {featured.isError && (
              <p className="md-status" role="alert">
                Rides could not load.
              </p>
            )}
            {featured.isSuccess &&
              (!user || offers.isSuccess) &&
              !offers.data?.some((o) => o.kind === "carpool") &&
              !rides.length && (
                <p className="md-status">No rides offered right now.</p>
              )}
            {(offers.data ?? [])
              .filter((o) => o.kind === "carpool")
              .map(offerCard)}
            {rides.map((item) => (
              <RideCard key={item.id} item={item} onView={setViewing} />
            ))}
          </section>
          <section aria-label="Departing">
            <h3>DEPARTING</h3>
            {(offers.data ?? [])
              .filter((o) => o.kind !== "carpool")
              .map(offerCard)}
            {user && (
              <>
                <p>Post a public destination offer.</p>
                <OfferForm />
              </>
            )}
          </section>
        </div>
        {!!requests.data?.length && (
          <section aria-label="Seat requests">
            <h3>SEAT REQUESTS</h3>
            {requests.data.map((r) => (
              <WideShortCard
                key={r.id}
                title={r.title}
                imageUrl={r.poster}
                meta={
                  r.status === "declined"
                    ? "Seat request declined"
                    : "Seat requested"
                }
                onOpen={() => setSelected(r)}
              />
            ))}
          </section>
        )}
        {(requests.isError || offers.isError) && (
          <p role="alert">Event rides could not load.</p>
        )}
        {!!accepted.length && (
          <section aria-label="Your rides">
            <h3>YOUR RIDES</h3>
            {accepted.map((p, i) => (
              <p className="md-verify__state" key={i}>
                {p.plans?.carpools.some((r) => r.role === "driver")
                  ? "DRIVING"
                  : "SEAT CONFIRMED"}{" "}
                · {p.event.title}
              </p>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
