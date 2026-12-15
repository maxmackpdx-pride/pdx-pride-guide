import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatPacificDateTime } from "@/lib/countdown";
import { apiRequest, parseApiError } from "@/lib/queryClient";

type InviteStatus = "pending" | "accepted" | "declined" | "cancelled";
type Invite = {
  eventId: number;
  eventTitle: string;
  dateStart: string;
  venueName: string;
  status: InviteStatus;
  invitedBy: string;
};

const answers = {
  accepted: "You're a cohost. Host tools are in Hub, Work.",
  declined: "You declined this invite.",
  cancelled: "This invite was withdrawn.",
};

export default function CohostInvitePanel({ eventId, userId }: { eventId: number; userId: number }) {
  const client = useQueryClient();
  const path = `/api/hub/workspace/cohost-invites/${eventId}`;
  const key = [path, userId];
  const invite = useQuery<Invite>({
    queryKey: key,
    queryFn: () => apiRequest("GET", path).then(response => response.json()),
    refetchOnMount: "always",
    refetchInterval: query => query.state.data?.status === "pending" ? 5_000 : false,
    retry: false,
  });
  const answer = useMutation({
    mutationFn: (choice: "accept" | "decline"): Promise<{ status: InviteStatus }> =>
      apiRequest("POST", `${path}/${choice}`, {}).then(response => response.json()),
    onSuccess: data => {
      client.setQueryData<Invite>(key, current => current && { ...current, status: data.status });
      return Promise.all([
        client.invalidateQueries({ queryKey: ["/api/hub/workspace"] }),
        client.invalidateQueries({ queryKey: ["/api/events/mine/claimed"] }),
        client.invalidateQueries({ queryKey: ["/api/events", eventId, "hosts"] }),
      ]);
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });

  return (
    <section aria-label="Cohost invitation" className="inbox-exp-thread__panel inbox-exp-thread__panel--lineup">
      {invite.data ? (
        <>
          <div className="inbox-exp-thread__panel-copy inbox-exp-thread__panel-copy--actions">
            {[
              `Cohost invite for ${invite.data.eventTitle}`,
              formatPacificDateTime(invite.data.dateStart, {
                weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
              }),
              invite.data.venueName,
              `from ${invite.data.invitedBy}`,
            ].filter(Boolean).join(" · ")}
          </div>
          {invite.data.status === "pending" ? (
            <div className="inbox-exp-thread__panel-actions">
              <button type="button" className="inbox-exp-thread__btn-approve" disabled={answer.isPending} onClick={() => answer.mutate("accept")}>
                Accept
              </button>
              <button type="button" className="inbox-exp-thread__btn-decline" disabled={answer.isPending} onClick={() => answer.mutate("decline")}>
                Decline
              </button>
            </div>
          ) : (
            <p className="inbox-exp-thread__panel-copy" role="status">{answers[invite.data.status]}</p>
          )}
        </>
      ) : invite.isPending ? (
        <p className="inbox-exp-thread__panel-copy" role="status">Loading cohost invitation…</p>
      ) : null}
      {invite.isError && (
        <p className="inbox-exp-thread__panel-copy" role="alert">
          {parseApiError(invite.error, "Could not load the cohost invitation.")}{" "}
          <button className="inbox-exp-thread__cta" type="button" onClick={() => void invite.refetch()}>Retry</button>
        </p>
      )}
      {answer.isError && (
        <p className="inbox-exp-thread__panel-copy" role="alert">{parseApiError(answer.error, "Could not save your answer.")}</p>
      )}
    </section>
  );
}
