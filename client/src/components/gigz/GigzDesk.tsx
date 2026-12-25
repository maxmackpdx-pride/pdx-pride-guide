import { useEffect, useRef, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { gigDeskPath, gigStatus, type GigDeal, type GigTerms } from "@shared/gigAgreements";
import { workPath } from "@shared/workInbox";
import "./gigz.css";

export function useGigResponse() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ path, body }: { path: string; body: Record<string, unknown> }) =>
      (await apiRequest("POST", path, body)).json() as Promise<GigDeal>,
    onSettled: async () => {
      await Promise.all(
        [gigDeskPath, workPath, "/api/messages/sent", "/api/messages/unread-count"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
}

export function GigTermsFields({ terms, fee }: { terms?: GigTerms | null; fee?: string }) {
  return (
    <>
      <label>
        Fee and pay basis
        <input name="fee" required maxLength={80} placeholder="$350 flat" defaultValue={terms?.fee ?? fee} />
      </label>
      <label>
        Call time at the venue
        <input name="callTime" type="time" required defaultValue={terms?.callTime} />
      </label>
      <label>
        Date, role and shift details
        <textarea name="details" required maxLength={500} rows={3} defaultValue={terms?.details} />
      </label>
    </>
  );
}

function Terms({ title, value }: { title: string; value: GigTerms }) {
  return (
    <div className="gz-terms">
      <h3>{title}</h3>
      <p>
        Call at {value.callTime} · {value.fee}
      </p>
      <p>{value.details}</p>
    </div>
  );
}

function Agreement({ item: a }: { item: GigDeal }) {
  const { openSheet } = useInboxSheet();
  const update = useGigResponse();
  const node = useRef<HTMLDetailsElement>(null);
  const focus = window.history.state?.workFocus === "gig-" + a.id;
  useEffect(() => {
    if (focus && node.current) {
      node.current.open = true;
      node.current.querySelector("summary")?.focus({ preventScroll: true });
      node.current.scrollIntoView({ block: "nearest" });
    }
  }, [focus]);
  const mine = a.turn === a.role;
  const hiring = a.role === "hiring";
  const pending = a.pending;
  const revise = a.status === "BOOKED" && a.active && !pending && a.billing === "NONE";
  const propose = revise ? "revise" : pending ? "counter" : "offer";
  const send = (action: string, data: object = {}) =>
    update.mutate({ path: gigDeskPath + "/" + a.id, body: { action, ...data, version: a.version } });
  function form(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    send(propose, Object.fromEntries(new FormData(e.currentTarget)));
  }
  return (
    <details ref={node} className="v9-record" open={focus || undefined}>
      <summary>
        <strong>{a.title}</strong>
        <small>
          @{a.other} · {mine ? "Needs your answer" : a.turn ? "Waiting for a reply" : gigStatus[a.status]}
        </small>
      </summary>
      <div className="v9-content">
        <p>
          {hiring ? "Hiring" : "Talent"} · {gigStatus[a.status]}
        </p>
        <details>
          <summary>Original response</summary>
          <p>{[a.response.fee, a.response.availability].filter(Boolean).join(" · ")}</p>
          <p>{a.response.message}</p>
        </details>
        {a.active && <Terms title="Agreed terms" value={a.active} />}
        {pending && <Terms title={a.active ? "Proposed change" : "Private offer"} value={pending} />}
        {a.lastAction === "decline" && a.active && <p role="status">Original terms kept.</p>}
        {pending && a.active && <p>Your current agreement stands until both people agree.</p>}
        {a.billing !== "NONE" && (
          <p>
            {a.billing === "INVOICED"
              ? "Payment requested"
              : a.billing === "SENT"
                ? "Payment marked sent"
                : "Payment confirmed"}
          </p>
        )}
        <fieldset disabled={update.isPending}>
          {mine && a.billing === "NONE" && (
            <div className="v9-actions">
              {pending && (
                <button className="primary" type="button" onClick={() => send("accept")}>
                  {a.active ? "Agree to change" : "Accept offer"}
                </button>
              )}
              <button type="button" onClick={() => send("decline")}>
                {a.active ? "Keep current terms" : "Decline"}
              </button>
            </div>
          )}
          {(revise || (mine && a.billing === "NONE")) && (
            <details key={a.version}>
              <summary>{revise ? "Propose a change" : pending ? "Counteroffer" : "Make an offer"}</summary>
              <form onSubmit={form}>
                <GigTermsFields terms={pending ?? a.active} fee={a.response.fee} />
                <p>Only you and @{a.other} can see your terms. Sending means you agree to them.</p>
                <button className="primary">Send proposal</button>
              </form>
            </details>
          )}
          {a.turn && !mine && !a.active && (
            <button type="button" onClick={() => send("withdraw")}>
              Withdraw response
            </button>
          )}
          {a.status === "BOOKED" && !pending && (
            <details>
              <summary>Payment and close-out</summary>
              <p>Record payment status here. Money changes hands outside Zaylist.</p>
              {a.billing === "NONE" && !hiring && (
                <div className="v9-actions">
                  <button type="button" onClick={() => send("invoice")}>
                    Request payment
                  </button>
                  <button type="button" onClick={() => send("complete")}>
                    Complete without request
                  </button>
                </div>
              )}
              {a.billing === "INVOICED" && hiring && (
                <button type="button" onClick={() => send("sent")}>
                  Mark payment sent
                </button>
              )}
              {a.billing === "SENT" && !hiring && (
                <button type="button" onClick={() => send("received")}>
                  Confirm payment received
                </button>
              )}
            </details>
          )}
          <button
            type="button"
            onClick={(e) =>
              openSheet({ view: "inbox", account: "personal", threadId: a.threadId }, e.currentTarget)
            }
          >
            Open messages
          </button>
        </fieldset>
        {update.isPending && <p role="status">Saving…</p>}
        {update.isError && <p role="alert">{parseApiError(update.error, "Couldn’t update this agreement.")}</p>}
      </div>
    </details>
  );
}

export default function GigzDesk() {
  const { user } = useAuth();
  const list = useQuery<GigDeal[]>({
    queryKey: [gigDeskPath, user?.id],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const response = await fetch(gigDeskPath, { credentials: "include", signal, cache: "no-store" });
      if (!response.ok) throw new Error("Gigz is unavailable.");
      return (await response.json()).items;
    },
  });
  if (!user) return null;
  if (list.isError)
    return (
      <p role="alert">
        Couldn’t load Gigz.{" "}
        <button type="button" onClick={() => void list.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!list.data) return <p role="status">Checking applications…</p>;
  return (
    <section className="gz-desk">
      {!list.data.length && <p>Applications, quotes and private offers appear here.</p>}
      {(["hiring", "talent"] as const).map((role) => {
        const items = list.data.filter((item) => item.role === role);
        return (
          items.length > 0 && (
            <section key={role}>
              <h3>{role === "hiring" ? "Hiring" : "My work"}</h3>
              {items.map((item) => (
                <Agreement item={item} key={item.id} />
              ))}
            </section>
          )
        );
      })}
      <Link href="/b?drawer=gigz&intent=hiring" state={{ fromDrawer: true }} className="v9-back">
        Find work
      </Link>
      <Link href="/b?drawer=gigz" state={{ fromDrawer: true }} className="v9-back">
        Find talent
      </Link>
    </section>
  );
}
