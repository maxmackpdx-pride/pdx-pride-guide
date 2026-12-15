import { lazy, Suspense, useState } from "react";
import type { Business } from "@/pages/Directory";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { eventCohostInvitesPath } from "@shared/cohostInvite";
import { outzPlaceHref, type OutzPlace } from "@shared/outz";
import { pacificCalendarDate } from "@shared/missedConnections";
import type { OutzForecastDay } from "@shared/outzDetails";
import AuthModal from "@/components/AuthModal";
import "./buddy-hosting.css";

type Outing = {
  id: number;
  title: string;
  venueName: string;
  dateStart: string;
  poster: string | null;
  place: string;
};
const EventPlanning = lazy(() => import("../events/EventPlanning"));
const PlaceDetails = lazy(() => import("@/components/PlaceModal"));
function OperatorVenue({
  id,
  name,
  onRequireAuth,
}: {
  id: number;
  name: string;
  onRequireAuth: () => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const detail = useQuery<Business>({
    queryKey: ["/api/directory", id, "outdoor-operator", user?.id],
    enabled: open,
    queryFn: () => read("/api/directory/" + id),
  });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Venue details · {name}
      </button>
      {open && detail.isPending && <p role="status">Loading venue details…</p>}
      {open && detail.isError && (
        <p role="status">
          Venue details are unavailable.{" "}
          <button onClick={() => void detail.refetch()}>Retry</button>
        </p>
      )}
      {open && detail.data && (
        <Suspense fallback={<p role="status">Opening venue…</p>}>
          <PlaceDetails
            place={detail.data}
            onClose={() => setOpen(false)}
            onRequireAuth={onRequireAuth}
          />
        </Suspense>
      )}
    </>
  );
}
const events = "/api/outz/buddies";
function read<T>(url: string) {
  return apiRequest("GET", url).then((r) => r.json() as Promise<T>);
}
export function UpcomingOutdoorEvents({ place, rides = false }: { place?: string; rides?: boolean }) {
  const [selected, setSelected] = useState("");
  const { user } = useAuth();
  const personal = !place && !!user;
  const url =
    "/api/outz/upcoming" +
    (place ? "?place=" + encodeURIComponent(place) : personal ? "?mine=1" : "");
  const list = useQuery<Outing[]>({
    queryKey: ["/api/outz/upcoming", place ?? null, personal ? user?.id : null],
    queryFn: () => read(url),
    staleTime: 15_000,
  });
  if (list.isPending) return <p role="status">Loading outings…</p>;
  if (list.isError)
    return (
      <button onClick={() => void list.refetch()}>
        Retry upcoming outings
      </button>
    );
  if (!list.data.length)
    return (
      <p>
        {personal
          ? "No upcoming events at destinations you follow or events you’ve marked Interested or Going."
          : "No upcoming events" + (place ? " here" : "") + "."}
      </p>
    );
  if (rides) {
    const occurrenceKey = (outing: Outing) => outing.id + "/" + outing.dateStart;
    const outing = list.data.find(item => occurrenceKey(item) === selected) ?? list.data[0];
    return <>
      {list.data.length > 1 ? <label>Outing
        <select value={occurrenceKey(outing)} onChange={e => setSelected(e.target.value)}>
          {list.data.map(item => <option key={occurrenceKey(item)} value={occurrenceKey(item)}>
            {item.title} · {pacificCalendarDate(item.dateStart)}
          </option>)}
        </select>
      </label> : <h3>{outing.title} · {pacificCalendarDate(outing.dateStart)}</h3>}
      <Suspense fallback={<p role="status">Loading carpools…</p>}>
        <EventPlanning eventId={outing.id} occurrenceDate={outing.dateStart} section="rides"/>
      </Suspense>
    </>;
  }
  return (
    <div className="buddy-upcoming">
      {list.data.map((e) => (
        <Link
          href={
            "/events/" +
            e.id +
            "?date=" +
            encodeURIComponent(pacificCalendarDate(e.dateStart) ?? "")
          }
          key={e.id + "/" + e.dateStart}
        >
          {e.poster && <img loading="lazy" src={e.poster} alt="" />}
          <span>
            <small>
              {pacificCalendarDate(e.dateStart)} · {e.venueName}
            </small>
            <strong>{e.title}</strong>
          </span>
        </Link>
      ))}
    </div>
  );
}
export default function BuddyHosting({
  place,
  onIntent,
}: {
  place: OutzPlace;
  onIntent: (intent: "missed" | "buddy") => void;
}) {
  const { user } = useAuth(),
    [auth, setAuth] = useState(false),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [duplicate, setDuplicate] = useState<Outing[]>([]),
    [key, setKey] = useState(() => crypto.randomUUID());
  const cache = useQueryClient(),
    operator = useQuery<{ id: number; name: string } | null>({
      queryKey: [events, "operator", place.id],
      queryFn: () => read(events + "/operator/" + encodeURIComponent(place.id)),
    });
  return (
    <section className="buddy-hosting">
      <div className="buddy-actions">
        <button onClick={() => onIntent("missed")}>Mizzed Connections</button>
        <button onClick={() => onIntent("buddy")}>Buddy Finder</button>
        <button onClick={() => (user ? setEditing((v) => !v) : setAuth(true))}>
          Host an outing
        </button>
      </div>
      {operator.data && (
        <OperatorVenue
          key={operator.data.id}
          id={operator.data.id}
          name={operator.data.name}
          onRequireAuth={() => setAuth(true)}
        />
      )}
      {editing && (
        <form
          onChange={() => {
            setKey(crypto.randomUUID());
            setDuplicate([]);
            setError("");
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const form = new FormData(e.currentTarget);
            setBusy(true);
            setError("");
            try {
              const response = await fetch("/api/submit", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                  "Content-Type": "application/json",
                  "Idempotency-Key": key,
                },
                body: JSON.stringify({
                  type: "NEW_EVENT",
                  outzPlaceId: place.id,
                  title: form.get("title"),
                  description: form.get("description"),
                  venueName: place.name,
                  dateStart: form.get("start"),
                  dateEnd: form.get("end"),
                  eventTypes: ["SOCIAL"],
                  ageRequirement: form.get("age"),
                  admission: form.get("admission"),
                  isPublic: true,
                  isPrivate: false,
                  isHouseParty: false,
                  overlapConfirmed: duplicate.length > 0,
                }),
              });
              const result = await response.json();
              if (!response.ok) {
                if (result.matches?.length) setDuplicate(result.matches);
                throw Error(result.error || "Could not submit outing.");
              }
              setNotice(
                result.autoApproved
                  ? "Your outing is in Events."
                  : "Your outing was submitted for event review.",
              );
              setEditing(false);
              setDuplicate([]);
              setKey(crypto.randomUUID());
              void cache.invalidateQueries({ queryKey: [events] });
              void cache.invalidateQueries({
                queryKey: ["/api/outz/upcoming"],
              });
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Outing name
            <input
              name="title"
              required
              minLength={3}
              maxLength={100}
              placeholder={"Group outing at " + place.name}
            />
          </label>
          <label>
            What’s the plan?
            <textarea name="description" required maxLength={2000} />
          </label>
          <label>
            Starts · Pacific
            <input name="start" type="datetime-local" required />
          </label>
          <label>
            Ends · Pacific
            <input name="end" type="datetime-local" required />
          </label>
          <label>
            Age group
            <select name="age">
              <option value="ALL_AGES">All ages</option>
              <option value="18_PLUS">18+</option>
              <option value="21_PLUS">21+</option>
            </select>
          </label>
          <label>
            Admission
            <select name="admission">
              <option value="FREE">Free</option>
              <option value="PAID">Paid</option>
              <option value="DONATION">Donation</option>
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          {duplicate.map((e) => (
            <Link key={e.id} href={"/events/" + e.id}>
              Open {e.title}
            </Link>
          ))}
          <button disabled={busy}>
            {busy
              ? "Submitting…"
              : duplicate.length
                ? "This is a separate outing · submit"
                : "Submit outing"}
          </button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      <UpcomingOutdoorEvents place={place.id} />
      {auth && <AuthModal portalTargetSelector=".outz-native-dialog" onClose={() => setAuth(false)} />}
    </section>
  );
}
type Details = {
  place: string;
  host: boolean;
  requests: { id: number; username: string }[];
  state?: string;
  ended: boolean;
  forecast: OutzForecastDay | null;
  updatedAt: string | null;
};
export function BuddyEvent({ id, venue }: { id: number; venue: string }) {
  const { user } = useAuth(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const queryClient = useQueryClient();
  const url = events + "/event/" + id,
    details = useQuery<Details | null>({
      queryKey: [url, user?.id],
      queryFn: () => read(url),
    staleTime: 15_000,
    });
  if (!details.data) return null;
  const { place, host, forecast, state, requests, ended } = details.data;
  const act = async (action: string, userId?: number) => {
    setBusy(true);
    setError("");
    try {
      await apiRequest("POST", url + "/cohost", { action, userId });
      await details.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="buddy-hosting">
      <h3>Buddies outing</h3>
      {forecast ? (
        <p>
          <strong>{forecast.date}</strong> · {forecast.summary}
          {forecast.highF != null && " · High " + forecast.highF + "°F"}
          {forecast.lowF != null && " · Low " + forecast.lowF + "°F"}.{" "}
          {(forecast.rainChance ?? 0) >= 35 ||
          /rain|shower|snow/i.test(forecast.summary)
            ? "Bring a waterproof layer and shoes with grip."
            : (forecast.lowF ?? Infinity) < 50
              ? "Pack a warm layer for cooler hours."
              : "Bring layers for changing conditions."}
        </p>
      ) : (
        <p>The destination forecast for this day is unavailable.</p>
      )}
      {ended ? (
        <Link href={outzPlaceHref({ id: place, name: venue })}>
          Rate the destination
        </Link>
      ) : host ? (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const username = String(new FormData(form).get("username") ?? "").trim();
              if (!username || busy) return;
              const invitesPath = eventCohostInvitesPath(id);
              setError("");
              setNotice("");
              setBusy(true);
              try {
                await apiRequest("POST", invitesPath, { username });
                form.reset();
                setNotice("Cohost invite sent. They can respond in their Inbox.");
                void queryClient.invalidateQueries({ queryKey: [invitesPath] });
              } catch (error) {
                setError(parseApiError(error, "Could not send cohost invite."));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Invite a cohost
              <input required name="username" placeholder="@username" />
            </label>
            <button disabled={busy}>Send invite</button>
          </form>
          {requests.map((r) => (
            <div key={r.id}>
              @{r.username} requested to co-host.{" "}
              <button disabled={busy} onClick={() => void act("approve", r.id)}>
                Approve
              </button>
              <button disabled={busy} onClick={() => void act("decline", r.id)}>
                Decline
              </button>
            </div>
          ))}
        </>
      ) : (
        user && (
          <button
            disabled={busy || !!state}
            onClick={() => void act("request")}
          >
            {state === "pending"
              ? "Co-host request sent"
              : state === "declined"
                ? "Co-host request declined"
                : "Request to co-host"}
          </button>
        )
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
