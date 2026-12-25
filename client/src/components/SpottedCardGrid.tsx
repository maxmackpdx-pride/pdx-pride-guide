import BoardAreaSelect from "@/components/board/BoardAreaSelect";
import {BOARD_TEXT_LIMITS} from "@shared/boardCardPresentation";
import ZLineIcon from "@/components/ZLineIcon";
import RoomComposer from "@/components/board/RoomComposer";
import { useEffect, useMemo, useState } from "react";
import BoardMapLocationSetting, { type BoardMapPoint } from "@/components/BoardMapLocationSetting";
import { useMutation, useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import BoardLoadingState from "./BoardLoadingState";
import BoardActiveSection, { BoardFilterChip, BoardSelectField, BoardTextField } from "./BoardActiveSection";
import ScrollReveal from "./ScrollReveal";
import SpottedCard, { spottedKind, spottedPlace } from "./SpottedCard";
import SpottedDetailModal from "./SpottedDetailModal";
import { Button } from "@/components/ds";
import type { LinkableMissedConnectionEvent, MissedConnectionPost } from "./MissedConnectionsPanel";
import { placezStockImage } from "@/lib/mizzedSource";

const AROUND_TOWN_KEY = "around" as const;
const CUSTOM_SPOT_KEY = "custom" as const;
type SpotMode = typeof AROUND_TOWN_KEY | typeof CUSTOM_SPOT_KEY | "event" | "placez" | "outzide";
type BoardFilter = "ALL" | "EVENT" | "TOWN" | "ROOSTER" | "SAUVIE";

function deriveTitle(title: string, body: string): string {
  const trimmed = title.trim();
  if (trimmed) return trimmed.slice(0, BOARD_TEXT_LIMITS.title);
  const line = body.trim().split(/\n/)[0] || body.trim();
  return line.slice(0, BOARD_TEXT_LIMITS.title) || "Missed connection";
}

type Props = {
  posts: MissedConnectionPost[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
  linkableEvents: LinkableMissedConnectionEvent[];
  canInteract?: boolean;
  onRequireAuth?: () => boolean;
  makeover?: boolean;
  onRequestCompose?: () => void;
  composeOpen?: boolean;
  onComposeOpenChange?: (open: boolean) => void;
};

export default function SpottedCardGrid({
  posts,
  isLoading,
  isError,
  refetch,
  linkableEvents,
  canInteract = true,
  onRequireAuth,
  makeover = false,
  onRequestCompose,
  composeOpen: composeOpenProp,
  onComposeOpenChange,
}: Props) {
  const { toast } = useToast();

  const [filter, setFilter] = useState<BoardFilter>("ALL");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("RECENT");
  const [replyingTo, setReplyingTo] = useState<MissedConnectionPost | null>(null);

  const [composeOpenLocal, setComposeOpenLocal] = useState(false);
  const composeOpen = composeOpenProp ?? composeOpenLocal;
  const setComposeOpen = (open: boolean) => {
    onComposeOpenChange?.(open);
    if (composeOpenProp === undefined) setComposeOpenLocal(open);
  };
  const filterCounts = useMemo(() => ({
    ALL: posts.length,
    EVENT: posts.filter(p => p.eventId != null).length,
    TOWN: posts.filter(p => p.eventId == null && !p.beachId).length,
    ROOSTER: posts.filter(p => p.beachId === "rooster-rock").length,
    SAUVIE: posts.filter(p => p.beachId === "sauvie-island").length,
  }), [posts]);

  const filteredPosts = useMemo(() => {
    let rows = posts.slice();
    if (filter === "EVENT") rows = rows.filter(p => p.eventId != null);
    else if (filter === "TOWN") rows = rows.filter(p => p.eventId == null && !p.beachId);
    else if (filter === "ROOSTER") rows = rows.filter(p => p.beachId === "rooster-rock");
    else if (filter === "SAUVIE") rows = rows.filter(p => p.beachId === "sauvie-island");
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(p =>
        [p.title, p.body, spottedPlace(p)].filter(Boolean).some(v => String(v).toLowerCase().includes(q)),
      );
    }
    rows.sort((a, b) => {
      if (sort === "CLOSING") {
        const ca = a.closesAt ? new Date(a.closesAt).getTime() : Number.POSITIVE_INFINITY;
        const cb = b.closesAt ? new Date(b.closesAt).getTime() : Number.POSITIVE_INFINITY;
        if (ca !== cb) return ca - cb;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return rows;
  }, [posts, filter, search, sort]);

  const clearFilters = () => {
    setFilter("ALL");
    setSearch("");
    setSort("RECENT");
  };

  const handleReply = (post: MissedConnectionPost) => {
    if (!canInteract) {
      onRequireAuth?.();
      return;
    }
    setReplyingTo(post);
  };

  const composePanel = composeOpen && !makeover && (
    <div className="spotted-compose-panel">{<MizzedComposer linkableEvents={linkableEvents} onPosted={() => setComposeOpen(false)} />}</div>
  );

  const composeSection = makeover && composeOpen && (
    <ScrollReveal>
      <RoomComposer id="spotted-form" room="mizzed" kicker="New post" title="Post a MIZZED CONNECTION" onClose={() => setComposeOpen(false)}
        intro="Keep it kind and specific. No full names, no outing anyone, PG-13. You stay anonymous. This posts to the public board, but every reply is private.">
        {<MizzedComposer linkableEvents={linkableEvents} onPosted={() => setComposeOpen(false)} />}
      </RoomComposer>
    </ScrollReveal>
  );

  const feedBody = (
    <>
      {!makeover && (
        <button
          type="button"
          className="spotted-compose-toggle"
          id="spotted-compose-toggle"
          onClick={() => {
            if (!canInteract) { onRequireAuth?.(); return; }
            setComposeOpen(!composeOpen);
          }}
          aria-expanded={composeOpen}
        >
          {composeOpen ? <><X size={16} aria-hidden="true" /> Cancel</> : <><ZLineIcon name="add" size={16} /> Saw someone? Write a note</>}
        </button>
      )}

      {composePanel}

      {isLoading ? (
        <BoardLoadingState label="Loading MIZZED CONNECTION posts" />
      ) : isError ? (
        <div className="board-empty board-empty--makeover">
          <p className="display section-heading">Could not load</p>
          <Button variant="neon" accent="cyan" style={{ marginTop: 16 }} onClick={() => refetch()}>Try again</Button>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className={`board-empty ${makeover ? "board-empty--makeover board-empty--spotted" : "board-empty--prototype"}`}>
          {makeover && <div className="board-empty--spotted__quote" aria-hidden="true">&rdquo;</div>}
          <p className="display section-heading">{makeover ? "No sightings yet" : "Nothing here yet"}</p>
          <p className="board-copy-sm">
            {makeover
              ? "Loosen the filter, or be the one to break the ice. Someone out there is hoping you post first."
              : "Be the first. Tie it to an event, write your own spot, or post around town."}
          </p>
          {makeover && (
            <div className="board-empty__actions">
              <Button variant="solid" accent="magenta" onClick={() => onRequestCompose?.()}>
                Post a MIZZED CONNECTION
              </Button>
              <Button variant="neon" accent="cyan" onClick={clearFilters}>Clear filters</Button>
            </div>
          )}
        </div>
      ) : (
        <div className={makeover ? "board-spotted-grid" : "spotted-card-grid"}>
          {filteredPosts.map((post, i) => (
            /* `board-post-${id}` is the deep-link anchor the other boards use,
               so /spotted?post=:id lands the same way /gifting?post=:id does. */
            <ScrollReveal key={post.id} delay={Math.min(i * 60, 360)}>
              <div id={`board-post-${post.id}`}>
                <SpottedCard
                  post={post}
                  accentColor={spottedKind(post).color}
                  animDelay={i * 400}
                  makeover={makeover}
                  onReply={() => handleReply(post)}
                />
              </div>
            </ScrollReveal>
          ))}
        </div>
      )}
    </>
  );

  const replyModal = replyingTo && (
    <SpottedDetailModal
      postId={replyingTo.id}
      title={replyingTo.title || replyingTo.body.slice(0, BOARD_TEXT_LIMITS.title)}
      body={replyingTo.body}
      place={spottedPlace(replyingTo)}
      kindLabel={spottedKind(replyingTo).label}
      kindColor={spottedKind(replyingTo).color}
      onClose={() => setReplyingTo(null)}
    />
  );

  if (makeover) {
    return (
      <div className="spotted-board spotted-board--makeover" id="spotted-compose">
        {composeSection}
        <BoardActiveSection
          className="diag"
          sticker="Active board"
          stickerTone="magenta"
          stickerStyle="mono"
          title="Who you saw"
          resultCount={`${filteredPosts.length} showing`}
          filters={
            <>
              <BoardFilterChip active={filter === "ALL"} onClick={() => setFilter("ALL")} accent="pink" count={filterCounts.ALL}>
                All
              </BoardFilterChip>
              <BoardFilterChip active={filter === "EVENT"} onClick={() => setFilter("EVENT")} accent="cyan" count={filterCounts.EVENT}>
                At events
              </BoardFilterChip>
              <BoardFilterChip active={filter === "TOWN"} onClick={() => setFilter("TOWN")} accent="orange" count={filterCounts.TOWN}>
                Around town
              </BoardFilterChip>
              <BoardFilterChip active={filter === "ROOSTER"} onClick={() => setFilter("ROOSTER")} accent="cyan" count={filterCounts.ROOSTER}>
                Rooster
              </BoardFilterChip>
              <BoardFilterChip active={filter === "SAUVIE"} onClick={() => setFilter("SAUVIE")} accent="orange" count={filterCounts.SAUVIE}>
                Sauvie
              </BoardFilterChip>
            </>
          }
          filterRow2={
            <>
              <BoardTextField value={search} onChange={setSearch} placeholder="Search spots, events, details" />
              <BoardSelectField value={sort} onChange={setSort}>
                <option value="RECENT">Most recent</option>
                <option value="CLOSING">Closing soon</option>
              </BoardSelectField>
            </>
          }
        >
          {feedBody}
        </BoardActiveSection>
        {replyModal}
      </div>
    );
  }

  return (
    <div className="spotted-board">
      {feedBody}
      {replyModal}
    </div>
  );
}

export function MizzedComposer({linkableEvents, onPosted, initialSource, eventStatus, retryEvents, inlineFeedback = false}: {
  linkableEvents: LinkableMissedConnectionEvent[];
  onPosted: (id: number) => void;
  initialSource?: {eventId?:string;placeId?:string;beachId?:string};
  eventStatus?: "pending" | "success" | "error";
  retryEvents?: () => void;
  inlineFeedback?: boolean;
}) {
  const {toast} = useToast();
  const directory = useQuery<Array<{id:number;name:string;type:string;active?:boolean}>>({queryKey:["/api/directory","mizzed-places"],queryFn:async()=>{const response=await fetch("/api/directory",{credentials:"include"});if(!response.ok)throw new Error("Could not load Placez");return response.json();}});
  const places = useMemo(() => (directory.data ?? []).filter(place => place.active !== false), [directory.data]);
  const [spotMode, setSpotMode] = useState<SpotMode>(initialSource?.eventId ? "event" : initialSource?.placeId ? "placez" : initialSource?.beachId ? "outzide" : AROUND_TOWN_KEY);
  const [draftEventId, setDraftEventId] = useState(initialSource?.eventId || "");
  const [draftPlaceId, setDraftPlaceId] = useState(initialSource?.placeId || "");
  const [draftBeachId, setDraftBeachId] = useState(initialSource?.beachId || "");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftVenueHint, setDraftVenueHint] = useState("");
  const [draftCustomEventName, setDraftCustomEventName] = useState("");
  const [draftCustomLocation, setDraftCustomLocation] = useState("");
  const [acceptRules, setAcceptRules] = useState(false);
  const [mapLocation, setMapLocation] = useState<BoardMapPoint | null>(null);

  const {data: mapVenues=[]}=useQuery<Array<{lat:number;lng:number;name:string;venueId?:number}>>({queryKey:["/api/board-map-waypoints"],queryFn:()=>fetch("/api/board-map-waypoints").then(r=>{if(!r.ok)throw new Error("Could not load map points");return r.json();})});
  const eventVenue=linkableEvents.find(e=>String(e.id)===draftEventId)?.venueName;
  const linkedMapVenue=mapVenues.find(v=>v.venueId && (spotMode==="placez"?String(v.venueId)===draftPlaceId:spotMode==="event"&&v.name.toLowerCase()===eventVenue?.toLowerCase()));
  useEffect(()=>{setMapLocation(linkedMapVenue?.venueId ? { venueId: linkedMapVenue.venueId, days: 7 } : null);},[spotMode,draftPlaceId,draftEventId,linkedMapVenue?.venueId]);

  const groupedEvents = useMemo(() => ({
    live: linkableEvents.filter(e => e.timing === "live"),
    upcoming: linkableEvents.filter(e => e.timing === "upcoming"),
    past: linkableEvents.filter(e => e.timing === "past"),
  }), [linkableEvents]);

  const canSubmit = useMemo(() => {
    if (!draftBody.trim() || !acceptRules) return false;
    if (spotMode === "event") return linkableEvents.some(e => String(e.id) === draftEventId);
    if (spotMode === "placez") return places.some(p => String(p.id) === draftPlaceId);
    if (spotMode === "outzide") return !!draftBeachId;
    if (spotMode === CUSTOM_SPOT_KEY) return !!draftCustomEventName.trim() || !!draftCustomLocation.trim();
    return true;
  }, [draftBody, acceptRules, spotMode, draftEventId, draftPlaceId, draftBeachId, draftCustomEventName, draftCustomLocation, linkableEvents, places]);

  const resetDraftSpotFields = (mode: SpotMode) => {
    setSpotMode(mode);
    if (mode !== "event") setDraftEventId("");
    if (mode !== "placez") setDraftPlaceId("");
    if (mode !== "outzide") setDraftBeachId("");
    if (mode !== CUSTOM_SPOT_KEY) { setDraftCustomEventName(""); setDraftCustomLocation(""); }
    if (mode !== AROUND_TOWN_KEY) setDraftVenueHint("");
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = {
        title: deriveTitle(draftTitle, draftBody),
        body: draftBody.trim(),
        scope: "board",
        mapLocation,
      };
      if (spotMode === "event") payload.eventId = Number(draftEventId);
      else if (spotMode === "placez") payload.placeId = Number(draftPlaceId);
      else if (spotMode === "outzide") payload.beachId = draftBeachId;
      else if (spotMode === CUSTOM_SPOT_KEY) {
        payload.eventLabel = draftCustomEventName.trim();
        payload.venueHint = draftCustomLocation.trim();
      } else payload.venueHint = draftVenueHint.trim() || "Around town";
      return fetch("/api/missed-connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      }).then(async r => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "Could not post");
        return data;
      });
    },
    onSuccess: (data) => {
      setDraftTitle(""); setDraftBody(""); setDraftVenueHint("");
      setDraftCustomEventName(""); setDraftCustomLocation(""); setDraftEventId(""); setDraftPlaceId(""); setDraftBeachId("");
      setSpotMode(AROUND_TOWN_KEY);
      setAcceptRules(false);
      setMapLocation(null);
      onPosted(data.id);
      queryClient.invalidateQueries({ queryKey: ["/api/missed-connections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/missed-connections/mine"] });
      if (!inlineFeedback) toast({ title: "Posted", description: "Your note is live for 30 days. When it expires, people can still read it and you can renew it." });
    },
    onError: (err: Error) => {
      if (!inlineFeedback) toast({ title: "Could not post", description: err.message, variant: "destructive" });
    },
  });

  const renderEventOptions = (items: LinkableMissedConnectionEvent[], label: string) => {
    if (!items.length) return null;
    return (
      <optgroup label={label}>
        {items.map(evt => (
          <option key={evt.id} value={String(evt.id)}>
            {evt.dayOfWeek} · {evt.title} @ {evt.venueName}
            {evt.postable ? "" : " (not started yet)"}
          </option>
        ))}
      </optgroup>
    );
  };

  const chosenEvent = linkableEvents.find(evt => String(evt.id) === draftEventId);
  const chosenPlace = places.find(place => String(place.id) === draftPlaceId);
  const sourceArt = spotMode === "event" ? chosenEvent?.posterImageUrl : spotMode === "placez" && chosenPlace ? placezStockImage(chosenPlace.type) : spotMode === "outzide" && draftBeachId ? `/outzide-map/assets/motifs/places/${draftBeachId}.svg` : null;
  const composeFields = (
    <>
      <div className="gifting-form-grid">
        <label>
          Where did you see them
          <select
            className="board-text-field"
            value={spotMode}
            onChange={e => resetDraftSpotFields(e.target.value as SpotMode)}
          >
            <option value="event">Events</option>
            <option value="placez">Placez</option>
            <option value="outzide">OutZide</option>
            <option value="custom">That one spot by the…</option>
            <option value="around">Around town</option>
          </select>
        </label>
        {spotMode === "event" && eventStatus === "pending" ? <p role="status">Loading events…</p>
        : spotMode === "event" && eventStatus === "error" ? <div role="alert">Events unavailable. <button className="board-mini-btn" type="button" onClick={retryEvents}>Try again</button></div>
        : spotMode === "event" ? (
          <label>
            Which event
            <select className="board-text-field" value={draftEventId} onChange={e => setDraftEventId(e.target.value)}>
              <option value="">Select a Pride event…</option>
              {renderEventOptions(groupedEvents.live, "Live / in posting window")}
              {renderEventOptions(groupedEvents.upcoming, "Upcoming")}
              {renderEventOptions(groupedEvents.past, "Past events")}
            </select>
          </label>
        ) : spotMode === "placez" && directory.isPending ? <p role="status">Loading places…</p>
        : spotMode === "placez" && directory.isError ? <div role="alert">Placez unavailable. <button className="board-mini-btn" type="button" onClick={() => void directory.refetch()}>Try again</button></div>
        : spotMode === "placez" ? <label>Which Placez card
          <select className="board-text-field" value={chosenPlace ? draftPlaceId : ""} onChange={e=>setDraftPlaceId(e.target.value)}>
            <option value="">Choose a Placez card…</option>
            {places.map(place=><option key={place.id} value={place.id}>{place.name}</option>)}
          </select>
          {draftPlaceId && !chosenPlace && <span role="alert">This place is unavailable. Choose another place or change the source.</span>}
        </label>
        : spotMode === "outzide" ? <label>Which OutZide destination<select className="board-text-field" value={draftBeachId} onChange={e=>setDraftBeachId(e.target.value)}><option value="">Choose a destination…</option><option value="rooster-rock">Rooster Rock</option><option value="sauvie-island">Sauvie Island</option></select></label>
        : spotMode === "custom" ? <label>Choose the area<BoardAreaSelect value={draftCustomLocation} onChange={setDraftCustomLocation} /></label>
        : (
          <label>
            Where around town (optional)
            <BoardAreaSelect value={draftVenueHint} onChange={setDraftVenueHint} />
          </label>
        )}
        <BoardMapLocationSetting value={mapLocation} onChange={setMapLocation} venue={linkedMapVenue?.venueId?{...linkedMapVenue,venueId:linkedMapVenue.venueId}:null} />
        {sourceArt && <p className="span board-copy-sm">{chosenPlace ? `Linked to ${chosenPlace.name}` : "Your post will link back to this source."}</p>}
        <label className="span">
          Title
          <input
            className="board-text-field"
            value={draftTitle}
            onChange={e => setDraftTitle(e.target.value.slice(0, BOARD_TEXT_LIMITS.title))}
            placeholder="e.g. Mesh top, killer moves by the left speaker"
            maxLength={BOARD_TEXT_LIMITS.title}
          />
        </label>
        <label className="span">
          Your message
          <textarea
            className="board-text-field"
            value={draftBody}
            onChange={e => setDraftBody(e.target.value.slice(0, 500))}
            placeholder="What happened, what you'd say if you had the nerve. Specific and kind."
            rows={4}
            maxLength={500}
          />
          <span className="board-copy-sm" style={{ marginTop: 6, display: "block", color: "#6a675f" }}>
            {500 - draftBody.length} left
          </span>
        </label>
      </div>
      <details className="mizzed-note-preview">
        <summary>Preview your post</summary>
        <div>
          <span>{chosenEvent?.title || chosenPlace?.name || draftCustomLocation || draftVenueHint ||
            (draftBeachId === "rooster-rock" ? "Rooster Rock" : draftBeachId === "sauvie-island" ? "Sauvie Island" : "Around town")}</span>
          <h3>{deriveTitle(draftTitle, draftBody)}</h3>
          <p>{draftBody.trim() || "Your message will appear here."}</p>
        </div>
      </details>
      <label className="gifting-rules" style={{ marginTop: 16 }}>
        <input type="checkbox" checked={acceptRules} onChange={e => setAcceptRules(e.target.checked)} />
        I agree to keep it kind, specific and PG-13. No full names or outing. Replies start anonymously. Sharing a name is optional. Profiles open only if both agree.
      </label>
      {inlineFeedback && createMutation.isError && <p role="alert">{createMutation.error.message} Your draft is still here. Try posting again.</p>}
      <Button
        variant="solid"
        accent="magenta"
        size="lg"
        arrow
        style={{ marginTop: 16 }}
        disabled={!canSubmit || createMutation.isPending}
        onClick={() => createMutation.mutate()}
      >
        {createMutation.isPending ? "Posting…" : "Post it"}
      </Button>
    </>
  );

  return composeFields;
}
