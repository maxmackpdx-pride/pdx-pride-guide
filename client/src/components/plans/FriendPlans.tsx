import { CalendarPlus } from "lucide-react";
import { CatalogRow } from "@/components/catalog/CatalogRow";
import RidePickups from "@/components/plans/RidePickups";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { ChevronRight, Check, X, UsersRound } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scrollLock";
import { eventPath } from "@shared/eventSlug";
import { pacificTodayDate } from "@shared/missedConnections";
import { friendPlansPath as path, type FriendPlan, type PlanFriend, type PlanShow } from "@shared/friendPlans";
import EventThumb from "@/components/events/EventThumb";
import "./FriendPlans.css";

const timeZone = "America/Los_Angeles";
const when = new Intl.DateTimeFormat("en-US", {
  timeZone,
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const clock = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
const get = async <T,>(url: string): Promise<T> => (await apiRequest("GET", url)).json();

type View = { id: string; gatheringId?: string };
type Act = (id: string, payload: Record<string, unknown>) => void;
const openEvent = "zaylist:friend-plan";
function openPlan(id: string, gatheringId?: string) {
  window.dispatchEvent(new CustomEvent<View>(openEvent, { detail: { id, gatheringId } }));
}

function usePlans(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [path, user?.id],
    queryFn: () => get<FriendPlan[]>(path),
    enabled: enabled && !!user,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 15000,
    retry: 1,
  });
}

function status(plan: FriendPlan) {
  const poll = plan.poll;
  if (plan.invited) return "Join or decline";
  if (poll?.needsAnswer) return "Are you going?";
  if (poll?.pick) return poll.choices.find((c) => c.eventId === poll.pick)?.show?.title || "Pick unavailable";
  if (!poll) return when.format(plan.startsAt);
  if (poll.closed) return "View results";
  return poll.myVote ? "Vote recorded" : "Vote by " + when.format(poll.closesAt);
}
function Row({ plan, select }: { plan: FriendPlan; select: () => void }) {
  return (
    <button type="button" className="fp-row" onClick={select}>
      <span>
        {plan.name}
        <small>{status(plan)}</small>
      </span>
      <ChevronRight size={20} aria-hidden />
    </button>
  );
}
function Retry({ retry }: { retry: () => void }) {
  return (
    <p role="alert">
      Couldn’t load this right now.{" "}
      <button type="button" onClick={retry}>
        Retry
      </button>
    </p>
  );
}

export function PlanHub() {
  const plans = usePlans();
  return (
    <section className="fp fp-launch" aria-label="Friend plans">
      <button type="button" className="fp-cta" onClick={() => openPlan("new")}>
        <UsersRound size={18} /> Plan with friends
      </button>
      <button type="button" className="fp-row" onClick={() => openPlan("all")}>
        My plans <ChevronRight size={18} />
      </button>
      {plans.isLoading ? (
        <p role="status">Loading plans…</p>
      ) : plans.isError ? (
        <Retry retry={() => void plans.refetch()} />
      ) : (
        plans.data?.slice(0, 2).map((p) => <Row key={p.id} plan={p} select={() => openPlan(p.id)} />)
      )}
    </section>
  );
}

export function PlanInbox() {
  const { user } = useAuth();
  const plans = usePlans();
  const needs: FriendPlan[] = [],
    asks: FriendPlan[] = [],
    receipts: FriendPlan[] = [];
  for (const p of plans.data || []) {
    if (p.invited || p.poll?.needsAnswer || (p.poll && !p.poll.closed && !p.poll.myVote)) needs.push(p);
    else if (p.creator.id === user?.id && !p.poll?.pick) asks.push(p);
    else if (p.poll && !p.poll.pick) receipts.push(p);
  }
  if (plans.isError)
    return (
      <div className="fp">
        <Retry retry={() => void plans.refetch()} />
      </div>
    );
  return (
    <>
      {(
        [
          ["Needs your answer", needs],
          ["Your asks", asks],
          ["My votes", receipts],
        ] as const
      ).map(([title, rows]) =>
        rows.length ? (
          <section key={title} className="fp fp-launch">
            <h3>{title}</h3>
            {rows.map((p) => (
              <Row key={p.id} plan={p} select={() => openPlan(p.id)} />
            ))}
          </section>
        ) : null,
      )}
    </>
  );
}

export function AddPrivateStop({ gatheringId }: { gatheringId: string }) {
  return (
    <CatalogRow icon={CalendarPlus} title="Add a private stop" detail="Friends see only the time."
      aria-label="Add a private stop" onClick={() => openPlan("all", gatheringId)}/>
  );
}

function StartPlan({ act }: { act: Act }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PlanFriend[]>([]);
  const [requestId] = useState(() => crypto.randomUUID());
  const { user } = useAuth();
  const friends = useQuery({
    queryKey: [path, "friends", user?.id, query],
    gcTime: 0,
    queryFn: () => get<PlanFriend[]>(path + "/friends?q=" + encodeURIComponent(query)),
  });
  const visible = [...selected, ...(friends.data || []).filter((f) => !selected.some((s) => s.id === f.id))];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        act("", {
          requestId,
          name: fields.get("name"),
          city: fields.get("city"),
          startsAt: fields.get("startsAt"),
          invitees: selected.map((f) => f.id),
        });
      }}
    >
      <h2>Plan with friends</h2>
      <label>
        Plan name
        <input name="name" required maxLength={64} placeholder="Saturday night" />
      </label>
      <label>
        Starts · Pacific time
        <input type="datetime-local" name="startsAt" required />
      </label>
      <label>
        City
        <input name="city" required maxLength={64} defaultValue="Portland, OR" />
      </label>
      <label>
        Invite friends
        <input
          type="search"
          maxLength={64}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a friend"
        />
      </label>
      {friends.isLoading ? (
        <p role="status">Finding friends…</p>
      ) : friends.isError ? (
        <Retry retry={() => void friends.refetch()} />
      ) : !visible.length ? (
        <p>No matches. You can invite people who follow you back.</p>
      ) : null}
      <div className="fp-friends">
        {visible.map((friend) => {
          const chosen = selected.some((s) => s.id === friend.id);
          return (
            <button
              key={friend.id}
              type="button"
              aria-pressed={chosen}
              onClick={() =>
                setSelected(chosen ? selected.filter((s) => s.id !== friend.id) : [...selected, friend])
              }
            >
              {chosen && <Check size={16} />}
              {friend.name}
            </button>
          );
        })}
      </div>
      <button className="fp-cta" disabled={!selected.length}>
        Create and invite
      </button>
    </form>
  );
}

function Show({ show }: { show: PlanShow }) {
  return (
    <>
      <EventThumb src={show.poster} day={show.day} />
      <span>
        {show.title}
        <small>
          {show.venue} · {clock.format(show.startsAt)}
        </small>
      </span>
    </>
  );
}

function NewPoll({ plan, act }: { plan: FriendPlan; act: Act }) {
  const [events, setEvents] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const url = path + "/" + plan.id + "/shows";
  const shows = useQuery({ queryKey: [url], queryFn: () => get<PlanShow[]>(url), gcTime: 0, retry: 1 });
  if (shows.isLoading) return <p role="status">Looking for shows…</p>;
  if (shows.isError) return <Retry retry={() => void shows.refetch()} />;
  const options = shows.data || [];
  if (options.length < 2) return <p>A poll needs at least two upcoming public shows for this date.</p>;
  const matches = options.filter(
    (show) =>
      events.includes(show.id) ||
      (show.title + " " + show.venue).toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        act(plan.id, { action: "send", closesAt: new FormData(e.currentTarget).get("deadline"), events });
      }}
    >
      <h3>Which show?</h3>
      <label>
        Choose at least two shows
        <input
          type="search"
          placeholder="Search shows or venues"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="fp-shows">
        {!matches.length && <p>No matches for this date.</p>}
        {matches.map((show) => (
          <button
            key={show.id}
            type="button"
            className="fp-choice"
            aria-pressed={events.includes(show.id)}
            onClick={() =>
              setEvents(events.includes(show.id) ? events.filter((id) => id !== show.id) : [...events, show.id])
            }
          >
            <Show show={show} />
            {events.includes(show.id) && <Check size={20} />}
          </button>
        ))}
      </div>
      <label>
        Voting closes · Pacific time
        <input type="datetime-local" name="deadline" required />
      </label>
      <button className="fp-cta" disabled={events.length < 2}>
        Send poll
      </button>
    </form>
  );
}

function Ballot({ plan, poll, act }: { plan: FriendPlan; poll: NonNullable<FriendPlan["poll"]>; act: Act }) {
  const [selection, setSelection] = useState<number | null>(null);
  const counts = poll.choices.map((c) => c.votes ?? 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const winners = poll.choices.filter((c) => c.show && c.votes === Math.max(...counts));
  const choice = poll.closed ? (selection ?? (winners.length === 1 ? winners[0].eventId : null)) : selection;
  const show = poll.choices.find((c) => c.eventId === choice)?.show;
  if (!poll.closed && poll.myVote)
    return (
      <section className="fp-stack">
        <h3>Vote recorded</h3>
        <p>{poll.choices.find((c) => c.eventId === poll.myVote)?.show?.title || "Show unavailable"}</p>
        <p>
          Results open {when.format(poll.closesAt)}. Any member can confirm the group pick. Your attendance and
          ticket stay separate.
        </p>
      </section>
    );
  return (
    <section className="fp-stack">
      <p className="fp-k">{poll.closed ? "Poll closed" : "Vote by " + when.format(poll.closesAt)}</p>
      <h3>{poll.closed ? "Vote results" : "Which show?"}</h3>
      {poll.closed && (
        <div className="fp-counts">
          <span>
            <b>{total}</b>
            {total === 1 ? "vote" : "votes"}
          </span>
          {poll.choices.map((c) => (
            <span key={c.eventId}>
              <b>{c.votes}</b>
              {c.show?.title || "Unavailable"}
            </span>
          ))}
        </div>
      )}
      <div className="fp-grid">
        {poll.choices.map((c) => (
          <button
            type="button"
            className="fp-choice"
            key={c.eventId}
            aria-pressed={choice === c.eventId}
            disabled={!c.show || c.show.startsAt <= Date.now()}
            onClick={() => setSelection(c.eventId)}
          >
            {c.show ? <Show show={c.show} /> : "Show unavailable"}
          </button>
        ))}
      </div>
      <p>
        {poll.closed
          ? "Any plan member can confirm the pick. Only the plan creator can undo it."
          : "Voting leaves your RSVP and ticket up to you."}
      </p>
      <button
        type="button"
        className="fp-cta"
        disabled={!show || show.startsAt <= Date.now()}
        onClick={() =>
          act(
            plan.id,
            poll.closed
              ? { action: "confirm", eventId: choice, revision: poll.revision }
              : { action: "vote", eventId: choice },
          )
        }
      >
        {poll.closed ? (show ? "Confirm " + show.title : "Choose a pick") : "Submit vote"}
      </button>
    </section>
  );
}

function Details({ plan, userId, act }: { plan: FriendPlan; userId: number; act: Act }) {
  const { poll } = plan;
  const [editing, setEditing] = useState(false);
  const mine = plan.creator.id === userId;
  const pick = poll?.choices.find((c) => c.eventId === poll.pick)?.show;
  const former = poll?.choices.find((c) => c.eventId === poll.previousPick)?.show;
  const who = plan.members.find((p) => p.id === poll?.confirmedBy);
  const stops: { at: number; content: ReactNode }[] = plan.privateStops.map((s) => ({
    at: s.at,
    content: s.label,
  }));
  if (pick)
    stops.push({
      at: pick.startsAt,
      content: (
        <a href={eventPath(pick.id, pick.title, pick.day, pacificTodayDate(pick.startsAt))}>
          {pick.title} · {pick.venue}
        </a>
      ),
    });
  return (
    <div className="fp-stack">
      <h2>{plan.name}</h2>
      <p>
        {when.format(plan.startsAt)} PT · {plan.city}
      </p>
      {plan.invited ? (
        <>
          <p>{plan.creator.name} invited you to a private plan. Joining lets the others see your name.</p>
          <button type="button" className="fp-cta" onClick={() => act(plan.id, { action: "join" })}>
            Join plan
          </button>
          <button type="button" onClick={() => act(plan.id, { action: "decline" })}>
            Decline
          </button>
        </>
      ) : (
        <>
          {poll && !poll.pick && former && (
            <section className="fp-stack">
              <p className="fp-k">Group pick removed</p>
              {poll.needsAnswer ? <>
                <h3>Are you still going to {former.title}?</h3>
                <p>Your previous answer stays until you change it. Your ticket and Eventz RSVP stay separate.</p>
                <button type="button" className="fp-cta" onClick={() => act(plan.id, { action: "answer", going: true, revision: poll.revision })}>Yes, I’m going</button>
                <button type="button" onClick={() => act(plan.id, { action: "answer", going: false, revision: poll.revision })}>Mark me maybe</button>
              </> : <p>Individual replies below are for {former.title}. The group can choose again.</p>}
            </section>
          )}
          {poll?.pick && (
            <>
              {pick && poll.needsAnswer ? (
                <>
                  <p className="fp-k">You are maybe</p>
                  <h3>Are you going to {pick.title}?</h3>
                  <p>
                    {who ? who.name + " confirmed the pick." : "The group pick is in."} Your answer changes only
                    your plans. Admission is separate.
                  </p>
                  <button
                    type="button"
                    className="fp-cta"
                    onClick={() => act(plan.id, { action: "answer", going: true, revision: poll.revision })}
                  >
                    Yes, I’m going
                  </button>
                  <button
                    type="button"
                    onClick={() => act(plan.id, { action: "answer", going: false, revision: poll.revision })}
                  >
                    Stay maybe
                  </button>
                </>
              ) : (
                <h3>{pick ? pick.title + " is in the plan" : "This show is unavailable"}</h3>
              )}
            </>
          )}
          {poll && !poll.pick && <Ballot plan={plan} poll={poll} act={act} key={String(poll.closed)} />}
          {stops.length > 0 && (
            <div className="fp-times">
              {stops
                .sort((a, b) => a.at - b.at)
                .map((s, i) => (
                  <div key={i}>
                    <time>{clock.format(s.at)}</time>
                    <strong>{s.content}</strong>
                  </div>
                ))}
            </div>
          )}
          {!poll &&
            (mine ? (
              editing ? (
                <NewPoll act={act} plan={plan} />
              ) : (
                <button type="button" className="fp-cta" onClick={() => setEditing(true)}>
                  Choose a show
                </button>
              )
            ) : (
              <p>Once {plan.creator.name} adds shows, you can vote here.</p>
            ))}
          {pick && <RidePickups eventId={pick.id} day={pacificTodayDate(pick.startsAt)} />}
          <section className="fp-members">
            <h3>Friends</h3>
            {plan.members.map((m) => (
              <div key={m.id}>
                <span>
                  {m.name}
                  {m.id === userId && " · You"}
                  {m.id === plan.creator.id && " · Creator"}
                </span>
                <strong>{m.attendance ?? m.status}</strong>
              </div>
            ))}
          </section>
          {poll?.pick && mine && (
            <button type="button" onClick={() => act(plan.id, { action: "undo", revision: poll.revision })}>
              Unconfirm pick
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Reader({
  view,
  go,
  close,
  userId,
}: {
  view: View;
  go: (view: View) => void;
  close: () => void;
  userId: number;
}) {
  const plans = usePlans();
  const dialog = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const [feedback, setFeedback] = useState("");
  const plan = plans.data?.find((p) => p.id === view.id);
  const mutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }): Promise<{ id: string }> =>
      (await apiRequest("POST", id ? path + "/" + id : path, body)).json(),
    onSuccess: async (result, { body }) => {
      await client.invalidateQueries({ queryKey: [path, userId] });
      void client.invalidateQueries({ queryKey: [path, "prompts", userId] });
      if (body.action === "undo")
        setFeedback("Individual answers saved. Anyone in the plan can confirm a pick again.");
      if (body.action === "share") setFeedback("Your friends see only the time and “Private stop”.");
      if (body.action === "decline") go({ id: "all" });
      else go({ id: result.id });
    },
    onError: () => void plans.refetch(),
  });
  const act: Act = (id, body) => {
    setFeedback("");
    mutation.mutate({ id, body });
  };
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    lockBodyScroll();
    return () => {
      node.close();
      unlockBodyScroll();
    };
  }, []);
  useEffect(() => {
    const deadline = plan?.poll?.closesAt;
    if (!deadline || plan?.poll?.closed) return;
    const ms = deadline - Date.now();
    if (ms > 2147483000) return;
    const timer = window.setTimeout(
      () => void client.invalidateQueries({ queryKey: [path, userId] }),
      Math.max(ms + 100, 1000),
    );
    return () => window.clearTimeout(timer);
  }, [client, userId, plan?.poll?.closesAt, plan?.poll?.closed]);
  const rows = (plans.data || []).filter((p) => !view.gatheringId || !p.invited);
  return (
    <dialog className="fp fp-panel" ref={dialog} aria-label="Plan with friends" onCancel={close}>
      <header>
        <button
          type="button"
          disabled={mutation.isPending}
          onClick={() => {
            mutation.reset();
            setFeedback("");
            go({ id: "all" });
          }}
        >
          My plans
        </button>
        <button type="button" aria-label="Close plans" onClick={close}>
          <X size={20} />
        </button>
      </header>
      <fieldset disabled={mutation.isPending}>
        {mutation.isError && (
          <p role="alert">{parseApiError(mutation.error, "Couldn’t save. Please try again.")}</p>
        )}
        {feedback && <p role="status">{feedback}</p>}
        {view.id === "new" ? (
          <StartPlan act={act} />
        ) : plans.isError ? (
          <Retry retry={() => void plans.refetch()} />
        ) : plans.isLoading ? (
          <p role="status">Loading your plans…</p>
        ) : view.id === "all" ? (
          <>
            {view.gatheringId ? (
              <>
                <h2>Add a private stop</h2>
                <p>Choose a plan. Your friends will see only the time and “Private stop”.</p>
              </>
            ) : (
              <button type="button" className="fp-cta" onClick={() => go({ id: "new" })}>
                Plan with friends
              </button>
            )}
            {!rows.length && (
              <p>
                {view.gatheringId
                  ? "Create or join a plan in Hub first."
                  : "Create or join a plan to see it here."}
              </p>
            )}
            {rows.map((p) => (
              <Row
                plan={p}
                key={p.id}
                select={() =>
                  view.gatheringId
                    ? act(p.id, { action: "share", gatheringId: view.gatheringId })
                    : go({ id: p.id })
                }
              />
            ))}
          </>
        ) : plan ? (
          <Details plan={plan} userId={userId} act={act} key={plan.id} />
        ) : (
          <p>This plan is no longer available.</p>
        )}
      </fieldset>
    </dialog>
  );
}

function SignedInPlans({ userId }: { userId: number }) {
  const search = useSearch();
  const [view, setView] = useState<View | null>(null);
  const dismissed = useRef(new Set<string>());
  const prompts = useQuery({
    queryKey: [path, "prompts", userId],
    queryFn: () => get<{ id: string; revision: number }[]>(path + "/prompts"),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30000,
    retry: 1,
  });
  useEffect(() => {
    const open = (event: Event) => setView((event as CustomEvent<View>).detail);
    window.addEventListener(openEvent, open);
    return () => window.removeEventListener(openEvent, open);
  }, []);
  useEffect(() => {
    const id = new URLSearchParams(search).get("plan");
    if (id && /^(new|all|[a-f0-9-]{36})$/.test(id)) setView({ id });
  }, [search]);
  useEffect(() => {
    if (
      view ||
      prompts.isError ||
      document.hidden ||
      document.querySelector('dialog[open], .inv-host, [aria-modal="true"]')
    )
      return;
    const prompt = prompts.data?.find((p) => !dismissed.current.has(p.id + ":" + p.revision));
    if (prompt) setView({ id: prompt.id });
  }, [view, prompts.data, prompts.dataUpdatedAt, prompts.isError]);
  if (!view) return null;
  return (
    <Reader
      userId={userId}
      view={view}
      go={setView}
      close={() => {
        const prompt = prompts.data?.find((p) => p.id === view.id);
        if (prompt) dismissed.current.add(view.id + ":" + prompt.revision);
        setView(null);
      }}
    />
  );
}
export default function FriendPlanHost() {
  const { user } = useAuth();
  return user ? <SignedInPlans userId={user.id} key={user.id} /> : null;
}
