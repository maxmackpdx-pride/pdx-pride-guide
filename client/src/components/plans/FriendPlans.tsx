import { CalendarPlus } from "lucide-react";
import { CatalogRow } from "@/components/catalog/CatalogRow";
import RidePickups from "@/components/plans/RidePickups";
import { planRideRoute } from "@/components/ridez/seatModel";
import { usePlacezClock } from "@/components/placez/usePlacezClock";
import PlanExpenses from "./PlanExpenses";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { ChevronRight, Check, X, UsersRound } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scrollLock";
import { eventPath } from "@shared/eventSlug";
import { pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import { friendPlansPath as path, type FriendPlan, type PlanFriend, type PlanShow } from "@shared/friendPlans";
import EventThumb from "@/components/events/EventThumb";
import "./FriendPlans.css";
import { DinnerSlot } from "./PlanDinner";

const ReturnToVenue = lazy(() => import("./ReturnToVenue"));
const PlanDinnerPicker = lazy(() => import("@/components/placez/PlanDinnerPicker"));
const EventPlanning = lazy(() => import("@/components/events/EventPlanning"));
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

type ShowPair = { date: string; start: number; shows: [number,number] };
type View = { id: string; gatheringId?: string; pair?: ShowPair };
export function openShowVote(date:string, start:number, shows:[number,number]) {
  window.dispatchEvent(new CustomEvent<View>(openEvent, { detail: { id:"pair",pair:{date,start,shows} } }));
}
function localStart(start:number) {
  const time = new Intl.DateTimeFormat("en-GB", {timeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(start);
  return pacificTodayDate(start)+"T"+time;
}
type Act = (id: string, payload: Record<string, unknown>) => void;
const openEvent = "zaylist:friend-plan";
export function openPlan(id: string, gatheringId?: string) {
  window.dispatchEvent(new CustomEvent<View>(openEvent, { detail: { id, gatheringId } }));
}

export function usePlans(enabled = true) {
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

export function AddPrivateStop({ gatheringId }: { gatheringId: string }) {
  return (
    <CatalogRow icon={CalendarPlus} title="Add a private stop" detail="Friends see only the time."
      aria-label="Add a private stop" onClick={() => openPlan("all", gatheringId)}/>
  );
}

function StartPlan({ act, pair }: { act: Act; pair?: ShowPair }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PlanFriend[]>([]);
  const [requestId] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState<{ name: string; startsAt: string; city: string }>();
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState("");
  const { user } = useAuth();
  const friends = useQuery({
    queryKey: [path, "friends", user?.id, query],
    enabled: !choosing,
    gcTime: 0,
    queryFn: () => get<PlanFriend[]>(path + "/friends?q=" + encodeURIComponent(query)),
  });
  const visible = [...selected, ...(friends.data || []).filter((f) => !selected.some((s) => s.id === f.id))];
  const invitees = selected.map((f) => f.id);
  if (choosing && draft) return (
    <NewPoll
      pair={pair}
      name={draft.name}
      url={path + "/shows?day=" + draft.startsAt.slice(0, 10)}
      people={selected}
      back={() => setChoosing(false)}
      send={(poll) => act("", { requestId, ...draft, invitees, poll })}
    />
  );
  return (
    <form
      data-plan="U69"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const data = {
          name: String(fields.get("name")).trim(),
          city: String(fields.get("city")).trim(),
          startsAt: String(fields.get("startsAt")),
        };
        if (!data.name || !data.city) return setError("Add a plan name and city.");
        if ((parsePacificDateTime(data.startsAt) ?? 0) <= Date.now()) return setError("Choose a future start time in Pacific time.");
        setError("");
        if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "invite") {
          act("", { requestId, ...data, invitees });
          return;
        }
        setDraft(data);
        setChoosing(true);
      }}
    >
      <p className="fp-k">Hub / Private plan</p>
      <h2>Plan with friends</h2>
      <label>
        Plan name
        <input name="name" required maxLength={64} placeholder="Saturday night" defaultValue={draft?.name} />
      </label>
      <label>
        Starts · Pacific time
        <input type="datetime-local" name="startsAt" required defaultValue={draft?.startsAt ?? (pair && localStart(pair.start))} min={pair && pair.date+"T00:00"} max={pair && pair.date+"T23:59"} />
      </label>
      <label>
        City
        <input name="city" required maxLength={64} defaultValue={draft?.city ?? "Portland, OR"} />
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
              disabled={!chosen && selected.length >= 50}
              onClick={() =>
                setSelected(chosen ? selected.filter((s) => s.id !== friend.id) : [...selected, friend])
              }
            >
              <span aria-hidden>{friend.name.slice(0, 1)}</span>
              {friend.name}
              {chosen && <Check size={16} aria-hidden />}
            </button>
          );
        })}
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="fp-cta" disabled={!selected.length}>{pair ? "Review both shows" : "Choose a show"}</button>
      {!pair && <button type="submit" value="invite" disabled={!selected.length}>Invite without a vote</button>}
    </form>
  );
}

function ShowArt({ show, banner = false }: { show: PlanShow; banner?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = failed === show.poster ? null : show.poster;
  return <span className={banner ? "fp-art fp-poster" : "fp-art"} aria-hidden
    onErrorCapture={() => setFailed(show.poster)}>
    <EventThumb src={src} day={show.day} />
    {!src && <strong>{show.title}</strong>}
  </span>;
}

function Show({ show }: { show: PlanShow }) {
  return (
    <>
      <ShowArt show={show} />
      <span>
        {show.title}
        <small>
          {show.venue} · {clock.format(show.startsAt).replace(" ","\u00a0")}
        </small>
      </span>
    </>
  );
}

function NewPoll({ name, url, people, back, send, pair, existing }: {
  existing?: boolean;
  pair?: ShowPair;
  name: string;
  url: string;
  people: PlanFriend[];
  back: () => void;
  send: (poll: { closesAt: string; events: number[] }) => void;
}) {
  const [events, setEvents] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const { user } = useAuth();
  const shows = useQuery({ queryKey: [url, user?.id], queryFn: () => get<PlanShow[]>(url), gcTime: 0, retry: 1 });
  const returnButton = <button type="button" onClick={back}>Back to the plan</button>;
  if (shows.isLoading) return <><p role="status">Looking for shows…</p>{returnButton}</>;
  if (shows.isError) return <><Retry retry={() => void shows.refetch()} />{returnButton}</>;
  const options = shows.data || [];
  if(pair){
    const picks=pair.shows.map(id=>options.find(show=>show.id===id));
    if(picks.some(pick=>!pick))return <><p role="alert">One of these shows is no longer available for this date. Choose another pair in Eventz.</p>{returnButton}</>;
    return <form data-plan="U8" onSubmit={e=>{
      e.preventDefault();
      send({closesAt:String(new FormData(e.currentTarget).get("deadline")),events:pair.shows});
    }}>
      <p className="fp-k">{name} / Group vote</p>
      <h2>Which show?</h2>
      {picks.map(show=><div key={show!.id} className="fp-choice"><Show show={show!}/></div>)}
      <p>{new Intl.ListFormat("en-US").format(people.map(p=>p.name))} {existing ? "are on this plan." : "can vote after joining."} Voting does not reserve tickets.</p>
      <label>Voting closes · Pacific time
        <input type="datetime-local" name="deadline" required max={localStart(Math.min(...picks.map(s=>s!.startsAt))-60000)}/>
      </label>
      <button type="submit" className="fp-cta">Send vote</button>{returnButton}
    </form>;
  }
  if (options.length < 2) return <><p>A poll needs at least two upcoming public shows for this date.</p>{returnButton}</>;
  const recipients = people.length > 3 ? "Your friends" : new Intl.ListFormat("en-US").format(people.map(p => p.name));
  const matches = options.filter(
    (show) =>
      events.includes(show.id) ||
      (show.title + " " + show.venue).toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <form
      data-plan="HP2"
      onSubmit={(e) => {
        e.preventDefault();
        send({ closesAt: String(new FormData(e.currentTarget).get("deadline")), events });
      }}
    >
      <p className="fp-k">{name} / Invitation</p>
      <h2>Pick a show</h2>
      {recipients && <p>{recipients} can vote after joining the plan.</p>}
      <label>
        Choose 2 to 10 shows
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
            disabled={!events.includes(show.id) && events.length >= 10}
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
        Send to the group
      </button>
      {returnButton}
    </form>
  );
}

function Ballot({ plan, poll, act }: { plan: FriendPlan; poll: NonNullable<FriendPlan["poll"]>; act: Act }) {
  const [selection, setSelection] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const { user } = useAuth();
  const client = useQueryClient();
  const counts = poll.choices.map((c) => c.votes ?? 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const joined = plan.members.filter(p => p.status === "joined").length;
  const winners = poll.choices.filter((c) => c.show && c.votes === Math.max(...counts));
  const choice = poll.closed ? (selection ?? (winners.length === 1 ? winners[0].eventId : null)) : selection;
  const show = poll.choices.find((c) => c.eventId === choice)?.show;
  if (!poll.closed && poll.myVote)
    return (
      <section className="fp-stack" data-plan="vote-receipt">
        <p className="fp-k">{plan.name} / Group vote</p>
        <h2>Vote recorded</h2>
        <div className="fp-receipt">
          <strong>{poll.choices.find((c) => c.eventId === poll.myVote)?.show?.title || "Show unavailable"}</strong>
          <p>Your vote is in. Voting closes {when.format(poll.closesAt)} PT.</p>
        </div>
        <h3>What happens next?</h3>
        <p>Any member can confirm the group pick. You can decide whether to go once someone confirms it.</p>
        <p className="fp-k">Your RSVP and ticket are separate</p>
        {checked && <p role="status">Voting is still open. Results will appear here when it closes.</p>}
        <button className="fp-cta" type="button" disabled={checking} onClick={async () => {
          setChecking(true);
          await client.invalidateQueries({ queryKey: [path, user?.id] });
          setChecking(false);
          setChecked(true);
        }}>
          {checking ? "Checking results…" : "View results at " + clock.format(poll.closesAt)}
        </button>
      </section>
    );
  return (
    <section className="fp-stack" data-plan={poll.closed ? "U12" : !selection ? "U10" : selection === poll.choices[0].eventId ? "U11" : "U53"}>
      <p className="fp-k">{plan.name} / {poll.closed ? "Poll closed" : "Vote by " + when.format(poll.closesAt) + " PT"}</p>
      <h2>{poll.closed ? (total > 1 && total === joined ? "All " + total + " votes are in" : "Vote results") : "Which show?"}</h2>
      <p>{when.format(plan.startsAt)} PT · {plan.city}</p>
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
            {c.show && <span className="fp-check" aria-hidden>{choice === c.eventId && <Check size={16} />}</span>}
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
        {poll.closed ? (show ? "Confirm " + show.title : "Choose a pick") : show ? "Submit vote" : "Choose one show"}
      </button>
    </section>
  );
}

function Details({ plan, userId, act, close }: { plan: FriendPlan; userId: number; act: Act; close: () => void }) {
  const { poll } = plan;
  const [editing, setEditing] = useState(false);
  const [dining, setDining] = useState(false);
  const [removedAt, setRemovedAt] = useState<number | "results" | null>(null);
  const [ridesAt, setRidesAt] = useState<number | null>(null);
  const client=useQueryClient();
  const mine = plan.creator.id === userId;
  const pick = poll?.choices.find((c) => c.eventId === poll.pick)?.show;
  const former = poll?.choices.find((c) => c.eventId === poll.previousPick)?.show;
  const who = plan.members.find((p) => p.id === poll?.confirmedBy);
  const ownReply = plan.members.find((p) => p.id === userId)?.attendance;
  const ridesOpen = !!pick && ridesAt === poll?.revision;
  const now = usePlacezClock();
  const planRoute = planRideRoute(plan, now);
  if (!plan.invited && !poll && mine && editing) {
    return <NewPoll
      name={plan.name}
      url={path + "/" + plan.id + "/shows"}
      people={plan.members.filter(p => p.id !== userId && p.status !== "declined")}
      back={() => setEditing(false)}
      send={(ballot) => act(plan.id, { action: "send", ...ballot })}
    />;
  }
  if (!plan.invited && mine && poll && !poll.pick && removedAt === poll.revision) {
    return <section className="fp-stack" data-plan="XUNDO">
      <p className="fp-k">{plan.creator.name} / Plan creator</p>
      <h2>Group pick removed</h2>
      <div className="fp-receipt">
        <strong>{plan.name}</strong>
        <p>The group has no confirmed show.</p>
      </div>
      <p>The ballot results are still available. Anyone in the plan can confirm a pick again.</p>
      <p>Individual answers are saved until each person replies.</p>
      <button className="fp-cta" type="button" onClick={() => setRemovedAt("results")}>Return to results</button>
    </section>;
  }
  const ballot = poll && !poll.pick && <Ballot plan={plan} poll={poll} act={act} key={String(poll.closed)} />;
  const stops: { at: number; content: ReactNode }[] = plan.privateStops.map((s) => ({
    at: s.at,
    content: s.label,
  }));
  if (plan.dinner) stops.push({ at: plan.dinner.startsAt, content: "Dinner at " + plan.dinner.name });
  if (pick)
    stops.push({
      at: pick.startsAt,
      content: (
        <a href={eventPath(pick.id, pick.title, pick.day, pacificTodayDate(pick.startsAt))}>
          {pick.title} · {pick.venue}
        </a>
      ),
    });
  const picker = dining && mine && !plan.invited;
  const dinner = <DinnerSlot plan={plan} mine={mine} open={() => setDining(true)} />;
  return <>
    {picker && <Suspense fallback={<p role="status">Opening Placez…</p>}>
      <PlanDinnerPicker plan={plan} onBack={() => setDining(false)} />
    </Suspense>}
    <div className="fp-stack" hidden={picker}>
      {!poll && <>
        <h2>{plan.name}</h2>
        <p>{when.format(plan.startsAt)} PT · {plan.city}</p>
      </>}
      {plan.invited ? (
        <>
          {!picker && dinner}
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
          {removedAt === "results" && ballot}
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
            <section className="fp-stack" data-plan={poll.needsAnswer ? "XMAYBE" :
              who?.id === userId ? "U13" : ownReply === "confirmed" ? "XYES" : "XSTAY"}>
              <p className="fp-k">{plan.name} / Group pick</p>
              <h2>{pick ? pick.title + " is in the plan" : "This show is unavailable"}</h2>
              {pick && <ShowArt show={pick} banner />}
              {pick && poll.needsAnswer ? (
                <div className="fp-stack fp-question">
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
                </div>
              ) : pick && who?.id === userId ? (
                <>
                  <h3>You confirmed {pick.title}.</h3>
                  {plan.members.some(m => m.status === "joined" && m.id !== userId) &&
                    <p>Everyone else gets a confirmation prompt. Admission is separate.</p>}
                </>
              ) : pick && (
                <p>You're {ownReply === "confirmed" ? "confirmed" : "marked Maybe"} for this plan. Admission is separate.</p>
              )}
              <p>{when.format(plan.startsAt)} PT · {plan.city}</p>
            </section>
          )}
          {removedAt !== "results" && ballot}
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
          {!picker && dinner}
          {!poll && (mine ? (
            <button type="button" className="fp-cta" onClick={() => setEditing(true)}>Choose a show</button>
          ) : <p>Once {plan.creator.name} adds shows, you can vote here.</p>)}
          <section className="fp-members">
            <h3>Friends</h3>
            {plan.members.map((m) => (
              <div key={m.id}>
                <span>
                  <strong>{m.name}</strong>
                  {m.id === userId && " · You"}
                  {m.id === plan.creator.id && " · Creator"}
                </span>
                <strong data-attendance={m.attendance}>{m.attendance ?? m.status}</strong>
              </div>
            ))}
          </section>
          {poll?.pick && <>
            {mine && <p>As creator, you can undo the group pick.</p>}
            {mine && <button type="button" onClick={() => {
              setRemovedAt(poll.revision + 1);
              act(plan.id, { action: "undo", revision: poll.revision });
            }}>Unconfirm pick</button>}
            {pick && <section className="fp-arrival" aria-label="Getting there" data-plan="arrival">
              <h3>Getting to {pick.title}</h3>
              {!ridesOpen && planRoute && <p data-plan="W046">
                {planRoute.origin} to {planRoute.destination}. Aim to arrive by <time style={{ whiteSpace: "nowrap" }}>{clock.format(planRoute.arriveBy)} PT</time>.
              </p>}
              {!ridesOpen && poll.myArrival==="own" && <p role="status">
                You’ll meet them there. No seat or pickup reminder. Your RSVP stays the same.
              </p>}
              {!ridesOpen && poll.myArrival==="ride" && <p>
                You already have a ride or request. Check it in Ridez before changing how you’ll get there.
              </p>}
              <button className="fp-ride" type="button" aria-expanded={ridesOpen} onClick={async()=>{
                if(ridesOpen)await client.invalidateQueries({queryKey:[path,userId]});
                setRidesAt(ridesOpen ? null : poll.revision);
              }}>
                {ridesOpen ? "Close Ridez" : "Find a ride"}
              </button>
              {!ridesOpen && poll.myArrival==="open" && <>
                <button className="fp-own" type="button" onClick={()=>act(plan.id,{
                  action:"meet-there",eventId:pick.id,startsAt:pick.startsAt,revision:poll.revision,
                })}>I’ll meet you there</button>
                <p>Only you can see this choice.</p>
              </>}
            </section>}
            {pick && ridesOpen && <Suspense fallback={<p role="status">Loading Ridez…</p>}>
              <EventPlanning eventId={pick.id} occurrenceDate={pacificTodayDate(pick.startsAt)}
                section="rides" initialIntent="need" planRoute={planRoute} />
            </Suspense>}
            {pick && !ridesOpen && <RidePickups eventId={pick.id} day={pacificTodayDate(pick.startsAt)} />}
          </>}
          <a className="fp-share" href={"/b?drawer=hub&tab=schedule&date=" + pacificTodayDate(plan.startsAt)}>My schedule</a>
          <PlanExpenses key={plan.id} plan={plan} />
          {pick?.venue && !picker && !ridesOpen && plan.members.some(m => m.id === userId && m.status === "joined") &&
            <Suspense fallback={null}>
              <ReturnToVenue key={[pick.id, pick.startsAt, pick.venue].join("/")} venue={pick.venue} viewer={userId} close={close} />
            </Suspense>}
        </>
      )}
    </div>
  </>;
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
      void client.invalidateQueries({ queryKey: ["/api/inbox/delivery"] });
      await client.invalidateQueries({ queryKey: [path, userId] });
      void client.invalidateQueries({ queryKey: [path, "prompts", userId] });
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
  // Reset only on plan or ballot transitions. Background reads keep the user's place.
  useLayoutEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [view.id, plan?.invited, plan?.poll?.revision, plan?.poll?.closed, plan?.poll?.myVote,
    plan?.poll?.needsAnswer, mutation.isError]);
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
  const pair=view.pair;
  const eligible=pair?rows.filter(p=>!p.invited && !p.poll && p.creator.id===userId && pacificTodayDate(p.startsAt)===pair.date && p.members.some(m=>m.id!==userId && m.status!=="declined")):[];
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
          <StartPlan act={act} pair={pair} />
        ) : plans.isError ? (
          <Retry retry={() => void plans.refetch()} />
        ) : plans.isLoading ? (
          <p role="status">Loading your plans…</p>
        ) : pair && view.id==="pair" ? (
          <>
            <p className="fp-k">Eventz / Group vote</p><h2>Choose a plan</h2>
            <p>Use a plan you started for {when.format(pair.start).split(", ").slice(0,2).join(", ")} with no poll yet, or invite friends to a new plan.</p>
            {eligible.map(p=><Row key={p.id} plan={p} select={()=>go({id:p.id,pair})}/>)}
            <button type="button" className="fp-cta" onClick={()=>go({id:"new",pair})}>Plan with friends</button>
          </>
        ) : pair && eligible.some(p=>p.id===view.id) && plan ? (
          <NewPoll existing name={plan.name} people={plan.members.filter(m=>m.id!==userId && m.status!=="declined")} pair={pair}
            url={path+"/"+plan.id+"/shows"} back={()=>go({id:"pair",pair})}
            send={data=>act(plan.id,{action:"send",...data})}/>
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
          <Details plan={plan} userId={userId} act={act} close={close} key={plan.id} />
        ) : (
          <p>This plan is no longer available.</p>
        )}
      </fieldset>
    </dialog>
  );
}

function SignedInPlans({ userId }: { userId: number }) {
  const linkedPlan = new URLSearchParams(useSearch()).get("plan");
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
  // After a return to the active place, camera and filter changes must not
  // reopen a dismissed plan whose link is still part of this visit.
  useEffect(() => {
    if (linkedPlan && /^(new|all|[a-f0-9-]{36})$/.test(linkedPlan)) setView({ id: linkedPlan });
  }, [linkedPlan]);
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
