import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock3, LockKeyhole, MapPin, MessageCircle } from "lucide-react";
import { Link } from "wouter";
import type { CommunityEvent, CommunitySummary } from "@shared/community";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { meetingNotice, meetingTime } from "./meetingTime";
import "./SceneMeetup.css";

type Meetup = { scene: CommunitySummary; meeting: CommunityEvent };
type EditorProps = Meetup & { onBack: () => void; onPosted: () => void | Promise<void> };

function useMeetingTime(meeting: CommunityEvent) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const interval = window.setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return meetingTime(meeting, now);
}

export function MeetupDetails({
  scene,
  meeting,
  onBoard,
  onEdit,
}: Meetup & { onBoard: () => void; onEdit?: () => void }) {
  const when = useMeetingTime(meeting);
  const notice = meetingNotice(meeting);
  const place = notice?.meetingPoint || meeting.venueName;
  const late = when?.live;
  if (when?.ended) return <article className="scene-meeting" data-scenez="U105">
    <h2>{meeting.title}</h2>
    <p role="status">This meetup has ended.</p>
    <footer><button type="button" className="meet-primary" onClick={onBoard}>Back to the board</button></footer>
  </article>;
  return (
    <article data-scenez={late ? "U108" : "U105"} className="scene-meeting">
      <header>
        <span className="meet-kicker">
          {late && meeting.venueName ? meeting.venueName : scene.name}
          {when && " / " + when.day}
        </span>
        <h2>{meeting.title}</h2>
      </header>
      <div className="meet-facts">
        {late && <span className="meet-kicker">In progress</span>}
        {when && (
          <time dateTime={meeting.dateStart}>
            <Clock3 aria-hidden size={20} />
            {when.live ? "Started at " : ""}
            {when.time}
          </time>
        )}
        {!late && place && (
          <h3>
            <MapPin aria-hidden size={20} />
            {place}
          </h3>
        )}
      </div>
      {late ? (
        <>
          {place && (
            <h3>
              <MapPin aria-hidden size={20} />
              {place}
            </h3>
          )}
          {notice && <p>{notice.arrivalCue}</p>}
        </>
      ) : (
        notice && (
          <>
            <span className="meet-kicker">Club update</span>
            <div className="meet-author">
              <span aria-hidden>{Array.from(notice.authorName.trim())[0]}</span>
              <div>
                <h3>{notice.authorName}</h3>
                <p>{notice.arrivalCue}</p>
              </div>
            </div>
          </>
        )
      )}
      {!notice && <p>No arrival update yet.</p>}
      {!late && (
        <p className="meet-private">
          <LockKeyhole size={16} aria-hidden /> Attendance stays private.
        </p>
      )}
      <footer>
        <button type="button" className="meet-primary" onClick={onBoard}>
          <MessageCircle aria-hidden size={18} />
          {late ? "Back to the board" : "View club updates"}
        </button>
        {onEdit && scene.canManage && meeting.canUpdateMeetup && when && !when.ended && (
          <button type="button" onClick={onEdit}>
            Update the meetup
          </button>
        )}
        <Link href={meeting.url} state={{ fromDrawer: true }}>
          Open event
        </Link>
      </footer>
    </article>
  );
}

export function MeetupEditor(props: EditorProps) {
  const { user } = useAuth();
  const { scene, meeting } = props;
  // A draft must never move to another account, group or date.
  return <Editor key={[user?.id, scene.id, meeting.id, meeting.dateStart].join("/")} {...props} />;
}

function Editor({ scene, meeting, onBack, onPosted }: EditorProps) {
  const cache = useQueryClient();
  const when = useMeetingTime(meeting);
  const current = meetingNotice(meeting);
  const [original] = useState(current);
  const [point, setPoint] = useState(original?.meetingPoint ?? "");
  const [cue, setCue] = useState(original?.arrivalCue ?? "");
  const previousUpdate = original?.updatedAt ?? null;
  const path = "/api/communities/" + encodeURIComponent(scene.slug);
  const pending = useRef(false);
  const attempt = useRef<{ meetingPoint: string; arrivalCue: string; requestId: string } | null>(null);

  const refresh = () =>
    Promise.all(
      [
        path,
        path + "/boardz",
        "/api/communities",
        "/api/scenez/board/posts",
        "/api/events",
        "/api/hub/feed",
        "/api/hub/feed/head",
      ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
    );

  const save = useMutation({
    mutationFn: async () => {
      const meetingPoint = point.trim(),
        arrivalCue = cue.trim();
      // Reuse the key when the previous response was lost. A changed draft is a different update.
      if (attempt.current?.meetingPoint !== meetingPoint || attempt.current.arrivalCue !== arrivalCue) {
        attempt.current = { meetingPoint, arrivalCue, requestId: crypto.randomUUID() };
      }
      await apiRequest("POST", path + "/events/" + meeting.id + "/meetup", {
        ...attempt.current,
        previousUpdate,
        dateStart: meeting.dateStart,
      });
    },
    onSuccess: async () => {
      await refresh();
      await onPosted();
    },
    onSettled: () => {
      pending.current = false;
    },
    retry: false,
    gcTime: 0,
  });
  const unavailable =
    !scene.canManage || !meeting.canUpdateMeetup || /^(401|403|404):/.test(save.error?.message ?? "");
  const stale =
    !when ||
    when.ended ||
    /^409:/.test(save.error?.message ?? "") ||
    (!save.isPending && previousUpdate !== (current?.updatedAt ?? null));
  const unchanged = original?.meetingPoint === point.trim() && original.arrivalCue === cue.trim();
  const disabled =
    save.isPending || save.isSuccess || !point.trim() || !cue.trim() || unchanged || stale || unavailable;
  return (
    <form
      data-scenez="SC1"
      className="scene-meeting"
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled || pending.current) return;
        pending.current = true;
        save.mutate();
      }}
    >
      <header>
        <span className="meet-kicker">{scene.name} / Organizer</span>
        <h2>Update the meetup</h2>
        {!unavailable && <p>Tell members where to find the group. The time stays the same.</p>}
      </header>
      {unavailable ? (
        <p role="alert">You can’t update this meetup.</p>
      ) : stale ? (
        <p role="alert">This meetup has changed or ended. Reopen the club for the latest details.</p>
      ) : (
        <>
          <div className="meet-field">
            <h3>Meetup</h3>
            <p>
              {meeting.title}, {when.day} at {when.time}
            </p>
          </div>
          <label className="meet-field">
            <span>Public meeting point</span>
            <textarea
              rows={2}
              required
              maxLength={120}
              placeholder="Park, gate or landmark"
              value={point}
              disabled={save.isPending}
              onChange={(e) => {
                setPoint(e.target.value);
                if (save.isError) save.reset();
              }}
            />
          </label>
          <label className="meet-field">
            <span>Arrival cue</span>
            <textarea
              required
              rows={2}
              maxLength={240}
              placeholder="How can people spot the group?"
              value={cue}
              disabled={save.isPending}
              onChange={(e) => {
                setCue(e.target.value);
                if (save.isError) save.reset();
              }}
            />
          </label>
          {save.isError && <p role="alert">{parseApiError(save.error, "Posting failed. Try again.")}</p>}
        </>
      )}
      <footer>
        {!unavailable && !stale && (
          <button className="meet-primary" type="submit" disabled={disabled}>
            {save.isPending ? "Posting…" : save.isError ? "Try again" : "Post club update"}
          </button>
        )}
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => {
            if (unavailable || stale) void refresh();
            onBack();
          }}
        >
          Back to club
        </button>
      </footer>
    </form>
  );
}
