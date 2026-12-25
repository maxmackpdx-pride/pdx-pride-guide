import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { Bell, CalendarDays, CarFront, ChevronLeft, ChevronRight, LockKeyhole } from "lucide-react";
import EventThumb from "@/components/events/EventThumb";
import { useAuth } from "@/context/AuthContext";
import { usePlacezDrawerPlans } from "@/hooks/usePlacezDrawerPlans";
import { useSavedEvents } from "@/hooks/useSavedEvents";
import { apiRequest } from "@/lib/queryClient";
import { beachCheckinToScheduleEvent, type BeachCheckinScheduleRow } from "@/lib/scheduleEvents";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import type { EventListing } from "@shared/multiDayEvents";
import { pickupsPath, type RidePickup } from "@shared/ridePickups";
import { scheduleRows, shiftDay } from "./scheduleRows";
import "./FriendPlans.css";
import "./PersonalSchedule.css";

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  hour: "numeric",
  minute: "2-digit",
});
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" });
const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "full" });
const calendarDate = (day: string) => new Date(day + "T12:00:00Z");

function usePersonalRows<T>(url: string, userId?: number, live = false) {
  return useQuery<T[]>({
    queryKey: [url, userId],
    queryFn: async () => (await apiRequest("GET", url)).json(),
    enabled: !!userId,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: live ? 15000 : false,
    retry: 1,
  });
}

export default function PersonalSchedule() {
  const { user } = useAuth();
  const dayParam = new URLSearchParams(useSearch()).get("date");
  const today = pacificTodayDate();
  const initial =
    dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) && parsePacificDateTime(dayParam) !== null
      ? dayParam
      : today;
  const [day, setDay] = useState(initial);
  const [start, setStart] = useState(() => shiftDay(initial, -2));
  const activeDate = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const active = activeDate.current;
    const strip = active?.parentElement;
    if (active && strip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    }
  }, [day]);

  const plans = usePersonalRows<FriendPlan>(friendPlansPath, user?.id, true);
  const rides = usePersonalRows<RidePickup>(pickupsPath, user?.id, true);
  const beach = usePersonalRows<BeachCheckinScheduleRow>("/api/river-brats/checkins/mine", user?.id);
  const drawer = usePlacezDrawerPlans();
  const saved = useSavedEvents();
  const withSaves = !saved.error && saved.savedIds.size > 0;
  const listings = useQuery<EventListing[]>({
    queryKey: ["/api/events"],
    queryFn: async () => (await apiRequest("GET", "/api/events")).json(),
    enabled: withSaves,
  });
  if (!user) return <p>Log in to see your schedule.</p>;

  const { rows, openPlans } = scheduleRows(
    day,
    plans.isError ? [] : (plans.data ?? []),
    rides.isError ? [] : (rides.data ?? []),
    [
      ...(drawer.error ? [] : [...drawer.upcoming, ...drawer.past]),
      ...(withSaves && !listings.isError
        ? (listings.data ?? []).filter((event) => saved.savedIds.has(event.id)).map((event) => ({ event }))
        : []),
    ],
    beach.isError
      ? []
      : (beach.data ?? [])
          .filter((entry) => entry.calendarDate === day)
          .flatMap((entry) => {
            const block = beachCheckinToScheduleEvent(entry);
            return block ? [{ at: block.startMs, label: block.title, href: block.href }] : [];
          }),
  );
  const sources = [plans, rides, beach, ...(withSaves ? [listings] : [])];
  const loading = drawer.loading || saved.loading || sources.some((source) => source.isPending);
  const error = drawer.error || saved.error || sources.some((source) => source.isError);
  function retry() {
    if (drawer.error) void drawer.retry();
    if (saved.error) void saved.retry();
    for (const source of sources) if (source.isError) void source.refetch();
  }
  function move(next: string) {
    setDay(next);
    setStart(shiftDay(next, -2));
  }
  return (
    <section className="fp fp-stack hub-schedule" data-hub="U37" aria-label="My schedule">
      <header>
        <h2>My schedule</h2>
        <p className="fp-k">Portland</p>
      </header>
      <div className="schedule-strip" aria-label="Schedule dates" role="group">
        {Array.from({ length: 7 }, (_, index) => {
          const date = shiftDay(start, index);
          const at = calendarDate(date);
          return (
            <button
              type="button"
              key={date}
              onClick={() => setDay(date)}
              ref={date === day ? activeDate : undefined}
              aria-label={dateLabel.format(at)}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={date === day}
            >
              {weekday.format(at).slice(0, 2)}
              <span>{at.getUTCDate()}</span>
            </button>
          );
        })}
      </div>
      <div className="schedule-weeks">
        <button type="button" aria-label="Previous week" onClick={() => move(shiftDay(day, -7))}>
          <ChevronLeft size={20} aria-hidden />
        </button>
        <p className="fp-k" aria-live="polite">
          {dateLabel.format(calendarDate(day))}
        </p>
        <button type="button" aria-label="Next week" onClick={() => move(shiftDay(day, 7))}>
          <ChevronRight size={20} aria-hidden />
        </button>
      </div>
      {loading && <p role="status">Loading schedule…</p>}
      {error && (
        <>
          <p role="alert">Part of your schedule couldn’t load.</p>
          <button type="button" onClick={retry}>
            Retry schedule
          </button>
        </>
      )}
      {!error && !loading && !rows.length && <p role="status">Nothing on your schedule for this day.</p>}
      {!!rows.length && (
        <ol className="schedule-day">
          {rows.map((row, i) => (
            <li key={i} data-ride={row.ride} data-event={row.href ? true : undefined}>
              <time dateTime={new Date(row.at).toISOString()}>{clock.format(row.at)}</time>
              {row.flyer ? (
                <EventThumb src={row.flyer.src} day={row.flyer.day} />
              ) : row.ride === "reminder" ? (
                <Bell size={22} aria-hidden />
              ) : row.ride === "pickup" ? (
                <CarFront size={24} aria-hidden />
              ) : row.label === "Private stop" ? (
                <LockKeyhole size={20} aria-hidden />
              ) : (
                <CalendarDays size={22} aria-hidden />
              )}
              {row.href ? (
                <Link state={{ eventFromBrowse: true }} href={row.href}>
                  {row.label} <ChevronRight size={16} aria-hidden />
                </Link>
              ) : (
                <strong>{row.label}</strong>
              )}
            </li>
          ))}
        </ol>
      )}
      {openPlans.map((plan) => (
        <button
          type="button"
          key={plan.id}
          className="schedule-open"
          onClick={() =>
            window.dispatchEvent(new CustomEvent("zaylist:friend-plan", { detail: { id: plan.id } }))
          }
        >
          Open {plan.name}
        </button>
      ))}
      {day !== today && (
        <button className="schedule-today" type="button" onClick={() => move(today)}>
          Today
        </button>
      )}
    </section>
  );
}
