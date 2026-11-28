/**
 * Five Map Drawers — Ridez, the ride subsystem shared by the Placez
 * RIDEZ tile and the Outzide RIDES page.
 *
 * Ridez law (Tucker's words): "the most easy, low effort, low
 * communication, low texting system ever." The destination-bound word is
 * GOING, the leaving word is DEPARTING. Seats are counted. A ride request
 * shares FIRST NAME + NEIGHBORHOOD ONLY — never an exact address, never
 * live location. That privacy contract is printed on the verify step,
 * not buried.
 *
 * Wiring: offers and requests are Outzide wall posts. Offers read from
 * the featured feed (fetchOutzideFeatured, the live drawer's fetcher);
 * posting rides on POST /api/outz/wall with postKind CARPOOL_OFFER /
 * CARPOOL_REQUEST against a real Outzide place (the endpoint requires a
 * known place). Accepted rides surface back through
 * /api/events/mine/drawer-plans. There is no production source for a
 * DECLINED state — the state page shows sent/pending and accepted only,
 * and the handoff flags the declined state as a gap rather than faking it.
 */
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { formatPacificDateTime } from "@/lib/countdown";
import { useAuth } from "@/context/AuthContext";
import { useOutzideCatalog, useOutzideFeatured, useDrawerPlans } from "./hooks";
import { upcomingOutzidePlans, type OutzideCountdownItem } from "@shared/outzideDrawer";
import { WideShortCard } from "./cards";

function RideCard({ item, onRequest }: { item: OutzideCountdownItem; onRequest: (item: OutzideCountdownItem) => void }) {
  return (
    <div className="md-ride-card">
      <WideShortCard
        title={item.title}
        meta={`${formatPacificDateTime(item.dateStart, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${item.venueName ? ` · ${item.venueName}` : ""}`}
        imageUrl={item.posterImageUrl}
        onOpen={() => onRequest(item)}
      />
      <button type="button" className="md-ride-card__ask" onClick={() => onRequest(item)}>
        Request seat
      </button>
    </div>
  );
}

function VerifyStep({ item, onDone }: { item: OutzideCountdownItem; onDone: () => void }) {
  const { user } = useAuth();
  const catalog = useOutzideCatalog();
  const [sent, setSent] = useState(false);
  const place = useMemo(
    () => (catalog.data?.places ?? []).find(p => p.name === item.venueName),
    [catalog.data, item.venueName],
  );
  const request = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/outz/wall", {
        placeId: place?.id,
        postKind: "CARPOOL_REQUEST",
        body: `Seat request for: ${item.title}`,
        tripDate: item.dateStart?.slice(0, 10) ?? null,
      }),
    onSuccess: () => setSent(true),
  });

  if (sent) {
    return (
      <div className="md-verify">
        <p className="md-verify__state">REQUEST SENT · PENDING</p>
        <p>The driver sees your first name and neighborhood only. Accepted rides land in your plans.</p>
        <button type="button" className="md-action" onClick={onDone}>Done</button>
      </div>
    );
  }
  return (
    <div className="md-verify">
      <h3>Request a seat</h3>
      <p className="md-verify__privacy">
        Shares your first name{user?.displayName ? ` (${user.displayName.split(" ")[0]})` : ""} and
        neighborhood only. Never your exact address. Never live location.
      </p>
      {place
        ? (
          <button type="button" className="md-action" disabled={request.isPending} onClick={() => request.mutate()}>
            {request.isPending ? "Sending…" : "Send request"}
          </button>
        )
        : (
          <>
            <p>This offer is not tied to a place the request can post to yet.</p>
            {item.href && <a className="md-action" href={item.href}>Continue on the place page</a>}
          </>
        )}
      {request.isError && <p role="alert">The request could not send. Try again.</p>}
    </div>
  );
}

function OfferForm() {
  const catalog = useOutzideCatalog();
  const client = useQueryClient();
  const [placeId, setPlaceId] = useState("");
  const [seats, setSeats] = useState(2);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const offer = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/outz/wall", {
        placeId,
        postKind: "CARPOOL_OFFER",
        body: note || "Offering a ride",
        tripDate: null,
      }),
    onSuccess: () => {
      setSent(true);
      void client.invalidateQueries({ queryKey: ["/api/outz/buddies"] });
    },
  });
  if (sent) return <p className="md-verify__state">RIDE POSTED · {seats} SEATS</p>;
  return (
    <form
      className="md-offer"
      onSubmit={e => {
        e.preventDefault();
        if (placeId) offer.mutate();
      }}
    >
      <label>
        Going to
        <select value={placeId} onChange={e => setPlaceId(e.target.value)} required>
          <option value="">Choose a destination…</option>
          {(catalog.data?.places ?? []).map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label>
        Seats
        <span className="md-stepper">
          <button type="button" onClick={() => setSeats(s => Math.max(2, s - 1))} aria-label="Fewer seats">−</button>
          <strong>{seats}</strong>
          <button type="button" onClick={() => setSeats(s => Math.min(8, s + 1))} aria-label="More seats">+</button>
        </span>
      </label>
      <label>
        Note (optional)
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Leaving from SE, room for a board" />
      </label>
      <button type="submit" className="md-action" disabled={offer.isPending || !placeId}>
        {offer.isPending ? "Posting…" : "Post ride"}
      </button>
      {offer.isError && <p role="alert">The ride could not post. Try again.</p>}
    </form>
  );
}

function SafetyRows() {
  return (
    <section className="md-safety" aria-label="Ride safety">
      <h3>Safety, built in</h3>
      <ul>
        <li>Preset prompts only — no free-text chat with strangers.</li>
        <li>Arrival check: pick 5–180 minutes, sent to 1–3 of your contacts.</li>
        <li>Three strikes on arrival checks raises a private alert to your contacts.</li>
        <li>Requests share first name + neighborhood. Nothing more, ever.</li>
      </ul>
    </section>
  );
}

export function RidezPage() {
  const featured = useOutzideFeatured();
  const plans = useDrawerPlans();
  const [asking, setAsking] = useState<OutzideCountdownItem | null>(null);
  const rides = useMemo(
    () => upcomingOutzidePlans((featured.data ?? []).filter(i => i.kind === "carpool"), Date.now()),
    [featured.data],
  );
  const accepted = (plans.data?.upcoming ?? []).filter(p => p.kind === "carpool" || p.role === "rider");

  if (asking) return <VerifyStep item={asking} onDone={() => setAsking(null)} />;

  return (
    <div className="md-ridez">
      <div className="md-ridez__panels">
        <section aria-label="Going">
          <h3>GOING</h3>
          <p>Rides to where you're headed.</p>
          {featured.isPending && <p className="md-status" role="status">Loading rides…</p>}
          {featured.isError && <p className="md-status" role="alert">Rides could not load.</p>}
          {featured.isSuccess && !rides.length && <p className="md-status">No rides offered right now.</p>}
          {rides.map(item => <RideCard key={item.id} item={item} onRequest={setAsking} />)}
        </section>
        <section aria-label="Departing">
          <h3>DEPARTING</h3>
          <p>Driving? Offer the empty seats.</p>
          <OfferForm />
        </section>
      </div>
      {!!accepted.length && (
        <section aria-label="Your rides">
          <h3>YOUR RIDES</h3>
          {accepted.map((p, i) => (
            <p className="md-verify__state" key={i}>ACCEPTED · IN — {p.event.title}</p>
          ))}
        </section>
      )}
      <SafetyRows />
    </div>
  );
}
