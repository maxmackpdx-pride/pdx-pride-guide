import { useState } from "react";
import { pickupInput, rideTime } from "../ridez/seatModel";
import "../events/RideSeat.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { pickupReminderLead, pickupsPath, type RidePickup } from "@shared/ridePickups";
import { parsePacificDateTime } from "@shared/missedConnections";
import "./FriendPlans.css";

const zone = "America/Los_Angeles";
const when = new Intl.DateTimeFormat("en-US", {
  timeZone: zone,
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" });

export function useRidePickups() {
  const { user } = useAuth();
  return useQuery<RidePickup[]>({
    queryKey: [pickupsPath, user?.id],
    queryFn: async () => (await apiRequest("GET", pickupsPath)).json(),
    enabled: !!user,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 15000,
    retry: 1,
  });
}

export function usePickupChange(seat: RidePickup, onSaved?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { action: "accept" | "keep" | "propose" | "confirm-point"; proposedAt?: number }) =>
      apiRequest("POST", pickupsPath + "/" + seat.id, { version: seat.version, ...body }),
    // Close the driver editor before refreshing the seat. The new version replaces this form.
    onSuccess: onSaved,
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: [pickupsPath] }),
        client.invalidateQueries({ queryKey: ["/api/inbox/delivery"] }),
        client.invalidateQueries({
          queryKey: ["/api/events/" + seat.eventId + "/occurrences/" + seat.day + "/planning"],
        }),
      ]);
    },
  });
}

export function PickupProposal({ seat, back }: { seat: RidePickup; back: () => void }) {
  const { user } = useAuth();
  const [time, setTime] = useState(() => pickupInput(seat.pickupAt + 5 * 60000));
  const proposal = parsePacificDateTime(time);
  const change = usePickupChange(seat, back);
  if (!seat.driver || seat.proposedAt) return null;
  const valid = proposal !== null && proposal > Date.now() && proposal !== seat.pickupAt;
  return (
    <form
      className="rz-seat rz-sheet"
      data-ridez="RD2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || change.isPending) return;
        change.mutate({ action: "propose", proposedAt: proposal });
      }}
    >
      <span className="rz-tag">{user?.username} / Driver</span>
      <h3>{proposal === seat.pickupAt + 5 * 60000 ? "Leave five minutes later?" : "Change pickup time?"}</h3>
      <p>The current time stays in place until {seat.peer} accepts.</p>
      <div className="rz-fact">
        <strong>Current pickup</strong>
        {rideTime(seat.pickupAt, seat.day)}
      </div>
      <label className="rz-fact">
        <strong>Proposed pickup</strong>
        <input
          aria-label="Proposed pickup"
          type="datetime-local"
          required
          name="time"
          value={time}
          disabled={change.isPending}
          onChange={(e) => setTime(e.currentTarget.value)}
        />
        <span>Pacific time</span>
      </label>
      {valid ? (
        <div className="rz-fact">
          <strong>New reminder if accepted</strong>
          {rideTime(proposal - pickupReminderLead, seat.day)}
        </div>
      ) : (
        <p role="alert">Choose a different future pickup time.</p>
      )}
      {change.isError && (
        <p role="alert">{parseApiError(change.error, "Couldn’t send this change. Try again.")}</p>
      )}
      <button type="submit" className="rz-primary" disabled={!valid || change.isPending}>
        Send change
      </button>
      <button type="button" disabled={change.isPending} onClick={back}>
        Keep original time
      </button>
    </form>
  );
}

function Pickup({ seat }: { seat: RidePickup }) {
  const change = usePickupChange(seat);
  const [edit, setEdit] = useState(false);
  if (edit && seat.driver && !seat.proposedAt)
    return <PickupProposal seat={seat} back={() => setEdit(false)} />;
  return (
    <article className="fp-pickup">
      <p className="fp-k">
        {seat.driver ? "Picking up" : "Ride with"} @{seat.peer}
      </p>
      <h3>{seat.title}</h3>
      <p>
        {seat.decision === "kept"
          ? "Original pickup"
          : seat.decision === "accepted"
            ? "Updated pickup"
            : "Pickup"}{" "}
        · {when.format(seat.pickupAt)} PT
      </p>
      {!seat.driver && <p>Reminder · {clock.format(seat.reminderAt)} PT</p>}
      {seat.proposedAt ? (
        <>
          <strong>Proposed · {when.format(seat.proposedAt)} PT</strong>
          {seat.driver ? (
            <p>Waiting for your rider. The original time stays in place until they accept.</p>
          ) : (
            <>
              <p>Accepting moves your reminder to {clock.format(seat.proposedAt - pickupReminderLead)} PT.</p>
              <button
                type="button"
                className="fp-cta"
                disabled={change.isPending || seat.proposedAt <= Date.now()}
                onClick={() => change.mutate({ action: "accept" })}
              >
                Accept change
              </button>
              <button
                type="button"
                disabled={change.isPending}
                onClick={() => change.mutate({ action: "keep" })}
              >
                Keep original time
              </button>
            </>
          )}
        </>
      ) : (
        seat.driver && (
          <button type="button" onClick={() => setEdit(true)}>
            Propose a pickup change
          </button>
        )
      )}
      {change.isError && (
        <p role="alert">{parseApiError(change.error, "Couldn’t save your change. Try again.")}</p>
      )}
    </article>
  );
}

/** Ridez, event, schedule, Inbox and plan all read the same per-user accepted seat. */
export default function RidePickups({
  offerId,
  eventId,
  day,
  inbox = false,
}: {
  offerId?: number;
  eventId?: number;
  day?: string;
  inbox?: boolean;
}) {
  const { user } = useAuth();
  const seats = useRidePickups();
  if (!user) return null;
  if (seats.isError)
    return (
      <div className="fp">
        <button type="button" onClick={() => void seats.refetch()}>
          Retry pickups
        </button>
      </div>
    );
  const mine = seats.data?.filter(
    (s) =>
      (!offerId || s.offerId === offerId) &&
      (!eventId || s.eventId === eventId) &&
      (!day || s.day === day) &&
      (!inbox || s.proposedAt),
  );
  if (!mine?.length) return null;
  return (
    <section className="fp fp-pickups" aria-label="Confirmed pickups">
      {mine.map((seat) => (
        <Pickup key={seat.id + ":" + seat.version} seat={seat} />
      ))}
    </section>
  );
}
