import { MizzedRenewButton } from "@/components/MizzedRenewButton";
import { useChatModeration } from "@/components/ChatModeration";
import { RIDEZ_PUBLIC_POST_NOTICE } from "@shared/ridezPrivacy";
import {outzCategoryLabel} from '@shared/outzCategoryLabel';
import {outzBoardIntent} from '@/lib/outzBoardPost';
import {OutzPhoto,type OutzPhotoData} from '@/components/outz/OutzPhoto';
import { ArrowUpRight } from "lucide-react";
import { TriangleAlert } from "lucide-react";
import PageRecovery from "@/components/PageRecovery";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import { Bell, ExternalLink, Lock, MapPin, MessageCircle, Star, TentTree } from "lucide-react";
import { Badge, Button } from "@/components/ds";
import AuthModal from "@/components/AuthModal";
import BoardHero from "@/components/BoardHero";
import { outzAccentForName } from "@/lib/outzKinds";
import { useIncidentalMap } from "@/hooks/useIncidentalMap";
const OutzMap = lazy(() => import("@/components/OutzMap"));
import { MeetingScheduler } from "@/components/ui/meeting-scheduler";
import { useAuth } from "@/context/AuthContext";
import { usePageSeo } from "@/hooks/usePageSeo";
import { shareCardUrl } from "@shared/shareCards";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { OUTZ_BUTTON_ACCENT, OUTZ_KIND_META, OUTZ_MOTIF, outzTempLabel } from "@/lib/outzKinds";
import {
  beachCheckinDateOptions,
  defaultDepartHour,
  formatBeachCheckinDateLabel,
  formatRiverBratsHour,
  formatRiverBratsWindow,
  pacificTodayDate,
} from "@shared/riverBrats";
import { outzPlacesWithCatalog, type OutzBrowseCatalogRow, type OutzSnapshot } from "@shared/outz";
import BuddyPreferenceSelect from "@/components/outz/BuddyPreferenceSelect";
import { buddyPlanLabel, type BuddyPlan, type BuddyPreference } from "@shared/outzBuddy";
import TrailMateGoals from "@/components/outz/TrailMateGoals";
import "./OutzPlace.css";

type OutzPayload = { data: OutzSnapshot };
type Checkin = {
  id: number;
  userId: number;
  arrivalHour: number;
  departHour: number;
  note?: string | null;
  displayName?: string;
  username?: string;
  isAnonymous?: boolean;
  isMine?: boolean;
  masked?: boolean;
};
type ChatPayload = {
  chatOpen: boolean;
  expiresAt: string | null;
  members: Array<{ userId: number; displayName?: string; username?: string }>;
  messages: Array<{ id: number; body: string; createdAt: string; displayName?: string; username?: string; isMine?: boolean; isAnonymous?: boolean }>;
};
type RatingPayload = { count: number; average: number | null; mine: number | null };
type WallPost = {
  mizzedId?: number;
  status?: string;
  id: number;
  updatedAt?: string | null;
  buddyPreference?: BuddyPreference | null;
  buddyPlan?: BuddyPlan | null;
  postKind: "HIKE_BUDDY" | "CAMP_BUDDY" | "LOOKING_FOR_COMPANY" | "CARPOOL" | "CARPOOL_OFFER" | "CARPOOL_REQUEST" | "MISSED_CONNECTION" | "TRIP_NOTE";
  body: string;
  tripDate: string | null;
  createdAt: string;
  displayName?: string;
  username?: string;
  isMine?: boolean;
  comments: Array<{ id: number; body: string; createdAt: string; displayName?: string; username?: string; isMine?: boolean }>;
};

const STAY_PRESENTATION: Record<string, { accent: string; label: string; logo?: string; motif: string }> = {
  "we-moon-land": { accent: "#ff1fa0", label: "QUEER STAY", motif: "adventure-map-waterfall-route.svg" },
  "bamboo-acres": { accent: "#D4FF00", label: "QUEER STAY", motif: "alpine-lake-loop-lime.svg" },
  "triangle-recreation-camp": {
    accent: "#19e3ff",
    label: "QUEER CAMPGROUND",
    logo: "/directory-logos/Triangle_Recreation_Camp.png",
    motif: "topographic-twin-summits.svg",
  },
  "umpquas-last-resort": { accent: "#ff8c00", label: "TRIP LEAD", motif: "canyon-overlook-orange.svg" },
};

function formatChatClose(expiresAt: string | null) {
  if (!expiresAt) return "Check in to open the room";
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "Chat closed";
  const hours = Math.floor(ms / 3_600_000);
  return hours > 0 ? `Open for ${hours}h more` : "Open for less than an hour";
}

type PlaceSections = { conditions: ReactNode; trip: ReactNode; directions: ReactNode; wall: ReactNode };

// Post types in normal case (Dec 14). Hike buddy and Camp buddy were valid on the server but couldn't be picked.
const POST_KIND_LABELS: Record<string, string> = {
  LOOKING_FOR_COMPANY: "Looking for company", HIKE_BUDDY: "Hike buddy", CAMP_BUDDY: "Camp buddy",
  CARPOOL_OFFER: "Offer a ride", CARPOOL_REQUEST: "Looking for a ride", MISSED_CONNECTION: "Mizzed", TRIP_NOTE: "Trip note",
};

export default function OutzPlace({placeSlug, embedded = false, boardIntent = null, initialBuddyFilter = null, initialPostBody, wallPostId, renderSections}: {renderSections?: (sections: PlaceSections) => ReactNode; wallPostId?:string; initialBuddyFilter?: BuddyPreference | null; initialPostBody?: string; placeSlug?: string; embedded?: boolean; boardIntent?: 'ride'|'missed'|'buddy'|null} = {}) {
  const [, params] = useRoute("/outzide/:placeSlug");
  const slug = placeSlug ?? params?.placeSlug;
  const { ref: mapHostRef, active: mapActive, memory: mapCameraMemory } = useIncidentalMap(true, slug ?? "outz");
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showAuth, setShowAuth] = useState(false);
  const [date, setDate] = useState(() => pacificTodayDate());
  const [selectedDates, setSelectedDates] = useState<string[]>(() => [pacificTodayDate()]);
  const [arrivalHour, setArrivalHour] = useState(10);
  const [departHour, setDepartHour] = useState(13);
  const [note, setNote] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [message, setMessage] = useState("");
  const [postKind, setPostKind] = useState<WallPost["postKind"]>(initialPostBody ? "TRIP_NOTE" : "LOOKING_FOR_COMPANY");
  const [postPlan,setPostPlan] = useState<BuddyPlan>({whoFor:"",goals:[]});
  const [editPlan,setEditPlan] = useState<BuddyPlan>({whoFor:"",goals:[]});
  const [postPreference, setPostPreference] = useState<BuddyPreference | null>(null);
  const [editPreference, setEditPreference] = useState<BuddyPreference | null>(null);
  const [buddyFilter, setBuddyFilter] = useState<BuddyPreference | null>(initialBuddyFilter);
  const activePreference = boardIntent === "buddy" ? buddyFilter : null;
  const [postBody, setPostBody] = useState(initialPostBody ?? "");
  useEffect(()=>{if(boardIntent)setPostKind(boardIntent==='ride'?'CARPOOL_REQUEST':boardIntent==='missed'?'MISSED_CONNECTION':'LOOKING_FOR_COMPANY');},[boardIntent]);
  const [editingWallPost, setEditingWallPost] = useState<number | null>(null);
  const [editWallBody, setEditWallBody] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({});
  const [hoverRating, setHoverRating] = useState<number | null>(null);

  const snapshotQuery = useQuery<OutzPayload>({
    queryKey: ["/api/outz"],
    queryFn: () => apiRequest("GET", "/api/outz").then(r => r.json()),
  });
  const {data: photoCatalog} = useQuery<{places:(OutzBrowseCatalogRow&{photo?:OutzPhotoData})[]}>({queryKey:['/outzide-map/places.json'],queryFn:()=>apiRequest('GET','/outzide-map/places.json?v=20261017-sculpted-v3').then(r=>r.json()),staleTime:3600_000});
  const snapshot = snapshotQuery.data?.data;
  const place = outzPlacesWithCatalog(snapshot,photoCatalog?.places||[]).find(p=>p.slug===slug)??null;
  const fullCatalogSite=photoCatalog?.places.find(p=>p.id===place?.id);
  const placeId = place?.id ?? null;
  const photo = photoCatalog?.places.find(row=>row.id===placeId)?.photo;

  /* The place contract carries no conditions or coordinates, so pull the full
     record when this listing is a featured destination or a catalog site. */
  const destination = snapshot?.destinations.find(entry => entry.id === placeId) ?? null;
  const catalogSite = snapshot?.catalog.find(entry => entry.id === placeId) ?? null;
  const stay = snapshot?.communityStays.find(entry => entry.id === placeId) ?? null;
  const stayPresentation = stay ? STAY_PRESENTATION[stay.id] ?? { accent: "#ff8c00", label: "TRIP LEAD", motif: "adventure-map-river-pass.svg" } : null;
  const coords: [number, number] | null = destination
    ? [destination.lat, destination.lng]
    : catalogSite
      ? [catalogSite.lat, catalogSite.lng]
      : stay?.lat != null && stay.lng != null
        ? [stay.lat, stay.lng]
        : fullCatalogSite?.lat != null && fullCatalogSite.lng != null ? [fullCatalogSite.lat,fullCatalogSite.lng] : null;
  const meta = place ? OUTZ_KIND_META[place.kind] : null;

  const checkinKey = ["/api/outz/checkins", placeId, date,user?.id] as const;
  const checkinsQuery = useQuery<Checkin[]>({
    queryKey: checkinKey,
    queryFn: () => apiRequest("GET", `/api/outz/checkins?place=${encodeURIComponent(placeId!)}&date=${encodeURIComponent(date)}`).then(r => r.json()),
    enabled: Boolean(placeId),
  });
  const checkins = Array.isArray(checkinsQuery.data) ? checkinsQuery.data : [];
  const mine = checkins.find(checkin => checkin.isMine);
  const chatKey = ["/api/outz/chat", placeId,user?.id] as const;
  const chatQuery = useQuery<ChatPayload>({
    queryKey: chatKey,
    queryFn: () => apiRequest("GET", `/api/outz/chat?place=${encodeURIComponent(placeId!)}`).then(r => r.json()),
    enabled: Boolean(placeId && user),
    refetchInterval: query => query.state.data?.chatOpen ? 8_000 : false,
  });
  const chatOpenForMe = Boolean(chatQuery.data?.chatOpen);
  const desk = useChatModeration(`/api/outz/chat/moderation?place=${encodeURIComponent(placeId!)}`,chatOpenForMe,chatQuery.data?.messages??[],chatQuery.refetch);
  const ratingKey = ["/api/outz/rating", placeId,user?.id] as const;
  const ratingQuery = useQuery<RatingPayload>({
    queryKey: ratingKey,
    queryFn: () => apiRequest("GET", `/api/outz/rating?place=${encodeURIComponent(placeId!)}`).then(r => r.json()),
    enabled: Boolean(placeId),
  });
  const wallKey = ["/api/outz/wall", placeId,user?.id] as const;
  const wallQuery = useQuery<WallPost[]>({
    queryKey: [...wallKey, wallPostId ?? null, activePreference],
    queryFn: () => apiRequest("GET", `/api/outz/wall?place=${encodeURIComponent(placeId!)}` +
      (wallPostId ? "&post=" + encodeURIComponent(wallPostId) : "") +
      (activePreference ? "&buddyPreference=" + encodeURIComponent(activePreference) : "")).then(r => r.json()),
    enabled: Boolean(placeId),
  });
  const linkedPost=useRef<HTMLElement|null>(null);
  const lastFocused=useRef<string|null>(null);
  useEffect(()=>{
    const target=linkedPost.current;
    if(target && wallPostId && lastFocused.current!==wallPostId){
      lastFocused.current=wallPostId;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"center"});
    }
  },[wallQuery.data,wallPostId,boardIntent]);
  const visibleWallPosts=(wallQuery.data||[]).filter(post=>!boardIntent||outzBoardIntent(post.postKind)===boardIntent);
  const followKey = ["/api/outz/follow", placeId,user?.id] as const;
  const followQuery = useQuery<{ isFollowing: boolean }>({
    queryKey: followKey,
    queryFn: () => apiRequest("GET", `/api/outz/follow?place=${encodeURIComponent(placeId!)}`).then(r => r.json()),
    enabled: Boolean(placeId && user),
  });
  const updateFollow = useMutation({
    mutationFn: (next: boolean) => apiRequest(next ? "POST" : "DELETE", "/api/outz/follow", { placeId }).then(r => r.json() as Promise<{ isFollowing: boolean }>),
    onSuccess: data => {
      queryClient.setQueryData(followKey, data);
      void queryClient.invalidateQueries({queryKey:["/api/outz/board/counts"]});
      void queryClient.invalidateQueries({queryKey:["/api/hearts"]});
      void queryClient.invalidateQueries({queryKey:["/api/card-notifications"]});
      queryClient.invalidateQueries({ queryKey: ["/api/hub/feed"] }); void queryClient.invalidateQueries({ queryKey: ["/api/hub/feed/head"] });
      toast({ title: data.isFollowing ? "Following destination" : "Destination unfollowed", description: data.isFollowing ? "New wall posts will appear in your Hub." : undefined });
    },
    onError: err => toast({ title: "Couldn’t update follow", description: parseApiError(err, "Try again in a moment."), variant: "destructive" }),
  });

  const dates = useMemo(() => beachCheckinDateOptions(), []);
  const saveCheckin = useMutation({
    mutationFn: () => apiRequest("POST", "/api/outz/checkins", { placeId, dates: selectedDates, arrivalHour, departHour, note, isAnonymous: anonymous }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/outz/checkins", placeId] });
      queryClient.invalidateQueries({ queryKey: chatKey });
      const dayCount = selectedDates.length;
      toast({
        title: anonymous ? "You’re in the chat, anonymously" : "You’re in the chat",
        description: anonymous
          ? `You chat under a room-only alias on ${dayCount === 1 ? "that day" : `${dayCount} days`}. Your profile stays out of the room.`
          : `Your ${dayCount === 1 ? "day is" : `${dayCount} days are`} saved. Say hi when you’re ready.`,
      });
    },
    onError: () => toast({ title: "Couldn’t save check-in", description: "Try again in a moment.", variant: "destructive" }),
  });
  const uncheck = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/outz/checkins/${mine?.id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/outz/checkins", placeId] });
      queryClient.invalidateQueries({ queryKey: chatKey });
    },
  });
  const sendMessage = useMutation({
    mutationFn: () => apiRequest("POST", "/api/outz/chat", { placeId, date, body: message }),
    onSuccess: () => {
      setMessage("");
      queryClient.invalidateQueries({ queryKey: chatKey });
    },
    onError: () => toast({ title: "Couldn’t send message", description: "Check in first, then try again.", variant: "destructive" }),
  });
  const saveRating = useMutation({
    mutationFn: (rating: number) => apiRequest("POST", "/api/outz/rating", { placeId, rating }).then(r => r.json()),
    onSuccess: (nextRating: RatingPayload) => {
      queryClient.setQueryData(ratingKey, nextRating);
      toast({ title: "OUTZide review saved", description: "Your trip rating now counts in the community score." });
    },
    onError: () => toast({ title: "Couldn’t save rating", description: "Try again in a moment.", variant: "destructive" }),
  });
  const createWallPost = useMutation({
    mutationFn: () => apiRequest("POST", "/api/outz/wall", { placeId, postKind, body: postBody, tripDate: date,
      buddyPlan: outzBoardIntent(postKind) === "buddy" ? postPlan : undefined,
      buddyPreference: outzBoardIntent(postKind) === "buddy" ? postPreference : undefined }).then(r => r.json()),
    onSuccess: () => {
      setPostBody("");
      setPostPreference(null);
      setPostPlan({whoFor:"",goals:[]});
      if (activePreference && activePreference !== postPreference) setBuddyFilter(null);
      queryClient.invalidateQueries({ queryKey: ["/api/missed-connections"] }); queryClient.invalidateQueries({ queryKey: ["/api/missed-connections/mine"] }); queryClient.invalidateQueries({ queryKey: wallKey }); queryClient.invalidateQueries({ queryKey: ["/api/outz/board"] }); queryClient.invalidateQueries({queryKey:["/api/outz/board/counts"]}); void queryClient.invalidateQueries({queryKey:["/api/outz/buddies"]}); queryClient.invalidateQueries({queryKey:["/api/card-notifications"]});
    },
    onError: () => toast({ title: "Couldn’t post to the wall", description: "Try again in a moment.", variant: "destructive" }),
  });
  const editWallPost = useMutation({
    mutationFn: ({ id, body, buddyPreference }: { id: number; body: string; buddyPreference?: BuddyPreference | null }) =>
      apiRequest("PATCH", `/api/outz/wall/${id}`, { body, buddyPreference, buddyPlan: buddyPreference === undefined ? undefined : editPlan }),
    onSuccess: () => {
      if (activePreference && activePreference !== editPreference) setBuddyFilter(null);
      setEditingWallPost(null); queryClient.invalidateQueries({ queryKey: ["/api/missed-connections"] }); queryClient.invalidateQueries({ queryKey: ["/api/missed-connections/mine"] }); queryClient.invalidateQueries({ queryKey: wallKey }); queryClient.invalidateQueries({ queryKey: ["/api/outz/board"] }); queryClient.invalidateQueries({queryKey:["/api/outz/board/counts"]}); void queryClient.invalidateQueries({queryKey:["/api/outz/buddies"]}); queryClient.invalidateQueries({queryKey:["/api/card-notifications"]}); toast({ title: "Trip post updated" }); },
    onError: err => toast({ title: "Couldn’t update post", description: parseApiError(err, "Try again in a moment."), variant: "destructive" }),
  });
  const removeWallPost = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/outz/wall/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/missed-connections"] }); queryClient.invalidateQueries({ queryKey: ["/api/missed-connections/mine"] }); queryClient.invalidateQueries({ queryKey: wallKey }); queryClient.invalidateQueries({ queryKey: ["/api/outz/board"] }); queryClient.invalidateQueries({queryKey:["/api/outz/board/counts"]}); void queryClient.invalidateQueries({queryKey:["/api/outz/buddies"]}); queryClient.invalidateQueries({queryKey:["/api/card-notifications"]}); toast({ title: "Trip post removed" }); },
    onError: err => toast({ title: "Couldn’t remove post", description: parseApiError(err, "Try again in a moment."), variant: "destructive" }),
  });
  // A private way to answer a Trail Mate post (Dec 14): goes to the poster's Inbox, not the public wall.
  const [privateSent, setPrivateSent] = useState<Record<number, boolean>>({});
  const answerPrivately = useMutation({
    mutationFn: ({ postId, body }: { postId: number; body: string }) => apiRequest("POST", `/api/outz/wall/${postId}/interest`, { body }).then(r => r.json()),
    onSuccess: (_result, variables) => {
      setPrivateSent(current => ({ ...current, [variables.postId]: true }));
      setCommentDrafts(current => ({ ...current, [variables.postId]: "" }));
      queryClient.invalidateQueries({queryKey:["/api/messages/sent"]});
      toast({ title: "Sent privately", description: "It's in their Inbox. Replies land in yours." });
    },
    onError: err => toast({ title: "Couldn’t send", description: parseApiError(err, "Try again in a moment."), variant: "destructive" }),
  });
  const createComment = useMutation({
    mutationFn: ({ postId, body }: { postId: number; body: string }) => apiRequest("POST", `/api/outz/wall/${postId}/comments`, { body }).then(r => r.json()),
    onSuccess: (_result, variables) => {
      setCommentDrafts(current => ({ ...current, [variables.postId]: "" }));
      if (_result?.threadId) {
        queryClient.invalidateQueries({queryKey:["/api/messages/sent"]});
        toast({title:"Private reply sent",description:"Open Inbox to share a name. Profiles stay private until you both agree."});
      }
      queryClient.invalidateQueries({ queryKey: ["/api/missed-connections"] }); queryClient.invalidateQueries({ queryKey: ["/api/missed-connections/mine"] }); queryClient.invalidateQueries({ queryKey: wallKey }); queryClient.invalidateQueries({ queryKey: ["/api/outz/board"] }); queryClient.invalidateQueries({queryKey:["/api/outz/board/counts"]}); void queryClient.invalidateQueries({queryKey:["/api/outz/buddies"]}); queryClient.invalidateQueries({queryKey:["/api/card-notifications"]});
    },
    onError: () => toast({ title: "Couldn’t post comment", description: "Try again in a moment.", variant: "destructive" }),
  });

  usePageSeo(
    place ? `${place.name} · Outzide | Zaylist` : "Outzide place | Zaylist",
    place ? `${place.detail} Check in and join the group chat for this Outzide destination.` : "Outzide destination check-in and group chat.",
    { skip: embedded, image: shareCardUrl("outzide"), imageAlt: "Outzide by Zaylist · explore the Northwest" },
  );

  if (snapshotQuery.isError && !place) {
    return <PageRecovery section="Outzide" title="We couldn’t load this destination." description="The destination details aren’t loading right now. Try again, or explore the Northwest map." href="/outzide" label="Explore Outzide" missing={false} retry={() => { void snapshotQuery.refetch(); }} />;
  }

  if (!snapshotQuery.isLoading && photoCatalog && !place) {
    return <PageRecovery section="Outzide" title="This spot isn’t at this address." description="The destination link may have changed. Head back to the Northwest map to browse trails, beaches, and places to stay." href="/outzide" label="Explore Outzide" />;
  }

  const alert = destination?.alerts[0] ?? null;
  const officialNotice = destination?.officialNotice ?? null;

  const identity = stay && stayPresentation ? (
        <header className="outz-stay-hero">
          <img className="outz-stay-hero__terrain" src={`${OUTZ_MOTIF}/${stayPresentation.motif}`} alt="" aria-hidden="true" />
          <div className="outz-stay-hero__copy">
            <div className="outz-stay-hero__crumb"><Link href="/">Zaylist</Link><span>/</span><Link href="/outzide">OUTZ</Link><span>/</span>{stayPresentation.label}</div>
            <div className="outz-stay-hero__brand pdx-glass-card pdx-glass-rebind">
              {stayPresentation.logo
                ? <div className="outz-stay-hero__logo-well"><img src={stayPresentation.logo} alt={`${stay.name} logo`} /></div>
                : <div className="outz-stay-hero__wordmark" aria-hidden="true">{stay.name}</div>}
              <div className="outz-stay-hero__identity">
                <span>{stayPresentation.label} · OUTZ</span>
                <h1>{stay.name}</h1>
                <p>{stay.detail}</p>
              </div>
            </div>
            <div className="outz-stay-hero__meta">
              <span><MapPin size={15} aria-hidden="true" />{stay.region}</span>
              <span><TentTree size={15} aria-hidden="true" />{stay.kind === "campground" ? "Campground" : "Outdoor stay"}</span>
              <a href={stay.officialUrl} target="_blank" rel="noreferrer">Operator site <ExternalLink size={14} aria-hidden="true" /></a>
            </div>
          </div>
        </header>
      ) : (
        <div className="outz-hero">
          {photo ? <><OutzPhoto photo={photo} className="outz-hero__photo" /><p className="outz-hero__photo-credit">Photo: <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer">{photo.author}</a> · <a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">{photo.license}</a> · Color & graphic treatment</p></> : <img className="outz-hero__art" src={`${OUTZ_MOTIF}/adventure-map-alpine-waypoints.svg`} alt="" aria-hidden="true" />}
          <BoardHero
            accent="orange"
            kicker={
              <span className="outz-hero__crumb">
                <Link href="/">Zaylist</Link>
                <span className="outz-hero__crumb-sep" aria-hidden="true">/</span>
                <Link href="/outzide">OUTZ</Link>
              </span>
            }
            title={place?.name || "Loading place"}
            lede={place?.detail || "Loading official destination details."}
          />
        </div>
      );
  const directions = (<div className="outz-place__where">
          {coords && snapshot
            ? <div ref={mapHostRef} className="outz-place__map">
                {mapActive && <Suspense fallback={<span role="status">Loading map…</span>}><OutzMap key={slug}
                  cameraMemory={mapCameraMemory}
                  destinations={destination ? [destination] : []}
                  catalog={catalogSite ? [catalogSite] : []}
                  stays={stay ? [stay] : []}
                  center={coords}
                  zoom={stay && !destination && !catalogSite ? 9 : 11}
                  minimal
                  accent={place ? outzAccentForName(place.name, place.kind) : null}
                /></Suspense>}
              </div>
            : null}
          <p className="outz-place__map-note">
            {coords
              ? stay ? "The pin shows the public town or region. Get the exact arrival details from the operator." : "Pin is the official record's published point, not a guaranteed trailhead or parking entrance."
              : stay ? "This stay keeps its visitor location private. Contact the operator before making the trip." : "This listing has no published coordinates. Use the official page for directions and parking."}
          </p>
        </div>);
  const conditions = (<>
    {(!renderSections || stay) && identity}
      <section className="outz-section outz-place__brief" aria-label="Before you go">
        <img className="outz-section__art outz-section__art--right" src={`${OUTZ_MOTIF}/topographic-canyon-pass.svg`} alt="" aria-hidden="true" />
        <div className={`outz-place__facts${stay ? " outz-place__facts--stay" : ""}`}>
          <div className="outz-place__tags">
            {meta ? <Badge color={embedded ? "var(--oz-category)" : meta.color} variant="outline">{outzCategoryLabel(fullCatalogSite?.kind,meta.label)}</Badge> : null}
            <Badge variant="paper">{place?.sourceName}</Badge>
            {placeId ? <button className="outz-place__follow" type="button" aria-pressed={!!followQuery.data?.isFollowing} disabled={updateFollow.isPending || (!!user && followQuery.isPending)} onClick={() => user ? updateFollow.mutate(!followQuery.data?.isFollowing) : setShowAuth(true)}><Bell size={16} aria-hidden="true" />{followQuery.data?.isFollowing ? "Following" : "Follow destination"}</button> : null}
          </div>

          {destination ? (
            <dl className="outz-place__readings">
              <div><dt>Temp</dt><dd>{outzTempLabel(destination.airTempF)}</dd></div>
              <div className="outz-place__forecast"><dt>Forecast</dt><dd>{destination.forecast || "–"}</dd></div>
              <div><dt>Wind</dt><dd>{destination.wind || "–"}</dd></div>
            </dl>
          ) : null}

          {stay ? <div className="outz-stay-facts">
              <article><span>Before you go</span><p>{stay.accessNote}</p></article>
              <article><span>Why it’s here</span><p>{stay.inclusionNote}</p></article>
            </div> : officialNotice
            ? <div className="outz-place__alert outz-place__alert--bad"><strong>Official closure:</strong><span>{officialNotice.summary} <a href={officialNotice.sourceUrl} target="_blank" rel="noreferrer">Verify with Oregon Parks <ArrowUpRight size={14} aria-hidden="true" /></a></span></div>
            : alert
            ? <div className="outz-place__alert outz-place__alert--bad"><strong><TriangleAlert size={16} aria-hidden="true" /> Alert:</strong><span>{alert.headline}</span></div>
            : destination
              ? <div className="outz-place__alert outz-place__alert--warn"><strong>Check current alerts before travel.</strong><span>No alert is shown in this snapshot. That is not confirmation of safe access or current NWS status. Confirm with the official source.</span></div>
              : <div className="outz-place__alert outz-place__alert--warn"><strong>No live conditions for this listing.</strong><span>Confirm access, reservations, and closures on the official page before you drive.</span></div>}

          <p className="outz-place__official">
            {place?.sourceStatus ? <><span>{stay ? "Listing review" : "Official status"}</span> {place.sourceStatus}</> : null}
            {officialNotice ? <small> Official source checked {officialNotice.checkedAt}; recheck after {new Date(officialNotice.expiresAt).toLocaleDateString()}.</small> : null}
            {place?.officialUrl
              ? <a href={place.officialUrl} target="_blank" rel="noreferrer">Official details <ArrowUpRight size={14} aria-hidden="true" /></a>
              : <em>Official source has no direct visitor page.</em>}
          </p>
        </div>

        {!renderSections && directions}
      </section>
  </>);
  const trip = (
<section className={`outz-section outz-community${stay ? " outz-community--stay" : ""}`} aria-labelledby="outz-checkin-heading">
        <div className="outz-community__head">
          <p>{stay ? `${stayPresentation?.label} · COMMUNITY` : "YOUR TRIP"}</p>
          <h2 id="outz-checkin-heading">Check in. <span>You’re in the chat.</span></h2>
          <div className="outz-community__lede">Pick one or more days, say roughly when you’ll be there, and meet the other people making the trip. One destination room stays open through your last selected day.</div>
        </div>
        <div className="outz-community__pulse pdx-glass-rebind"><i aria-hidden="true" /><span>{checkins.length ? `${checkins.length} ${checkins.length === 1 ? "person is" : "people are"} going ${formatBeachCheckinDateLabel(date).toLowerCase()}` : `Be the first to check in for ${formatBeachCheckinDateLabel(date).toLowerCase()}`} · chat opens the moment you check in</span></div>
        <div className="outz-place__social-grid">
          <div className="outz-checkin outz-panel pdx-glass-card pdx-glass-rebind">
            <div className="outz-checkin__eyebrow">{checkins.length} going {formatBeachCheckinDateLabel(date).toLowerCase()}</div>
            {mine ? <div className="outz-checkin__mine"><strong>{mine.isAnonymous ? "Anonymous" : "You"} · {formatRiverBratsWindow(mine.arrivalHour, mine.departHour)}</strong><button type="button" onClick={() => uncheck.mutate()} disabled={uncheck.isPending}>Uncheck {formatBeachCheckinDateLabel(date)}</button></div> : null}
            <MeetingScheduler
              title="Plan this OUTZide check-in"
              allowedDates={dates}
              selectedDates={selectedDates}
              arrivalHour={arrivalHour}
              departHour={departHour}
              anonymous={anonymous}
              formatHour={formatRiverBratsHour}
              onDatesChange={values => { setSelectedDates(values); if (values[0]) setDate(values[0]); }}
              onArrivalChange={hour => { setArrivalHour(hour); setDepartHour(current => Math.max(current, defaultDepartHour(hour))); }}
              onDepartChange={setDepartHour}
              onAnonymousChange={setAnonymous}
              onSchedule={() => user ? saveCheckin.mutate() : setShowAuth(true)}
              pending={saveCheckin.isPending}
              accent={OUTZ_BUTTON_ACCENT[meta?.color || "cyan"]}
            />
            <label className="outz-field"><span>Optional note</span><input type="text" value={note} maxLength={80} placeholder="e.g. bringing a stove" onChange={event => setNote(event.target.value)} /></label>
            <div className="outz-checkin__people">{checkins.map(checkin => <span key={checkin.id}>{checkin.masked ? "Anonymous" : checkin.displayName || checkin.username || "Member"}</span>)}</div>
          </div>

          <section className={`outz-group-chat outz-panel pdx-glass-card pdx-glass-rebind${chatOpenForMe ? " outz-group-chat--open" : ""}`} aria-label={`${place?.name || "OUTZ"} group chat`}>
            <div className="outz-group-chat__head"><MessageCircle size={18} /><div><strong>{place?.name || "OUTZ"} · Group chat</strong><span>{chatOpenForMe ? formatChatClose(chatQuery.data?.expiresAt ?? null) : "Check in to enter"}</span></div></div>
            {!chatOpenForMe ? <div className="outz-group-chat__locked"><Lock size={22} /><p>Your group chat opens as soon as you check in with your profile.</p></div> : <>
              {desk.panel}
              <div className="outz-group-chat__members">{chatQuery.data?.members.length ? `${chatQuery.data.members.length} in chat` : "You’re first in the room"}</div>
              <div className="outz-group-chat__thread">{chatQuery.data?.messages.length ? chatQuery.data.messages.map(chat => <p key={chat.id} className={chat.isMine ? "is-mine" : ""}><strong>{chat.isMine ? (chat.isAnonymous ? "You (anonymous)" : "You") : chat.displayName || chat.username || "Member"}</strong>{chat.body}</p>) : <p className="outz-group-chat__empty">You’re in. Say hi to everyone heading here this week.</p>}</div>
              <form onSubmit={event => { event.preventDefault(); if (!desk.muted && message.trim()) sendMessage.mutate(); }}><label><span className="sr-only">Message the group</span><input type="text" disabled={desk.muted} value={message} maxLength={500} placeholder="Say hi to the group" onChange={event => setMessage(event.target.value)} /></label><Button type="submit" variant="solid" accent="cyan" size="sm" disabled={desk.muted || sendMessage.isPending || !message.trim()}>SEND</Button></form>
            </>}
          </section>
        </div>
      </section>
  );
  const wall = (
<section className="outz-section" aria-labelledby="outz-wall-heading">
        <img className="outz-section__art outz-section__art--right" src={`${OUTZ_MOTIF}/adventure-map-river-pass.svg`} alt="" aria-hidden="true" />
        <div className="outz-place__section-head outz-place__section-head--wall">
          {!embedded&&<p>Destination wall</p>}
          <h2 id="outz-wall-heading">{embedded ? "Wall" : "Find your ride. Find your people."}</h2>
          {!embedded&&<span>Trip plans, trail partners, and carpools. Community context, never official access or safety information.</span>}
        </div>
        <div className="outz-place__wall-grid">
          <div>
            <details className="outz-write-post" open={!embedded||!!boardIntent||!!initialPostBody||undefined}>
              <summary>Write a post</summary>
            <div className="outz-wall-composer outz-panel pdx-glass-card pdx-glass-rebind">
              <div className="outz-pillrow outz-pillrow--display outz-pillrow--lime" role="group" aria-label="Post type">
                {(["LOOKING_FOR_COMPANY", "HIKE_BUDDY", "CAMP_BUDDY", "CARPOOL_OFFER", "CARPOOL_REQUEST", "MISSED_CONNECTION", "TRIP_NOTE"] as const).filter(kind=>!boardIntent||outzBoardIntent(kind)===boardIntent).map(kind => <button type="button" key={kind} className={postKind === kind ? "is-active" : ""} onClick={() => setPostKind(kind)}>{POST_KIND_LABELS[kind]}</button>)}
              </div>
              <label><span className="sr-only">Your destination post</span><textarea value={postBody} maxLength={500} placeholder={postKind.startsWith("CARPOOL") ? "Where are you leaving from, and when?" : postKind === "LOOKING_FOR_COMPANY" ? "What kind of company are you looking for?" : postKind === "MISSED_CONNECTION" ? "Where and when did you cross paths?" : "Share a useful trip note."} onChange={event => setPostBody(event.target.value)} /></label>
              {outzBoardIntent(postKind) === "buddy" && <BuddyPreferenceSelect value={postPreference} onChange={setPostPreference} />}
              {outzBoardIntent(postKind) === "buddy" && <TrailMateGoals plan={postPlan} change={setPostPlan}/>}
              {postKind.startsWith("CARPOOL") && <p>{RIDEZ_PUBLIC_POST_NOTICE}</p>}
              <div className="outz-wall-composer__foot"><span>For {formatBeachCheckinDateLabel(date)}</span><Button variant="solid" accent="lime" size="sm" disabled={createWallPost.isPending || !postBody.trim()} onClick={() => user ? createWallPost.mutate() : setShowAuth(true)}>{createWallPost.isPending ? "POSTING" : "POST TO WALL"}</Button></div>
            </div>
            </details>
            <div className="outz-wall-feed">
              {boardIntent === "buddy" && <BuddyPreferenceSelect filter value={buddyFilter} onChange={setBuddyFilter} />}
              {visibleWallPosts.length ? visibleWallPosts.map(post => <article className="outz-wall-post outz-panel pdx-glass-card pdx-glass-rebind" key={post.id} data-modal-initial-focus={String(post.id)===wallPostId?true:undefined} ref={String(post.id)===wallPostId?linkedPost:undefined} tabIndex={String(post.id)===wallPostId?-1:undefined}>
                <header><span>{post.postKind.replaceAll("_", " ")}</span><time dateTime={post.createdAt}>{post.tripDate ? formatBeachCheckinDateLabel(post.tripDate) : "Trip note"}</time></header>
                {editingWallPost === post.id ? <form className="outz-buddy-edit" onSubmit={event => {
                  event.preventDefault();
                  editWallPost.mutate({ id: post.id, body: editWallBody.trim(), buddyPreference: outzBoardIntent(post.postKind) === "buddy" ? editPreference : undefined });
                }}>
                  <label><span className="sr-only">Edit your trip post</span><textarea value={editWallBody} maxLength={500} onChange={event => setEditWallBody(event.target.value)} required/></label>
                  {outzBoardIntent(post.postKind) === "buddy" && <BuddyPreferenceSelect value={editPreference} onChange={setEditPreference} />}
                  {outzBoardIntent(post.postKind) === "buddy" && <TrailMateGoals plan={editPlan} change={setEditPlan}/>}
                  <Button type="submit" size="sm" disabled={editWallPost.isPending || !editWallBody.trim()}>SAVE</Button><Button type="button" size="sm" onClick={() => setEditingWallPost(null)}>CANCEL</Button>
                </form> : <>
                  {post.buddyPreference && <strong className="outz-buddy-tag">{post.buddyPreference}</strong>}
                  {post.buddyPlan && <p className="outz-buddy-tag">{buddyPlanLabel(post.buddyPlan)}</p>}
                  <p>{post.body}</p>
                </>}
                <small>{post.isMine ? "You" : post.displayName || post.username || "Member"}{post.updatedAt ? " · edited" : ""}</small>
                {post.isMine ? <div className="outz-wall-post__actions"><Button size="sm" onClick={() => { setEditingWallPost(post.id); setEditWallBody(post.body); setEditPreference(post.buddyPreference ?? null); setEditPlan(post.buddyPlan ?? {whoFor:"",goals:[]}); }}>EDIT</Button><Button size="sm" disabled={removeWallPost.isPending} onClick={() => removeWallPost.mutate(post.id)}>REMOVE</Button></div> : null}
                {post.comments.length ? <div className="outz-wall-post__comments">{post.comments.map(comment => <p key={comment.id}><strong>{comment.isMine ? "You" : comment.displayName || comment.username || "Member"}</strong>{comment.body}</p>)}</div> : null}
                {!post.isMine && outzBoardIntent(post.postKind) === "buddy" && (privateSent[post.id]
                  ? <p className="outz-wall-post__private" role="status">Sent privately. Check your Inbox for a reply.</p>
                  : <div className="outz-wall-post__actions"><Button size="sm" disabled={answerPrivately.isPending}
                      onClick={() => user ? answerPrivately.mutate({ postId: post.id, body: (commentDrafts[post.id] || "").trim() }) : setShowAuth(true)}>
                      I'M IN · MESSAGE PRIVATELY</Button></div>)}
                {post.postKind === "MISSED_CONNECTION" && post.status === "EXPIRED"
                  ? post.isMine && post.mizzedId ? <MizzedRenewButton postId={post.mizzedId} /> : <p>Expired. New replies are closed.</p>
                  : post.postKind === "MISSED_CONNECTION" && post.isMine ? null :
                <form onSubmit={event => { event.preventDefault(); const body = commentDrafts[post.id]?.trim(); if (body) user ? createComment.mutate({ postId: post.id, body }) : setShowAuth(true); }}><label><span className="sr-only">{post.postKind === "MISSED_CONNECTION" ? "Anonymous private reply" : "Reply to this post"}</span><input type="text" value={commentDrafts[post.id] || ""} maxLength={300} placeholder={post.postKind === "MISSED_CONNECTION" ? "Anonymous private reply" : "Reply"} onChange={event => setCommentDrafts(current => ({ ...current, [post.id]: event.target.value }))} /></label><Button type="submit" size="sm" disabled={createComment.isPending || !(commentDrafts[post.id] || "").trim()}>{post.postKind === "MISSED_CONNECTION" ? "Reply privately" : "REPLY"}</Button></form>}
              </article>) : <div className="outz-wall-empty">{wallQuery.isPending?"Loading destination posts…":wallQuery.isError?"Destination posts could not load. Please try again.":activePreference?"No Buddy posts match this preference.":boardIntent?"No posts in this category yet.":"No trip posts yet. Be the one who gets the plan moving."}</div>}
            </div>
          </div>
          <aside className="outz-rating outz-panel pdx-glass-card pdx-glass-rebind" aria-labelledby="outz-rating-heading">
            <div className="outz-rating__head">
              <div>
                <p>Community signal</p>
                <h3 id="outz-rating-heading">OUTZide reviews</h3>
              </div>
              <span className="outz-rating__count">{ratingQuery.data?.count || 0} {(ratingQuery.data?.count || 0) === 1 ? "rating" : "ratings"}</span>
            </div>
            <div className="outz-rating__summary">
              <strong>{ratingQuery.data?.average == null ? "–" : ratingQuery.data.average.toFixed(1)}<small>/5</small></strong>
              <div className="outz-rating__average-stars" aria-hidden="true">
                {[1, 2, 3, 4, 5].map(star => (
                  <Star key={star} size={18} className={(ratingQuery.data?.average || 0) >= star - 0.5 ? "is-filled" : ""} />
                ))}
              </div>
              <span>{ratingQuery.data?.count ? `From ${ratingQuery.data.count} community ${ratingQuery.data.count === 1 ? "trip" : "trips"}` : "Be the first to rate this trip"}</span>
            </div>
            <div className="outz-rating__rule" />
            <div className="outz-rating__prompt">
              <strong>{ratingQuery.data?.mine ? "Your rating" : "How was your trip?"}</strong>
              <span>{hoverRating ? `${hoverRating} out of 5` : ratingQuery.data?.mine ? `You rated this ${ratingQuery.data.mine} out of 5` : "Choose a star to share your signal"}</span>
            </div>
            <div className="outz-rating__stars" role="group" aria-label={`Rate ${place?.name || "this destination"} from one to five`} onMouseLeave={() => setHoverRating(null)}>
              {[1, 2, 3, 4, 5].map(star => {
                const activeRating = hoverRating ?? ratingQuery.data?.mine ?? 0;
                return <button
                  type="button"
                  key={star}
                  className={activeRating >= star ? "is-selected" : ""}
                  aria-pressed={(ratingQuery.data?.mine || 0) === star}
                  aria-label={`${star} out of 5`}
                  disabled={saveRating.isPending}
                  onMouseEnter={() => setHoverRating(star)}
                  onFocus={() => setHoverRating(star)}
                  onBlur={() => setHoverRating(null)}
                  onClick={() => user ? saveRating.mutate(star) : setShowAuth(true)}
                ><Star size={26} aria-hidden="true" /></button>;
              })}
            </div>
            <small>Community experience only. Always confirm current access, conditions, and reservations with the official source.</small>
          </aside>
        </div>
      </section>
  );
  return (
    <div
      className={`zine-page board-page outz-surface outz-place pdx-glass-rebind${embedded ? " outz-place--embedded" : ""}`}
      style={meta ? ({ "--c": stayPresentation?.accent ?? meta.accent, "--outz-c": stayPresentation?.accent ?? meta.accent } as React.CSSProperties) : undefined}
    >
      <div className="outz-surface__terrain" aria-hidden="true" />
      <img className="outz-surface__topo" src={`${OUTZ_MOTIF}/topographic-ridge-basin-amber.svg`} alt="" aria-hidden="true" />

      {renderSections ? renderSections({conditions, directions, trip, wall}) : <>{conditions}{trip}{wall}</>}
      {showAuth ? <AuthModal portalTargetSelector={embedded ? ".outz-native-dialog" : undefined} onClose={() => setShowAuth(false)} /> : null}
    </div>
  );
}
