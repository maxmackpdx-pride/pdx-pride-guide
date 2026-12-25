import { listingHref } from "@/lib/boardRoom";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useSearch } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, Sparkles } from "lucide-react";
import AuthModal from "@/components/AuthModal";
import { RoomComposerFrame, type RoomComposerProps } from "@/components/board/RoomComposer";
import type { LinkableMissedConnectionEvent } from "@/components/MissedConnectionsPanel";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { boardCategories } from "@/lib/allBoards";
import { useBuilderClose } from "./builders";
import { hauzPostColors, hauzPostLabels } from "./hauzPosts";
import "@/pages/Housing.css";
import "./MarketBuilder.css";

const Gift = lazy(() => import("@/pages/Gifting").then(m => ({ default: m.GiftComposer })));
const Sell = lazy(() => import("@/pages/Sellz").then(m => ({ default: m.SellzComposer })));
const Gig = lazy(() => import("@/pages/PrideWork").then(m => ({ default: m.GigComposer })));
const Mizzed = lazy(() => import("@/components/SpottedCardGrid").then(m => ({ default: m.MizzedComposer })));
const Housing = lazy(() => import("@/components/housing/HousingComposer"));

type Builder = "giftz" | "sellz" | "artitz" | "mizzed" | "housing" | "gigz";
type Props = { builder: Builder; onClose: () => void };
type DraftProps = Props & {
  intent: string | null;
  onPosted: (id: number) => void;
  displayName?: string | null;
};

// RoomComposer normally portals a second dialog. Here the parent sheet already
// owns focus, Escape and scrolling. Forward its close action to the real form
// so Gigz can protect a pending submission or ask before discarding a draft.
function InlineForm({ id, room, testId, title, intro, kicker, onClose, children }: RoomComposerProps) {
  useBuilderClose(onClose);
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => () => {
    for (const url of images) URL.revokeObjectURL(url);
  }, [images]);
  return <div className="room-composer" id={id} data-testid={testId}
    onChangeCapture={event => {
      const input = event.target;
      if ((room === "sellz" || room === "giftz") && input instanceof HTMLInputElement && input.type === "file") {
        const files = Array.from(input.files ?? []).slice(0, room === "giftz" ? 2 : 6);
        setImages(files.map(file => URL.createObjectURL(file)));
      }
    }}>
    <div className="mbuild-lead">
      <span><Sparkles size={15} aria-hidden />{room === "gigz" ? kicker : room === "giftz" ? "Giftz" : "Sellz"}</span>
      <h3>{room === "giftz" && title === "Post an in search of" ? "What are you looking for?" : title}</h3>
      {intro ? <p>{intro}</p> : room === "sellz" && <p>Add a photo, set your price and choose how to hand it off.</p>}
    </div>
    {!!images.length && <div className="mbuild-photos" aria-label="Selected photos">
      {images.map((url, index) => <img key={url} src={url} alt={index ? "Additional photo " + index : "Cover photo"} />)}
    </div>}
    {children}
  </div>;
}

function Retry({ children, retry }: { children: string; retry: () => void }) {
  return <div className="mbuild-message" role="alert">{children}<button type="button" onClick={retry}>Try again</button></div>;
}

function GiftDraft({ intent, onPosted, onClose }: DraftProps) {
  const status = useQuery<{ postingOpen: boolean; message: string }>({
    queryKey: ["/api/gifting/status"],
    queryFn: () => apiRequest("GET", "/api/gifting/status").then(r => r.json()),
  });
  if (status.isPending) return <p role="status">Checking Giftz posting availability…</p>;
  if (status.isError) return <Retry retry={() => void status.refetch()}>Couldn’t check Giftz posting availability.</Retry>;
  if (!status.data.postingOpen) return <p role="status">{status.data.message || "Giftz posting is closed right now."}</p>;
  return <Gift initialType={intent === "iso" ? "ISO" : "GIFT"}
    initialPickupPreference={intent === "grab" ? "Open Grab" : undefined}
    onPosted={onPosted} onClose={onClose} />;
}

function HousingDraft({ intent, onPosted, onClose, displayName }: DraftProps) {
  useBuilderClose(onClose);
  const pm = useQuery<{ approved: boolean; publicVenue?: { venueId: number; name: string } | null; manager?: { name?: string; company?: string } }>({
    queryKey: ["/api/housing/pm/me"],
    queryFn: () => apiRequest("GET", "/api/housing/pm/me").then(r => r.json()),
  });
  if (pm.isPending) return <p role="status">Checking posting options…</p>;
  if (pm.isError) return <Retry retry={() => void pm.refetch()}>Couldn’t check your housing permissions.</Retry>;
  const approved = pm.data?.approved === true;
  const type = intent === "looking" ? "LOOKING" : intent === "offering" ? "OFFERING"
    : intent === "forming" ? "FORMING" : intent === "managed" ? (approved ? "MANAGED" : "PM") : null;
  return <div className="mbuild-housing">
    <Housing initialType={type} isPropertyManager={approved} typeLabels={hauzPostLabels} typeColors={hauzPostColors}
      managerName={pm.data?.manager?.company || pm.data?.manager?.name || null} publicVenue={pm.data?.publicVenue}
      viewerDisplayName={displayName} onPosted={onPosted} onClose={onClose} />
  </div>;
}

function ConnectionDraft({ onPosted }: DraftProps) {
  const place = new URLSearchParams(useSearch()).get("place");
  const source = place === null ? undefined : { placeId: place };
  const events = useQuery<LinkableMissedConnectionEvent[]>({
    queryKey: ["/api/missed-connections/postable-events", "board"],
    queryFn: () => apiRequest("GET", "/api/missed-connections/postable-events?scope=board").then(r => r.json()),
  });
  if (place !== null && (!/^[1-9]\d*$/.test(place) || !Number.isSafeInteger(Number(place)))) {
    return <div className="mbuild-message" role="alert">This place link is incomplete.
      <Link href="/b?drawer=placez">Back to Placez</Link>
    </div>;
  }
  return <div className="room-composer">
    <div className="mbuild-lead">
      <span>Hub / Mizzed</span>
      <h3>Where did you meet?</h3>
      <p>Your note is public. Replies are private. After 30 days, your note stays up and you can renew it to get new replies.</p>
    </div>
    <Mizzed key={place} initialSource={source} linkableEvents={events.data ?? []}
      inlineFeedback eventStatus={events.status} retryEvents={() => void events.refetch()} onPosted={onPosted} />
  </div>;
}

function Draft(props: DraftProps) {
  const { builder, intent, onClose, onPosted } = props;
  switch (builder) {
    case "giftz": return <GiftDraft {...props} />;
    case "artitz":
    case "sellz": return <Sell artOnly={builder === "artitz"} onClose={onClose} onPosted={onPosted} />;
    case "gigz": return <Gig initialType={intent === "available" ? "LOOKING_FOR_WORK" : "POSTING_GIG"}
      onClose={onClose} onPosted={onPosted} />;
    case "mizzed": return <ConnectionDraft {...props} />;
    case "housing": return <HousingDraft {...props} />;
  }
}

function MemberBuilder({ builder, onClose, intent, displayName }: Omit<DraftProps, "onPosted">) {
  const client = useQueryClient();
  const [published, setPublished] = useState<number | null>(null);
  const category = builder === "artitz" ? "sellz" : builder;
  const endpoint = boardCategories.find(item => item.id === category)!.endpoint;
  function refresh() {
    void client.invalidateQueries({ queryKey: [endpoint] });
    void client.invalidateQueries({ queryKey: [endpoint + "/mine"] });
  }
  const close = () => {
    // The housing confirmation sheet also lets a member leave without opening the listing.
    if (builder === "housing") refresh();
    onClose();
  };
  function posted(id: number) {
    refresh();
    if (Number.isSafeInteger(id) && id > 0) setPublished(id);
    else onClose();
  }
  if (published !== null) return <div className="mbuild-message">
    <Check size={32} aria-hidden />
    <h3 role="status">Posted</h3>
    {builder === "mizzed" && <p>People can reply privately for 30 days. You can renew your post from My posts.</p>}
    <Link state={builder === "mizzed" ? undefined : {fromDrawer:true}} href={builder === "mizzed"
      ? "/b?drawer=hub&tab=mizzed&board=mizzed&post=mizzed%3A" + published + "&listing=1"
      : listingHref(category, category + ":" + published)}>View your post <ArrowUpRight size={17} /></Link>
    <button type="button" onClick={onClose}>Done</button>
  </div>;
  return <RoomComposerFrame.Provider value={InlineForm}>
    <Suspense fallback={<p role="status">Opening form…</p>}>
      <Draft {...{ builder, intent, displayName }} onClose={close} onPosted={posted} />
    </Suspense>
  </RoomComposerFrame.Provider>;
}

export default function MarketBuilder({ builder, onClose }: Props) {
  const { user, loading } = useAuth();
  const intent = new URLSearchParams(useSearch()).get("intent");
  if (loading && !user) return <p role="status">Checking your account…</p>;
  if (!user) return <AuthModal defaultTab="register" onClose={reason => {
    if (reason !== "success") onClose();
  }} />;
  return <section className="mbuild pdx-glass-rebind" data-builder={builder}>
    <MemberBuilder key={`${user.id}:${builder}:${intent}`} builder={builder}
      intent={intent} displayName={user.displayName} onClose={onClose} />
  </section>;
}
