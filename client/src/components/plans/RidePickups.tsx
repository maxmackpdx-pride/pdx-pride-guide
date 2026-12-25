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

export function usePickupChange(seat: RidePickup) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { action: "accept" | "keep" | "propose"; proposedAt?: number }) =>
      apiRequest("POST", pickupsPath + "/" + seat.id, { version: seat.version, ...body }),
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

function Pickup({ seat }: { seat: RidePickup }) {
  const change = usePickupChange(seat);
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
          <details>
            <summary>Propose a pickup change</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(new FormData(e.currentTarget).get("time"));
                const proposedAt = parsePacificDateTime(value);
                if (proposedAt === null) return;
                change.mutate({ action: "propose", proposedAt });
              }}
            >
              <label>
                New pickup · Pacific time
                <input type="datetime-local" name="time" required />
              </label>
              <button type="submit" disabled={change.isPending}>
                Send proposal
              </button>
            </form>
          </details>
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
        <Pickup key={seat.id} seat={seat} />
      ))}
    </section>
  );
}
