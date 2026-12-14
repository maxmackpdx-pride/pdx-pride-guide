import { DoorLabel, PlanChips, useGuestConsent } from "@/components/afterz/AfterzPlan";
import { ArrivalAlerts } from "@/components/GatheringLocation";
import ReminderButton from "@/components/afterz/ReminderButton";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import {
  base,
  privateRead,
  type Gathering,
} from "@/components/afterz/AfterzInvitations";
import InvitePopup from "./InvitePopup";

type Details = Gathering & {
  night?: {
    capacity: number;
    poster: string | null;
    eventId: number;
    occurrence: string;
    sexPositive: number;
    nudityOk: number;
  };
  renewed?: boolean;
};

/**
 * The Afterz "You've been invited" pop-up face, rendered in the Afterz
 * drawer sheet in place of the room while the invite is still a decision
 * (guest / passed / pending / waitlisted / declined / revoked / accepted).
 * Hosts and accepted guests who open the room get GatheringRoom as before.
 * Every action is the room's own endpoint:
 *   I want to come -> POST /api/afterz/gatherings/:id/request {confirmed18}
 *   Pass           -> POST /api/afterz/gatherings/:id/leave {pass:true}
 *   Withdraw/Leave -> POST /api/afterz/gatherings/:id/leave {}
 *   Second please  -> POST /api/afterz/gatherings/:id/second {}
 *   Remind me      -> the gathering-specific reminder.
 */
export default function AfterzInviteFace({
  id,
  onOpenRoom,
  onChanged,
}: {
  id: string;
  onOpenRoom: () => void;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const path = base + "/" + encodeURIComponent(id);
  const room = useQuery<Details>({
    queryKey: [base, id, user?.id],
    queryFn: ({ signal }) => privateRead(path, signal),
    refetchInterval: 6_000,
    retry: false,
  });
  const consent = useGuestConsent(room.data?.guestProfile, user?.displayName || user?.username, room.data?.houseRules);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState("");

  if (room.isPending) return <p role="status">Opening invitation…</p>;
  if (room.isError || !room.data)
    return (
      <p role="alert">
        {room.error?.message || "Gathering unavailable."}{" "}
        <button onClick={() => void room.refetch()}>Retry</button>
      </p>
    );
  const details = room.data;
  const role = details.role;

  const act = async (suffix: string, payload: object) => {
    if (working) return;
    setWorking(true);
    setFailure("");
    try {
      await apiRequest("POST", path + suffix, payload);
      if (suffix === "/request" || suffix === "/leave") consent.reset();
      await Promise.all([
        client.invalidateQueries({ queryKey: [base] }),
        client.invalidateQueries({ queryKey: ["/api/afterz/nights"] }),
      ]);
      onChanged();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Could not save. Try again.");
      void room.refetch();
    }
    setWorking(false);
  };
  const closes = new Date(details.closesAt).toLocaleString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone: "America/Los_Angeles",
  });
  const fromLine = (
    <>
      Hosted by <strong>{details.hostName}</strong> · Closes {closes}
      <PlanChips plan={details.plan}/>
      {!details.plan?.door && details.neighborhood && <span>{details.neighborhood}</span>}
    </>
  );
  const notes = (
    <>
      {details.entryClosed && <p role="status">Entry is closed.</p>}
      {failure ? (
        <p className="inv-pop-error" role="alert">
          {failure.replace(/^\d+:\s*/, "")}
        </p>
      ) : null}

    </>
  );
  const remindButton = <ReminderButton id={id} reminded={!!details.reminded} className="inv-pop-btn"/>;

  if (role === "host") {
    return <button className="inv-pop-btn inv-pop-btn-primary" type="button" onClick={onOpenRoom}><DoorLabel role="host"/></button>;
  }
  if (role === "accepted") {
    return (
      <InvitePopup
        variant="afterz"
        kicker={<DoorLabel role="accepted"/>}
        title={details.title}
        imageUrl={details.night?.poster}
        fromLine={fromLine}
        hook="Meeting point is shared in the room."
      >
        {notes}
        <div className="inv-pop-actions">
          <button type="button" className="inv-pop-btn inv-pop-btn-primary" onClick={onOpenRoom}>
            Open the room
          </button>
        </div>
      </InvitePopup>
    );
  }
  if (role === "pending") {
    return (
      <InvitePopup variant="afterz" title={details.title} imageUrl={details.night?.poster} fromLine={fromLine} hook="Your request is waiting for the host.">
        {notes}
        {!details.entryClosed && <ArrivalAlerts/>}
        <div className="inv-pop-actions">
          {remindButton}
          <button type="button" className="inv-pop-btn inv-pop-btn-ghost" disabled={working} onClick={() => void act("/leave", {})}>
            Withdraw request
          </button>
        </div>
      </InvitePopup>
    );
  }
  if (role === "waitlisted") {
    return (
      <InvitePopup variant="afterz" title={details.title} imageUrl={details.night?.poster} fromLine={fromLine} hook="Room full. You are on the waitlist.">
        {notes}
        <div className="inv-pop-actions">
          <button
            type="button"
            className="inv-pop-btn inv-pop-btn-primary"
            disabled={working || details.renewed || details.entryClosed}
            onClick={() => void act("/second", {})}
          >
            {details.renewed ? "Second please sent" : "Second please"}
          </button>
          <button type="button" className="inv-pop-btn inv-pop-btn-ghost" disabled={working} onClick={() => void act("/leave", {})}>
            Leave waitlist
          </button>
        </div>
      </InvitePopup>
    );
  }
  if (role === "declined" || role === "revoked") {
    return (
      <InvitePopup variant="afterz" title={details.title} imageUrl={details.night?.poster} fromLine={fromLine}>
        {notes}
        <p className="inv-pop-note" role="status">
          {role === "declined"
            ? "The host declined your request."
            : "Your access to this gathering has ended."}
        </p>
      </InvitePopup>
    );
  }
  // guest or passed: the ask state, with the design's three Yes states in
  // reach — Remind me, I want to come, and (after the host says yes) You're in.
  return (
    <InvitePopup
      variant="afterz"
      title={details.title}
      imageUrl={details.night?.poster}
      fromLine={fromLine}
      hook="Meeting point shared once you're in."
    >
      {role === "passed" ? <p className="inv-pop-note">You passed on this one. You can still ask.</p> : null}
      {notes}
      {consent.fields}
      <div className="inv-pop-actions">
        <button
          type="button"
          className="inv-pop-btn inv-pop-btn-primary"
          disabled={!consent.valid || working || details.entryClosed}
          onClick={() => void act("/request", consent.payload)}
        >
          <DoorLabel role="guest"/>
        </button>
        {remindButton}
        {role === "guest" ? (
          <button type="button" className="inv-pop-btn inv-pop-btn-ghost" disabled={working} onClick={() => void act("/leave", { pass: true })}>
            Pass
          </button>
        ) : null}
      </div>
    </InvitePopup>
  );
}
