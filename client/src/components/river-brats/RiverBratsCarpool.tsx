import { invalidateOutzideFeatured } from "@/lib/outzideDrawerApi";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NudeBeachTab } from "@shared/nudeBeaches";
import {
  CARPOOL_DEPARTURE_AREAS,
  CARPOOL_DIRECTIONS,
  beachCheckinDateOptions,
  carpoolDirectionLabel,
  formatBeachCheckinDateLabel,
  formatRiverBratsHour,
  pacificTodayDate,
  type CarpoolDirection,
  type CarpoolPostType,
} from "@shared/riverBrats";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import AuthModal from "@/components/AuthModal";
import UserAvatar from "@/components/UserAvatar";
import { memberProfileHref } from "@/lib/avatarLinks";
import { Button } from "@/components/ds";
import RiverBratsHourChips from "./RiverBratsHourChips";
import RiverBratsReportButton from "./RiverBratsReportButton";

type CarpoolRow = {
  id: number;
  user_id: number;
  post_type: CarpoolPostType;
  direction?: CarpoolDirection | string | null;
  departure_area: string;
  leave_hour: number;
  seats?: number | null;
  note: string;
  trip_date?: string;
  username: string;
  displayName?: string | null;
  avatarChoice?: number;
  photoUrl?: string | null;
  isMine?: boolean;
  requestCount?: number;
  myStatus?: "INTERESTED" | "SELECTED" | "DECLINED" | null;
};

type Props = {
  beachId: NudeBeachTab;
  accent: "cyan" | "orange" | "green";
  /** Prefill day chip (from plan-ahead check-in carpool CTA). */
  initialDate?: string | null;
};

export default function RiverBratsCarpool({ beachId, accent, initialDate }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showAuth, setShowAuth] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [postType, setPostType] = useState<CarpoolPostType>("OFFERING_RIDE");
  const [direction, setDirection] = useState<CarpoolDirection>("TO_BEACH");
  const [departureArea, setDepartureArea] = useState<string>(CARPOOL_DEPARTURE_AREAS[0]);
  const [leaveHour, setLeaveHour] = useState<number | null>(null);
  const [seats, setSeats] = useState(2);
  const [note, setNote] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [activePostId, setActivePostId] = useState<number | null>(null);

  const today = pacificTodayDate();
  const dateOptions = useMemo(() => beachCheckinDateOptions(), []);
  const [selectedDate, setSelectedDate] = useState(() => {
    if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)) return initialDate;
    return today;
  });

  useEffect(() => {
    if (initialDate && dateOptions.includes(initialDate)) {
      setSelectedDate(initialDate);
      void invalidateOutzideFeatured(queryClient);
      setComposeOpen(false);
    }
  }, [initialDate, dateOptions]);

  const isToday = selectedDate === today;
  const dayLabel = formatBeachCheckinDateLabel(selectedDate);

  const queryKey = ["/api/river-brats/carpool", beachId, selectedDate, user?.id] as const;

  const { data: carpoolData, isLoading } = useQuery<CarpoolRow[]>({
    queryKey,
    refetchInterval:user ? 15000 : false,
    queryFn: async () => {
      const r = await fetch(
        `/api/river-brats/carpool?beach=${encodeURIComponent(beachId)}&date=${encodeURIComponent(selectedDate)}`,
        { credentials: "include" },
      );
      const body = await r.json().catch(() => null);
      if (!r.ok) {
        throw new Error(
          body && typeof body === "object" && "error" in body
            ? String((body as { error: unknown }).error)
            : "Could not load carpool posts",
        );
      }
      return Array.isArray(body) ? (body as CarpoolRow[]) : [];
    },
  });
  const rows: CarpoolRow[] = Array.isArray(carpoolData) ? carpoolData : [];

  const { data: requestData } = useQuery<any[]>({
    queryKey: ["/api/river-brats/carpool", activePostId, "requests", user?.id],
    queryFn: async () => {
      const r = await fetch(`/api/river-brats/carpool/${activePostId}/requests`, { credentials: "include" });
      const body = await r.json().catch(() => null);
      if (!r.ok) return [];
      return Array.isArray(body) ? body : [];
    },
    enabled: !!activePostId && !!user,
  });
  const requests: any[] = Array.isArray(requestData) ? requestData : [];

  const createMutation = useMutation({
    mutationFn: () =>
      fetch("/api/river-brats/carpool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          beachId,
          postType,
          direction,
          departureArea,
          leaveHour,
          seats: postType === "OFFERING_RIDE" ? seats : undefined,
          note,
          tripDate: selectedDate,
        }),
      }).then(async r => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "Could not post");
        return data;
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/river-brats/carpool"] });
      setComposeOpen(false);
      setNote("");
      setLeaveHour(null);
      toast({
        title: "Posted",
        description:
          selectedDate === today
            ? "Your carpool is live for today."
            : `Your carpool is planned for ${formatBeachCheckinDateLabel(selectedDate)}.`,
      });
    },
    onError: (err: Error) => toast({ title: "Could not post", description: err.message, variant: "destructive" }),
  });

  const requestMutation = useMutation({
    mutationFn: (postId: number) =>
      fetch(`/api/river-brats/carpool/${postId}/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ note: requestNote }),
      }).then(async r => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "Could not request");
        return data;
      }),
    onSuccess: () => {
      setRequestNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/river-brats/carpool"] });
      toast({ title: "Request sent" });
    },
    onError: (err: Error) => toast({ title: "Could not request", description: err.message, variant: "destructive" }),
  });

  const selectMutation = useMutation({
    mutationFn: ({ postId, requestId }: { postId: number; requestId: number }) =>
      fetch(`/api/river-brats/carpool/${postId}/select/${requestId}`, {
        method: "POST",
        credentials: "include",
      }).then(async r => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "Could not select");
        return data;
      }),
    onSuccess: () => {
      void invalidateOutzideFeatured(queryClient);
      setActivePostId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/river-brats/carpool"] });
      toast({ title: "Rider selected", description: "Check your inbox to coordinate." });
    },
    onError: (err: Error) => toast({ title: "Could not select", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      fetch(`/api/river-brats/carpool/${id}`, { method: "DELETE", credentials: "include" }),
    onSuccess: () => {
      void invalidateOutzideFeatured(queryClient);
      return queryClient.invalidateQueries({ queryKey: ["/api/river-brats/carpool"] });
    },
  });

  const leaveLabel = useMemo(() => {
    if (direction === "FROM_BEACH") {
      return postType === "OFFERING_RIDE" ? "Leaving the beach around" : "Need to leave around";
    }
    return postType === "OFFERING_RIDE" ? "Leaving at" : "Need to leave at";
  }, [postType, direction]);

  const areaLabel = direction === "FROM_BEACH" ? "Heading toward" : "From";

  const requireAuth = () => {
    if (user) return true;
    setShowAuth(true);
    return false;
  };

  const startCompose = (type: CarpoolPostType, dir: CarpoolDirection = "TO_BEACH") => {
    if (!requireAuth()) return;
    setPostType(type);
    setDirection(dir);
    setComposeOpen(true);
  };

  const typeToggle = (
    <div className="rb-type-toggle">
      <button
        type="button"
        className={postType === "OFFERING_RIDE" ? "active" : ""}
        onClick={() => setPostType("OFFERING_RIDE")}
      >
        Offering a ride
      </button>
      <button
        type="button"
        className={postType === "NEED_RIDE" ? "active" : ""}
        onClick={() => setPostType("NEED_RIDE")}
      >
        Needing a ride
      </button>
    </div>
  );

  const directionToggle = (
    <div className="rb-type-toggle rb-type-toggle--direction" role="group" aria-label="Trip direction">
      {CARPOOL_DIRECTIONS.map(d => (
        <button
          key={d.key}
          type="button"
          className={direction === d.key ? "active" : ""}
          onClick={() => setDirection(d.key)}
        >
          {d.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="rb-panel pdx-glass-rebind">
      <div className="rb-panel__head">
        <p className="rb-panel__lede">
          Plan rides up to 7 days out. Meet at public lots only. Share exact details in private messages.
        </p>
      </div>

      <div className="rb-checkin__field-label">Day</div>
      <div className="rb-date-chips" role="group" aria-label="Carpool day">
        {dateOptions.map(d => (
          <button
            key={d}
            type="button"
            className={`rb-date-chip${selectedDate === d ? " active" : ""} pdx-glass-rebind`}
            onClick={() => {
              setSelectedDate(d);
              setComposeOpen(false);
            }}
          >
            {formatBeachCheckinDateLabel(d)}
          </button>
        ))}
      </div>

      {!composeOpen ? (
        <div className="rb-carpool-start pdx-glass-rebind">
          <p className="rb-carpool-start__prompt">
            {isToday ? "What do you need today?" : `What do you need for ${dayLabel}?`}
          </p>
          <div className="rb-type-toggle rb-type-toggle--start">
            <button type="button" onClick={() => startCompose("OFFERING_RIDE", "TO_BEACH")}>
              I can offer a ride
            </button>
            <button type="button" onClick={() => startCompose("NEED_RIDE", "TO_BEACH")}>
              I need a ride
            </button>
          </div>
          {isToday && (
            <div className="rb-carpool-start__back">
              <p className="rb-carpool-start__hint">Already at the beach? Offer seats home.</p>
              <button
                type="button"
                className="rb-link-btn rb-carpool-start__back-btn pdx-glass-rebind"
                onClick={() => startCompose("OFFERING_RIDE", "FROM_BEACH")}
              >
                Offer a ride back
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rb-compose pdx-glass-rebind">
          {typeToggle}
          <div className="rb-compose__label">Direction</div>
          {directionToggle}
          <label className="rb-compose__label">
            {areaLabel}
            <select className="rb-select" value={departureArea} onChange={e => setDepartureArea(e.target.value)}>
              {CARPOOL_DEPARTURE_AREAS.map(a => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <div className="rb-compose__label">{leaveLabel}</div>
          <RiverBratsHourChips value={leaveHour} onChange={setLeaveHour} accent={accent} />
          {postType === "OFFERING_RIDE" && (
            <label className="rb-compose__label">
              Seats
              <input
                className="rb-input rb-input--narrow"
                type="number"
                min={1}
                max={4}
                value={seats}
                onChange={e => setSeats(Number(e.target.value))}
              />
            </label>
          )}
          <textarea
            className="rb-textarea"
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Short note. No home addresses or phone numbers."
            rows={3}
          />
          <div className="rb-compose__actions">
            <Button
              variant="solid"
              accent={accent === "green" ? "green" : "orange"}
              size="sm"
              disabled={leaveHour == null || note.trim().length < 8 || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              {isToday ? "Post for today" : `Post for ${dayLabel}`}
            </Button>
            <button type="button" className="rb-link-btn pdx-glass-rebind" onClick={() => setComposeOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <p className="rb-empty">Loading carpools…</p>
      ) : rows.length === 0 ? (
        <p className="rb-empty">
          {isToday ? "No carpools posted for today yet." : `No carpools planned for ${dayLabel} yet.`}
        </p>
      ) : (
        <ul className="rb-feed">
          {rows.map(row => {
            const dir = (row.direction || "TO_BEACH") as string;
            const offering = row.post_type === "OFFERING_RIDE";
            return (
              <li key={row.id} className="rb-card rb-card--carpool pdx-glass-rebind">
                <UserAvatar
                  username={row.username}
                  displayName={row.displayName}
                  photoUrl={row.photoUrl}
                  avatarChoice={row.avatarChoice}
                  href={memberProfileHref(row.username)}
                  size={36}
                />
                <div className="rb-card__body">
                  <div className="rb-card__title">{row.displayName || row.username}</div>
                  <div className="rb-card__meta">
                    <span className="rb-chip">{offering ? "Offering a ride" : "Needing a ride"}</span>
                    <span className={`rb-chip rb-chip--${accent}`}>{carpoolDirectionLabel(dir)}</span>
                    <span>{row.departure_area}</span>
                    <span className={`rb-chip rb-chip--${accent}`}>
                      {offering ? "Leaving" : "Leave"} {formatRiverBratsHour(row.leave_hour)}
                    </span>
                    {row.seats ? (
                      <span>
                        {row.seats} seat{row.seats === 1 ? "" : "s"}
                      </span>
                    ) : null}
                  </div>
                  <p className="rb-card__note">{row.note}</p>
                  <div className="rb-card__actions">
                    {row.isMine ? (
                      <>
                        <button type="button" className="rb-link-btn pdx-glass-rebind" onClick={() => setActivePostId(row.id)}>
                          Requests ({row.requestCount ?? "—"})
                        </button>
                        <button type="button" className="rb-link-btn pdx-glass-rebind" onClick={() => deleteMutation.mutate(row.id)}>
                          Remove
                        </button>
                      </>
                    ) : row.myStatus ? (
                      <p role="status">{row.myStatus==="SELECTED" ? "Ride confirmed" : row.myStatus==="DECLINED" ? "Your ride request was declined." : "Request sent"}</p>
                    ) : (
                      <Button
                        variant="outline"
                        accent={accent === "green" ? "green" : "orange"}
                        size="sm"
                        onClick={() => {
                          if (!requireAuth()) return;
                          if (!requestNote.trim()) {
                            toast({
                              title: "Add a note",
                              description: "Use the note field below before requesting a ride.",
                              variant: "destructive",
                            });
                            return;
                          }
                          requestMutation.mutate(row.id);
                        }}
                      >
                        {offering ? "Request a seat" : "Offer to help"}
                      </Button>
                    )}
                    {!row.isMine ? <RiverBratsReportButton targetType="CARPOOL" targetId={row.id} /> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!rows.some(r => r.isMine) && user && (
        <div className="rb-request-box">
          <input
            className="rb-input"
            value={requestNote}
            onChange={e => setRequestNote(e.target.value)}
            aria-label="Note for the person who posted this ride"
            placeholder="Note for the person who posted the ride (required)"
          />
        </div>
      )}

      {activePostId && (
        <div className="rb-modal-backdrop" onClick={() => setActivePostId(null)}>
          <div className="rb-modal pdx-glass-rebind" onClick={e => e.stopPropagation()}>
            <h3 className="rb-modal__title">Ride requests</h3>
            {requests.length === 0 ? (
              <p className="rb-empty">No requests yet.</p>
            ) : (
              <ul className="rb-feed">
                {requests.map((req: any) => (
                  <li key={req.id} className="rb-card pdx-glass-rebind">
                    <div className="rb-card__body">
                      <div className="rb-card__title">{req.displayName || req.username}</div>
                      <p className="rb-card__note">{req.note}</p>
                      <Button
                        variant="solid"
                        accent={accent === "green" ? "green" : "orange"}
                        size="sm"
                        onClick={() => selectMutation.mutate({ postId: activePostId, requestId: req.id })}
                      >
                        Select & message
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </div>
  );
}
