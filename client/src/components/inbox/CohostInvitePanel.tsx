import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";

type Invite = { eventId: number; eventTitle: string; dateStart: string; venueName: string; status: string; invitedBy: string };
const when = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Accept or decline a cohost invite right in its Inbox thread (Dec 14). Nothing is
 * granted until the invited member says yes. Renders nothing if the invite isn't theirs.
 */
export default function CohostInvitePanel({ eventId }: { eventId: number }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const path = `/api/hub/workspace/cohost-invites/${eventId}`;
  const invite = useQuery<Invite>({
    queryKey: [path, user?.id], enabled: !!user, retry: false,
    queryFn: () => apiRequest("GET", path).then(r => r.json()),
  });
  const answer = useMutation({
    mutationFn: (choice: "accept" | "decline") => apiRequest("POST", `${path}/${choice}`, {}).then(r => r.json()),
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: [path] }),
      client.invalidateQueries({ queryKey: ["/api/hub/workspace"] }),
    ]),
  });
  if (!invite.isSuccess) return null;
  const data = invite.data;
  const start = Date.parse(data.dateStart);
  return <div className="inbox-exp-thread__panel inbox-exp-thread__panel--lineup">
    <div className="inbox-exp-thread__panel-copy inbox-exp-thread__panel-copy--actions">
      Cohost invite for {data.eventTitle} · {Number.isFinite(start) ? when.format(start) + " PT · " : ""}{data.venueName} · from {data.invitedBy}
    </div>
    {data.status === "pending" ? <div className="inbox-exp-thread__panel-actions">
      <button type="button" className="inbox-exp-thread__btn-approve" disabled={answer.isPending} onClick={() => answer.mutate("accept")}>
        Accept
      </button>
      <button type="button" className="inbox-exp-thread__btn-decline" disabled={answer.isPending} onClick={() => answer.mutate("decline")}>
        Decline
      </button>
    </div> : <p role="status">{data.status === "accepted" ? "You're a cohost. Host tools are in Hub, Work."
      : data.status === "declined" ? "You declined this invite." : "This invite was withdrawn."}</p>}
    {answer.isError && <p role="alert">{parseApiError(answer.error, "Couldn't save your answer. Try again.")}</p>}
  </div>;
}
