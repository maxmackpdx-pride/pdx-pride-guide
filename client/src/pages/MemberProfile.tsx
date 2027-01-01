import { DrawerCard, InDrawer } from "@/components/cards/CardStage";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import PageRecovery from "@/components/PageRecovery";
import { DEFAULT_PROFILE_ACCENT } from "@shared/profileConstants";
import { profileShareImagePath } from "@shared/profileShare";
import { Suspense, useContext, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useRoute, useSearch } from "wouter";
import MemberCard from "@/components/profile/MemberCard";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, parseApiError, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { usePageSeo } from "@/hooks/usePageSeo";
import { useEventRsvp } from "@/hooks/useEventRsvp";
import BoardLoadingState from "@/components/BoardLoadingState";
import { lazyWithReload } from "@/lib/lazyWithReload";
const StagedEvent = lazyWithReload(() => import("@/components/events/EventzExpanded"));
const EventModal = lazyWithReload(() => import("@/components/EventModal"));
import type { PlaceModalOriginRect } from "@/components/PlaceModal";
const PlaceModal = lazyWithReload(() => import("@/components/PlaceModal"));
const AuthModal = lazyWithReload(() => import("@/components/AuthModal"));
import type { Event } from "@shared/schema";
import type { Business } from "@/pages/Directory";
import type { MemberProfileData, ProfileTop8Entry } from "./profile/types";
import {
  normalizePublicProfile,
  pickTheBigOne,
} from "@/components/profile/normalizePublicProfile";
import ProfileHero from "@/components/profile/ProfileHero";
import ProfileStatStrip from "@/components/profile/ProfileStatStrip";
import ProfileMarquee from "@/components/profile/ProfileMarquee";
import ProfileDeferred from "@/components/profile/ProfileDeferred";
import { useAuth } from "@/context/AuthContext";
import ProfileTop8 from "@/components/profile/ProfileTop8";
const Top8Editor = lazyWithReload(() => import("@/components/profile/Top8Editor"));
import HostingPanel from "@/components/profile/HostingPanel";
import TheBigOne from "@/components/profile/TheBigOne";
import GoingRail from "@/components/profile/GoingRail";
const OutzAdventures = lazyWithReload(() => import("@/components/profile/OutzAdventures"));
import ProfileCollection from "@/components/profile/ProfileCollection";
const ProfileEditDrawer = lazyWithReload(() => import("@/components/profile/ProfileEditDrawer"));
import UpdatesPanel from "@/components/profile/UpdatesPanel";
import ProfileFooter from "@/components/profile/ProfileFooter";
import SafetyGuide from "@/components/SafetyGuide";
import { trackProductEvent } from "@/lib/analytics";
import {
  chipsForEvent,
  summaryForEvent,
  type AttendanceSummaryMap,
} from "@/components/profile/mapAttendancePreviewToChips";
const MessageModal = lazyWithReload(() => import("./profile/MessageModal"));
import ProfileAbout from "@/components/profile/ProfileAbout";
import { profileCssVars } from "@/components/profile/profileHelpers";
import { copyTextToClipboard } from "@/lib/copyText";
import "./MemberProfile.css";
import "./ProfileFoundation.css";
import {profileQueries} from "@/components/profile/profileQueries";
import ProfileWall from "@/components/profile/ProfileWall";
import ProfileContent, { type ProfileChapter } from "@/components/profile/ProfileContent";
import {parseSocialLinks, socialCardsFor} from "./profile/helpers";

export default function MemberProfile() {
  const [, navigate] = useLocation();
  const [routeMatch, routeParams] = useRoute("/u/:username");
  const username = routeParams?.username || "";
  const inDrawer = useContext(InDrawer);
  const expanded = new URLSearchParams(useSearch()).get("view") === "full";
  const { toast } = useToast();
  const { user: viewer } = useAuth();
  usePageSeo(
    username ? `@${username} · Profile | Zaylist` : "Profile | Zaylist",
    username
      ? `Zaylist member profile for @${username}.`
      : "Zaylist member profile.",
    username
      ? {
          url: `https://www.zaylist.com/u/${encodeURIComponent(username)}`,
          image: `https://www.zaylist.com${profileShareImagePath(username)}`,
          imageAlt: `@${username} on Zaylist`,
          type: "article",
        }
      : undefined,
  );

  const [msgOpen, setMsgOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [accentOpen, setAccentOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [top8Open, setTop8Open] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<Business | null>(null);
  const [placeOriginRect, setPlaceOriginRect] = useState<PlaceModalOriginRect | null>(null);

  const closeMessage = useCallback(() => setMsgOpen(false), []);
  useEffect(() => {
    setMsgOpen(false);
    setEditOpen(false);
    setAccentOpen(false);
    setShareOpen(false);
    setTop8Open(false);
    setCopied(false);
    setSelectedEvent(null);
    setSelectedPlace(null);
    setPlaceOriginRect(null);
  }, [username]);

  const { myEventIds, toggleRsvp, showAuth, setShowAuth } = useEventRsvp();

  const { data: apiData, isLoading, error, refetch } = useQuery({
    queryKey: profileQueries.projection(username,viewer?.id ?? null),
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/users/${username}`);
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return res.json() as Promise<MemberProfileData>;
    },
    enabled: !!username && routeMatch,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (!apiData?.stats || !apiData.activity) return;
    const mismatch = apiData.stats.gigs !== (apiData.activity.gigs?.length ?? 0)
      || apiData.stats.gifting !== (apiData.activity.gifting?.length ?? 0);
    if (mismatch) trackProductEvent("counter_mismatch", "member_profile");
  }, [apiData]);

  const { data: attendanceSummaries } = useQuery({
    queryKey: ["/api/events/attendance-summaries"],
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/events/attendance-summaries");
      if (!res.ok) return {} as AttendanceSummaryMap;
      return res.json() as Promise<AttendanceSummaryMap>;
    },
    staleTime: 30_000,
    enabled: expanded && !!apiData && !!(apiData.activity?.goingTo?.length || apiData.activity?.hostedEvents?.length),
  });

  const data = useMemo(() => {
    if (!apiData) return null;
    return normalizePublicProfile(apiData, { goingCounts: attendanceSummaries });
  }, [apiData, attendanceSummaries]);

  const followMutation = useMutation({
    mutationFn: async () => {
      const method = data?.isFollowing ? "DELETE" : "POST";
      const res = await apiRequest(method, `/api/users/${username}/follow`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: profileQueries.projection(username,viewer?.id ?? null) });
      queryClient.invalidateQueries({ queryKey: ["/api/hub/feed"] });
      queryClient.invalidateQueries({ queryKey: ["/api/hub/feed/head"] });
      toast({
        title: data?.isFollowing ? "Unfollowed" : "Following",
        duration: 2000,
      });
    },
    onError: (err) => {
      toast({ title: parseApiError(err, "Could not update follow"), variant: "destructive" });
    },
  });

  const patchMutation = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      const res = await apiRequest("PUT", "/api/users/me", patch);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
      }
      return true;
    },
    onMutate: async (patch) => {
      // Optimistic accent / banner so the picker + hero update immediately
      await queryClient.cancelQueries({ queryKey: profileQueries.projection(username,viewer?.id ?? null) });
      const prev = queryClient.getQueryData<MemberProfileData>(profileQueries.projection(username,viewer?.id ?? null));
      if (prev) {
        queryClient.setQueryData<MemberProfileData>(profileQueries.projection(username,viewer?.id ?? null), {
          ...prev,
          ...(typeof patch.accentColor === "string" ? { accentColor: patch.accentColor } : {}),
          ...(typeof patch.banner === "string" ? { banner: patch.banner as MemberProfileData["banner"] } : {}),
          ...(patch.coverImageUrl === null ? { coverImageUrl: null, coverCrop: null } : {}),
        });
      }
      return { prev };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: profileQueries.projection(username,viewer?.id ?? null) });
      toast({ title: "Saved", duration: 1500 });
    },
    onError: (err, _patch, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(profileQueries.projection(username,viewer?.id ?? null), ctx.prev);
      }
      toast({ title: parseApiError(err, "Could not save"), variant: "destructive" });
    },
  });

  const ProfileEvent = inDrawer && !expanded && selectedEvent && selectedEvent.id > 0 ? StagedEvent : EventModal;
  const openEvent = useCallback(async (eventId: number) => {
    try {
      const res = await apiRequest("GET", `/api/events/${eventId}`);
      if (!res.ok) {
        toast({ title: parseApiError(new Error(`HTTP ${res.status}`), "Could not open event"), variant: "destructive" });
        return;
      }
      const full = (await res.json()) as Event;
      setSelectedEvent(full);
    } catch (err) {
      toast({ title: parseApiError(err, "Could not open event"), variant: "destructive" });
    }
  }, [toast]);

  /** Resolve a directory Business by id (reuse cached list when present). */
  const loadDirectoryBusiness = useCallback(async (placeId: number): Promise<Business | null> => {
    const cached = queryClient.getQueryData<Business[]>(["/api/directory"]);
    if (Array.isArray(cached)) {
      const hit = cached.find(b => b.id === placeId);
      if (hit) return hit;
    }
    const res = await apiRequest("GET", "/api/directory");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = (await res.json()) as Business[];
    queryClient.setQueryData(["/api/directory"], list);
    return list.find(b => b.id === placeId) ?? null;
  }, []);

  /** Open PlaceModal on the profile - no route change so X keeps you here. */
  const openPlaceFromTop8 = useCallback(
    async (entry: Extract<ProfileTop8Entry, { kind: "place" }>, originEl: HTMLElement | null) => {
      if (originEl) {
        const r = originEl.getBoundingClientRect();
        setPlaceOriginRect({
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        });
      } else {
        setPlaceOriginRect(null);
      }
      try {
        const biz = await loadDirectoryBusiness(entry.id);
        if (!biz) {
          toast({ title: "Place not found in the directory", variant: "destructive" });
          setPlaceOriginRect(null);
          return;
        }
        setSelectedPlace(biz);
      } catch (err) {
        setPlaceOriginRect(null);
        toast({ title: parseApiError(err, "Could not open place"), variant: "destructive" });
      }
    },
    [loadDirectoryBusiness, toast],
  );

  const closePlace = useCallback(() => {
    setSelectedPlace(null);
    setPlaceOriginRect(null);
  }, []);

  const profileUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/u/${username}`
      : `https://zaylist.com/u/${username}`;

  const onCopy = useCallback(async () => {
    const ok = await copyTextToClipboard(profileUrl);
    if (ok) {
      setCopied(true);
      toast({ title: "Link copied" });
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast({ title: "Could not copy link", variant: "destructive" });
    }
  }, [profileUrl, toast]);

  if (!routeMatch || isLoading) {
    return (
      <div className="pp-page pp-page--loading">
        <BoardLoadingState />
      </div>
    );
  }

  if (error || !data || !apiData) {
    const notFound = !!(error && ((error as Error & { status?: number }).status === 404 || /^404:/.test(error.message)));
    return <PageRecovery section="People" title={notFound ? "This profile isn’t available." : "We couldn’t load this profile."}
      description={notFound ? "This member may have changed their address or their profile may no longer be available. Find people through Zaylist’s communities." : "The profile couldn’t load just now. Try again in a moment."}
      href="/needz?cat=community" label="Find your people" missing={notFound} retry={notFound ? undefined : () => { void refetch(); }} />;
  }

  const isOwner = !!data.isOwner && viewer?.username.toLowerCase() === data.username.toLowerCase();
  const accent = data.accentColor || DEFAULT_PROFILE_ACCENT;
  const banner = data.profileBanner ?? null;
  const hosting = data.events?.hosting ?? { upcoming: [], past: [] };
  const going = data.events?.going ?? { upcoming: [], past: [] };
  const bigOne = pickTheBigOne(data);
  const posts = data.boardPosts ?? [];
  // Plain compute (not useMemo) so hooks order can never break after early returns.
  // Hosted past → HOST/MC; past RSVP history → RSVP; host wins on shared ids.
  const stashById = new Map<number, (typeof going.past)[0] & { stashRole: "MC" | "RSVP" }>();
  for (const e of going.past) stashById.set(e.id, { ...e, stashRole: "RSVP" });
  for (const e of hosting.past) stashById.set(e.id, { ...e, stashRole: "MC" });
  const stashEvents = Array.from(stashById.values());

  // Marquee = the parties they've actually been to (hosted or attended). Empty
  // → a nudge to go out. Gradient follows the profile's theme accent.
  const partyNames = Array.from(
    new Set(stashEvents.map(e => e.title).filter((t): t is string => !!t)),
  ).slice(0, 14);
  const marqueeItems = data.marquee?.items?.length ? data.marquee.items : partyNames;

  return (
    <div
      className={`pp-page pp-page--reimagined profile-page pp-foundation pdx-glass-rebind${apiData.profileWallEnabled ? " profile-wall-enabled" : ""}`}
      style={{ ...profileCssVars(accent), "--c": accent } as React.CSSProperties}
    >
      {!expanded ? <DrawerCard profile suspended={editOpen || msgOpen || showAuth || top8Open || !!selectedEvent || !!selectedPlace} label={`@${username}`}
        onClose={() => closeDrawerDestination(navigate, "/b?drawer=hub")}
        className="pp-page--reimagined profile-page pp-foundation pdx-glass-rebind"
        style={{ ...profileCssVars(accent), "--c": accent } as React.CSSProperties}>
        <MemberCard key={username+":"+viewer?.id}
        profile={apiData} viewerId={viewer?.id} owner={isOwner}
        onEdit={()=>setEditOpen(true)} onMessage={()=>setMsgOpen(true)}
        onLogin={()=>setShowAuth(true)} onFollow={()=>followMutation.mutate()}
        pending={followMutation.isPending} openEvent={openEvent}
      />
      </DrawerCard> : <div className="pp-shell">
        <ProfileHero
          data={data}
          accent={accent}
          banner={banner}
          isOwner={isOwner}
          isFollowing={!!data.isFollowing}
          followPending={followMutation.isPending}
          accentOpen={accentOpen}
          shareOpen={shareOpen}
          copied={copied}
          profileUrl={profileUrl}
          onEdit={() => setEditOpen(true)}
          onFollow={() => viewer ? followMutation.mutate() : setShowAuth(true)}
          onShareToggle={() => setShareOpen(v => !v)}
          onCopy={onCopy}
          onMessage={!isOwner ? () => viewer ? setMsgOpen(true) : setShowAuth(true) : undefined}
          onAccentToggle={() => setAccentOpen(v => !v)}
          onAccent={(hex) => patchMutation.mutate({ accentColor: hex })}
          onSolidBanner={(hex) =>
            patchMutation.mutate({
              accentColor: hex,
              banner: "accent-gradient",
              // Solid theme replaces custom cover so the day-flyer gradient shows
              coverImageUrl: null,
              coverCrop: null,
            })
          }
        />

        <ProfileStatStrip data={data} />

        {marqueeItems.length > 0 && <div
          className="pp-marquee-wrap"
          style={{ "--pp-mq-accent": accent } as React.CSSProperties}
        >
          <ProfileMarquee items={marqueeItems} speed={data.marquee?.speed || 30} color={data.marquee?.color} />
        </div>}

        {apiData?.profileWallEnabled ? <ProfileWall key={`${username}:${viewer?.id ?? "guest"}`} data={data} wire={apiData} variant="standard" isOwner={isOwner} onEdit={() => setEditOpen(true)} onTop8={() => setTop8Open(true)} onRequireAuth={() => setShowAuth(true)} onEvent={id=>void openEvent(id)} onPlace={openPlaceFromTop8} /> : (
        <ProfileContent key={username} username={username} sections={[
          ...(data.roles?.length || data.talents?.length || data.standFor?.length || socialCardsFor(parseSocialLinks(data.socialLinks)).length ? [{ id: "about", room:"about", label: "About", size: "sm", content: <ProfileAbout data={data} mode="about" /> } as ProfileChapter] : []),
          ...(data.businessPlace || data.affiliatedVenues?.length || data.linkedVenues?.length || data.pup || data.packmates?.length || data.handlers?.length ? [{ id: "connections", room:"people", label: "Places and pack", size: "sm", content: <ProfileAbout data={data} mode="connections" /> } as ProfileChapter] : []),
          ...(data.media || apiData.profilePhotos?.length || apiData.profileEmbeds?.length ? [{ id: "media", room:"media", label: "Media", size: "sm", content: <ProfileAbout data={data} mode="media" profilePhotos={apiData.profilePhotos} profileEmbeds={apiData.profileEmbeds} /> } as ProfileChapter] : []),
          ...(hosting.upcoming.length || hosting.past.length ? [{ id: "hosting", room:"events", label: "Hosting", size: "wide", content: (
            <HostingPanel
              upcoming={hosting.upcoming}
              past={hosting.past}
              displayName={data.displayName}
              onEventClick={(e) => openEvent(e.id)}
            />
          ) } as ProfileChapter] : []),
          ...(isOwner || data.top8?.length ? [{ id: "top8", room:"people", label: "Top 8", size: "sm", content: (
            <ProfileTop8
              entries={data.top8 ?? []}
              isOwner={isOwner}
              displayName={data.displayName || data.username}
              onEdit={() => setTop8Open(true)}
              onRequireAuth={() => setShowAuth(true)}
              onPlaceClick={openPlaceFromTop8}
            />
          ) } as ProfileChapter] : []),
          ...(posts.length ? [{ id: "updates", room:"boardz", label: "Updates", size: "sm", content: (
            <UpdatesPanel
              posts={posts}
              author={{
                photoUrl: data.photoUrl,
                displayName: data.displayName,
                avatarRing: data.avatarRing,
                avatarChoice: data.avatarChoice,
                username: data.username,
              }}
            />
          ) } as ProfileChapter] : []),
          ...(bigOne ? [{ id: "big-one", room:"events", label: "The Big One", size: "sm", content: (
            <TheBigOne
              event={bigOne!}
              goingCount={
                summaryForEvent(attendanceSummaries, bigOne!.id)?.count ?? bigOne!.goingCount
              }
              goingAvatars={chipsForEvent(attendanceSummaries, bigOne!.id, 4)}
              isGoing={myEventIds.has(bigOne!.id)}
              onRsvp={() => toggleRsvp(bigOne!.id)}
              onOpen={() => openEvent(bigOne!.id)}
            />
          ) } as ProfileChapter] : []),
          ...(going.upcoming.length ? [{ id: "going", room:"events", label: "Going", size: "sm", content: (
            <GoingRail
              events={going.upcoming}
              attendanceSummaries={attendanceSummaries}
              onEventClick={(e) => openEvent(e.id)}
            />
          ) } as ProfileChapter] : []),
          ...(stashEvents.length || posts.length || isOwner ? [{ id: "stash", room:"stash", label: "The Stash", size: "wide", content: (
            <ProfileDeferred label="The Stash"><ProfileCollection events={stashEvents} data={data} adventures={apiData.outzAdventures} isOwner={isOwner} onEventClick={id=>{void openEvent(id);}} onPlaceOpen={(place,element)=>{void openPlaceFromTop8({kind:"place",id:place.id,name:place.name,logoUrl:place.imageUrl || null},element);}} onRequireAuth={()=>setShowAuth(true)} /></ProfileDeferred>
          ) } as ProfileChapter] : []),
          ...(isOwner ? [{ id: "outz", room:"events", label: "Outz adventures", size: "wide", content: (
            <ProfileDeferred label="Outz adventures"><Suspense fallback={<p role="status">Loading adventures…</p>}><OutzAdventures adventures={apiData.outzAdventures} /></Suspense></ProfileDeferred>
          ) } as ProfileChapter] : []),
        ]} />
        )}

        {!isOwner && <SafetyGuide context="profile" compact />}
        <ProfileFooter username={data.username} />
      </div>}

      <Suspense fallback={<div className="pp-dialog-loading" role="status">Opening…</div>}>
      {editOpen && isOwner && viewer && <ProfileEditDrawer open={editOpen} onOpenChange={setEditOpen} ownerUserId={viewer.id} />}
      {msgOpen && (
        <MessageModal
          data={apiData}
          username={username}
          onClose={closeMessage}
        />
      )}

      {selectedEvent && (
        <ProfileEvent
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onEventUpdated={(updated) => setSelectedEvent(updated)}
        />
      )}

      {selectedPlace && (
        <PlaceModal
          key={selectedPlace.id}
          place={selectedPlace}
          originRect={placeOriginRect}
          onClose={closePlace}
          onRequireAuth={() => setShowAuth(true)}
        />
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}

      {top8Open && isOwner && (
        <Top8Editor
          current={data.top8 ?? []}
          onClose={() => setTop8Open(false)}
          onSave={(refs) => {
            patchMutation.mutate({ top8: refs });
            setTop8Open(false);
          }}
        />
      )}
      </Suspense>
    </div>
  );
}
