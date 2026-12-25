import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, ChevronRight, LockKeyhole, MapPin } from "lucide-react";
import { Link } from "wouter";
import { pickupsPath, type RidePickup } from "@shared/ridePickups";
import { pacificTodayDate } from "@shared/missedConnections";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { openPlan, usePlans } from "../plans/FriendPlans";
import { PickupProposal, useRidePickups } from "../plans/RidePickups";
import RideHome from "../ridez/RideHome";
import {
  confirmedPickup,
  routeLabels,
  rideAction,
  rideTime,
  type SeatOffer,
  type RideContext,
  type RideRequest,
} from "../ridez/seatModel";
import { GatheringLocation } from "../GatheringLocation";
import { RideHologram, RideSafety } from "./NightRideTools";
import "./RideSeat.css";

type Context = { event: RideContext; ride: SeatOffer };
const publicTime = (ride: SeatOffer, event: RideContext) =>
  ride.plan?.leaveBy ? rideTime(ride.plan.leaveBy, event.date) : null;

export function OfferList({
  event,
  rides,
  choose,
}: {
  event: RideContext;
  rides: SeatOffer[];
  choose: (ride: SeatOffer) => void;
}) {
  if (!rides.length) return null;
  return (
    <div className="rz-seat" data-ridez="U14">
      <h3>{event.title}</h3>
      <span className="rz-tag">{event.date} / Pacific time</span>
      {rides.map((ride) => {
        const { from, to } = routeLabels(event, ride);
        return (
          <button type="button" key={ride.id} className="rz-option" onClick={() => choose(ride)}>
            <span aria-hidden>{ride.driver.slice(0, 1)}</span>
            <span>
              <strong>{ride.mine ? "Your ride" : ride.driver}</strong>
              <small>
                {ride.declined
                  ? "Declined"
                  : ride.myRequest === 1
                    ? "Seat confirmed"
                    : ride.myRequest === 0
                      ? "Requested"
                      : ride.remaining > 0
                        ? ride.remaining + (ride.remaining === 1 ? " seat" : " seats")
                        : "Full"}
              </small>
            </span>
            <span>
              <strong>{publicTime(ride, event)}</strong>
              <small>
                {ride.plan?.estimatedArrivalAt ? "Est. arrival " + rideTime(ride.plan.estimatedArrivalAt, event.date) : from + " to " + to}
              </small>
            </span>
            <ChevronRight size={16} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

function Facts({ event, ride }: Context) {
  const { from, to } = routeLabels(event, ride);
  const when = publicTime(ride, event);
  return (
    <div className="rz-route">
      <div className="rz-fact">
        <span className="rz-tag">Pickup area</span>
        <strong>{from}</strong>
        {when}
      </div>
      <div className="rz-fact">
        <span className="rz-tag">Destination</span>
        <strong>{to}</strong>
        {ride.plan?.estimatedArrivalAt
          ? "Est. arrival " + rideTime(ride.plan.estimatedArrivalAt, event.date)
          : event.eventStartsAt && ride.plan?.kind === "carpool"
            ? "Show at " + rideTime(event.eventStartsAt, event.date)
            : null}
      </div>
    </div>
  );
}

function Confirmed({ ride, event, seat }: { ride: SeatOffer; event: RideContext; seat?: RidePickup }) {
  const { openSheet } = useInboxSheet();
  const plans = usePlans();
  const matches = plans.isError
    ? []
    : plans.data?.filter(
        (plan) =>
          !plan.invited &&
          plan.poll?.pick === event.eventId &&
          plan.poll.choices.some(
            (c) => c.eventId === event.eventId && c.show && pacificTodayDate(c.show.startsAt) === event.date,
          ),
      );
  const plan = matches?.length === 1 ? matches[0] : null;
  if (seat?.kind === "home") return <RideHome seatId={seat.id} />;
  // Legacy offers without a scheduled pickup only have the planning projection.
  const point = seat
    ? seat.meeting
    : ride.plan?.meetingDisclosure === "authorized-exact"
      ? ride.plan.meeting
      : null;
  return (
    <div
      className="rz-seat"
      data-ridez={seat?.decision === "accepted" ? "U20" : seat?.decision === "kept" ? "U58" : "U18"}
    >
      <span className="rz-tag">With {ride.driver} / Seat confirmed</span>
      <h3>{point || "Pickup confirmed"}</h3>
      <p>
        {event.title} · {event.date}
      </p>
      {seat ? (
        <>
          <div className="rz-time">
            <MapPin aria-hidden size={20} />
            <strong>Pickup</strong>
            {rideTime(seat.pickupAt, seat.day)}
          </div>
          <div className="rz-time">
            <Bell aria-hidden size={20} />
            <strong>Reminder</strong>
            {rideTime(seat.reminderAt, seat.day)}
          </div>
          {seat.proposedAt ? (
            <button
              className="rz-primary"
              type="button"
              onClick={(e) => openSheet({ view: "inbox", account: "personal" }, e.currentTarget)}
            >
              Review {ride.driver}’s change
            </button>
          ) : null}
        </>
      ) : (
        <Facts event={event} ride={ride} />
      )}
      {plan ? (
        <button
          type="button"
          className={seat?.proposedAt ? "" : "rz-primary"}
          onClick={() => openPlan(plan.id)}
        >
          View {plan.name}
        </button>
      ) : (
        <Link
          href="/b?drawer=hub&tab=schedule"
          className={seat?.proposedAt ? "" : "rz-primary"}
          state={{ fromDrawer: true }}
        >
          My schedule
        </Link>
      )}
    </div>
  );
}

type Operation = {
  path: string;
  method: "PUT" | "DELETE" | "POST";
  ticket?: string;
  body?: Record<string, unknown>;
  leave?: boolean;
};

export default function RideSeat({
  event,
  ride,
  base,
  back,
  later,
}: {
  event: RideContext;
  ride: SeatOffer;
  base: string;
  back: () => void;
  later: boolean;
}) {
  const [release, setRelease] = useState(false);
  const [remove, setRemove] = useState(false);
  const [review, setReview] = useState<RideRequest | null>(null);
  const [proposal, setProposal] = useState<RidePickup | null>(null);
  const { user } = useAuth();
  const { openSheet } = useInboxSheet();
  const client = useQueryClient();
  const pickups = useRidePickups();
  const current = confirmedPickup(pickups.data ?? [], event, ride);
  const seatGroup = ride.mine && ride.requests.filter((r) => r.accepted === 1);
  const confirmed = ride.myRequest === 1 && !ride.declined && !ride.mine;
  const waiting = ride.myRequest === 0 && !ride.declined && !ride.mine;
  const { from, to } = routeLabels(event, ride);
  const root = base + "/rides/" + ride.id;
  const request =
    review && ride.requests.find((r) => !r.accepted && r.id === review.id && r.ticket === review.ticket);
  const action = useMutation({
    mutationFn: ({ path, method, ticket, body }: Operation) =>
      apiRequest(method, rideAction(root + path, ticket), body),
    onSuccess: (_, operation) => {
      setReview(null);
      if (operation.leave) back();
    },
    onSettled: async () => {
      await Promise.all(
        [
          base,
          pickupsPath,
          "/api/events/mine/ride-requests",
          "/api/night/ride-waypoints",
          "/api/inbox/delivery",
        ].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
    gcTime: 0,
    retry: false,
  });
  const busy = action.isPending;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = panel.current?.closest<HTMLElement>(
      ".mobile-home__body,.md-scroll,.at-event-dialog,.fp-panel",
    );
    if (area && panel.current)
      area.scrollBy({
        top: panel.current.getBoundingClientRect().top - area.getBoundingClientRect().top - 12,
        behavior: "instant",
      });
  }, [review, remove, release, proposal, ride.myRequest]);
  const onBack = () => {
    setReview(null);
    setProposal(null);
    setRelease(false);
    setRemove(false);
    action.reset();
  };
  const warning = action.isError && (
    <p role="alert">{parseApiError(action.error, "This ride changed. Please try again.")}</p>
  );
  const backButton = (
    <button type="button" onClick={back} disabled={busy}>
      Back to offers
    </button>
  );
  const withdraw = () =>
    action.mutate({ method: "DELETE", path: "/requests/me", ticket: ride.ticket, leave: true });
  const cutoff = confirmed && current ? current.pickupAt : ride.plan?.leaveBy;
  const [, refreshClock] = useState(0);
  useEffect(() => {
    if (!cutoff || cutoff <= Date.now()) return;
    // Expire details on screen even when the next network response is delayed.
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const ms = cutoff - Date.now();
      if (ms <= 0) refreshClock(n => n + 1);
      else timer = setTimeout(tick, Math.min(ms, 2_147_483_647));
    };
    tick();
    return () => clearTimeout(timer);
  }, [cutoff]);
  const canRequest = event.open && ride.remaining > 0 && !ride.plan?.departed &&
    (!ride.plan?.leaveBy || ride.plan.leaveBy > Date.now());
  const gated = !!ride.plan?.leaveBy && !ride.plan.departed && ride.plan.kind !== "afterz";
  const activeSeat =
    !pickups.isError && pickups.isFetchedAfterMount && current && current.pickupAt > Date.now()
      ? current
      : undefined;

  if (ride.mine && review)
    return (
      <div className="rz-seat rz-sheet" data-ridez="RD1" ref={panel}>
        <span className="rz-tag">{ride.driver} / Driver</span>
        <h3>Seat request</h3>
        {request ? (
          <>
            <p>{request.username} requested a seat. Confirming shares the pickup point with this rider.</p>
            <div className="rz-fact">
              <strong>Passenger</strong>
              {request.username}
            </div>
            <div className="rz-fact">
              <strong>Pickup area</strong>
              {from}
              {publicTime(ride, event) && " at " + publicTime(ride, event)}
            </div>
            <div className="rz-fact">
              <strong>Destination</strong>
              {to}
              {event.eventStartsAt && ride.plan?.kind === "carpool"
                ? " · Show at " + rideTime(event.eventStartsAt, event.date)
                : null}
            </div>
            {!canRequest && (
              <p role="status">{ride.remaining > 0 ? "This offer has closed." : "This car is full."}</p>
            )}
            {warning}
            <button
              type="button"
              className="rz-primary"
              disabled={busy || !canRequest}
              onClick={() =>
                action.mutate({ method: "PUT", path: "/requests/" + request.id, ticket: request.ticket })
              }
            >
              Confirm seat
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                action.mutate({ method: "DELETE", path: "/requests/" + request.id, ticket: request.ticket })
              }
            >
              Decline request
            </button>
          </>
        ) : (
          <p role="status">This request is no longer available.</p>
        )}
        <button type="button" disabled={busy} onClick={onBack}>
          Back to ride
        </button>
      </div>
    );

  if (ride.mine && proposal) {
    const seat = ride.requests
      .map((r) => confirmedPickup(pickups.data ?? [], event, ride, r))
      .find((s) => s?.id === proposal.id && s.version === proposal.version);
    return (
      <div ref={panel}>
        {!pickups.isError && seat && !seat.proposedAt ? (
          <PickupProposal seat={seat} back={onBack} />
        ) : (
          <div className="rz-seat">
            <p role="status">This pickup changed. Check the latest details.</p>
            <button type="button" onClick={onBack}>
              Back to ride
            </button>
          </div>
        )}
      </div>
    );
  }
  if (confirmed && release)
    return (
      <div className="rz-seat rz-sheet" data-ridez="RD3" ref={panel}>
        <span className="rz-tag">{user?.username} / Confirmed seat</span>
        <h3>Leave this ride?</h3>
        <p>Releasing the seat removes this pickup. Your plans and show RSVP stay the same.</p>
        <div className="rz-fact">
          <strong>Ride with {ride.driver}</strong>
          {from} to {to}
        </div>
        <div className="rz-fact">
          <strong>Show</strong>
          {event.title}
          {event.eventStartsAt ? " at " + rideTime(event.eventStartsAt, event.date) : ""}
        </div>
        {warning}
        <button className="rz-primary" type="button" disabled={busy} onClick={withdraw}>
          Release seat
        </button>
        <button type="button" disabled={busy} onClick={onBack}>
          Keep my seat
        </button>
      </div>
    );
  if (ride.mine && remove)
    return (
      <div ref={panel} className="rz-seat">
        <h3>Remove your offer?</h3>
        <p>This cancels all seats in the ride. The event stays on your schedule.</p>
        {warning}
        <button
          type="button"
          disabled={busy}
          onClick={() => action.mutate({ method: "DELETE", path: "", ticket: ride.ticket, leave: true })}
        >
          Remove offer
        </button>
        <button type="button" disabled={busy} onClick={onBack}>
          Keep my offer
        </button>
      </div>
    );

  if (!ride.mine && !confirmed)
    return (
      <div
        className="rz-seat"
        ref={panel}
        data-ridez={waiting ? (later ? "U56" : "U16") : later ? "U55" : "U15"}
      >
        <span className="rz-tag">
          {from} / {to}
        </span>
        <h3>
          {waiting ? "Waiting for " : "Ride with "}
          {ride.driver}
        </h3>
        <Facts event={event} ride={ride} />
        {ride.declined ? (
          <p role="status">The driver declined your seat request.</p>
        ) : (
          <>
            <p className="rz-lock">
              <LockKeyhole aria-hidden size={16} />
              The exact pickup appears after approval.
            </p>
            {!canRequest && (
              <p role="status">{ride.remaining > 0 ? "This offer has closed." : "This car is full."}</p>
            )}
            {waiting ? (
              <div className="rz-actions">
                <button type="button" disabled={busy} onClick={withdraw}>
                  Withdraw
                </button>
                <button
                  className="rz-primary"
                  type="button"
                  onClick={(e) => openSheet({ view: "alerts", account: "personal" }, e.currentTarget)}
                >
                  Notifications
                </button>
              </div>
            ) : (
              canRequest && (
                <button
                  className="rz-primary"
                  type="button"
                  disabled={busy}
                  onClick={() => action.mutate({ method: "POST", path: "/requests", ticket: ride.ticket })}
                >
                  Request a seat
                </button>
              )
            )}
          </>
        )}
        {warning}
        {backButton}
      </div>
    );

  if (confirmed && ride.plan?.departed)
    return (
      <div className="rz-seat" ref={panel}>
        <p role="status">This ride has departed.</p>
        <RideSafety base={base} ride={ride.id} passenger />
        {backButton}
      </div>
    );

  if (confirmed && gated && !activeSeat)
    return (
      <div className="rz-seat" ref={panel}>
        <p role="status">{pickups.isPending ? "Checking your seat…" : "Pickup details unavailable."}</p>
        {/* The reminder expires at pickup, while an approved rider can still start a safety check. */}
        <RideSafety base={base} ride={ride.id} passenger />
        <button
          type="button"
          onClick={() =>
            void Promise.all([pickups.refetch(), client.invalidateQueries({ queryKey: [base] })])
          }
        >
          Try again
        </button>
        <button type="button" onClick={() => setRelease(true)}>
          Leave this ride
        </button>
        {backButton}
      </div>
    );

  const friends = !!(ride.plan && "friendsOnly" in ride.plan && ride.plan.friendsOnly);
  return (
    <div ref={panel} className="rz-seat">
      {confirmed ? (
        <>
          <Confirmed ride={ride} event={event} seat={activeSeat} />
          <button type="button" onClick={() => setRelease(true)}>
            Leave this ride
          </button>
        </>
      ) : (
        <>
          <span className="rz-tag">{ride.driver} / Driver</span>
          <h3>Your ride</h3>
          <Facts event={event} ride={ride} />
          {ride.plan?.meeting && <p>{ride.plan.meeting}</p>}
          <p>
            {ride.remaining} {ride.remaining === 1 ? "seat" : "seats"} left
          </p>
          {ride.requests.map((r) => {
            const seat = pickups.isError ? undefined : confirmedPickup(pickups.data ?? [], event, ride, r);
            return r.accepted ? (
              <div key={r.id} className="rz-fact">
                <strong>{r.username} · Confirmed</strong>
                {seat && (
                  <>
                    <p>Pickup at {rideTime(seat.pickupAt, event.date)}</p>
                    {seat.proposedAt ? (
                      <p>
                        Waiting for {r.username} to accept {rideTime(seat.proposedAt, event.date)}. The
                        current time stays in place.
                      </p>
                    ) : (
                      <button type="button" onClick={() => setProposal(seat)}>
                        Propose a pickup change
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <button type="button" key={r.id} className="rz-primary" onClick={() => setReview(r)}>
                Review request from {r.username}
              </button>
            );
          })}
          {!!seatGroup && seatGroup.length > 0 && pickups.isError && (
            <button type="button" onClick={() => void pickups.refetch()}>
              Retry pickups
            </button>
          )}
          {ride.plan && !ride.plan.departed && ride.faces.length >= 2 && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                action.mutate({
                  method: "POST",
                  path: "/depart",
                  ticket: ride.ticket,
                  body: { metTogether: true },
                })
              }
            >
              We’re together · start group ride
            </button>
          )}
          {ride.plan && ride.plan.kind !== "afterz" && !ride.plan.departed && !!ride.ticket && (
            <div className="rz-fact">
              <strong>{friends ? "Friends first" : "Open to eligible riders"}</strong>
              <p>Confirmed seats stay the same.</p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  action.mutate({
                    method: "PUT",
                    path: "/audience",
                    ticket: ride.ticket,
                    body: { friendsOnly: !friends },
                  })
                }
              >
                {friends ? "Open to everyone" : "Friends first"}
              </button>
            </div>
          )}
          <button type="button" disabled={busy} onClick={() => setRemove(true)}>
            Remove my offer
          </button>
        </>
      )}
      {warning}
      {ride.plan && <RideHologram plan={ride.plan} remaining={ride.remaining} faces={ride.faces} showCountdown={!activeSeat || !confirmed} />}
      {ride.plan && <RideSafety base={base} ride={ride.id} passenger={confirmed} />}
      {(confirmed || (!!seatGroup && seatGroup.length > 0)) && ride.plan?.kind !== "afterz" && (
        <GatheringLocation kind="ride" roomId={String(ride.id)} viewer="guest" />
      )}
      {backButton}
    </div>
  );
}
