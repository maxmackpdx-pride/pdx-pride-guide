import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { Link, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import type { CommunitySummary } from "@shared/community";
import {
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  KeyRound,
  List,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useMyGroupChats } from "@/hooks/useMyGroupChats";
import { apiRequest } from "@/lib/queryClient";
import { sceneLink } from "../scenez/meetingLinks";
import { manageHref } from "@shared/workInbox";
import { useHubAccess } from "./useHubAccess";
import WorkActivity, { useWorkItems } from "./WorkActivity";
import "./manage.css";

const PropertyDesk = lazy(() => import("./PropertyDesk"));
const EventDesk = lazy(() => import("./EventDesk"));
const VenueDesk = lazy(() => import("./VenueDesk"));
const GigzDesk = lazy(() => import("../gigz/GigzDesk"));
const ListingAgreements = lazy(() => import("./ListingAgreements"));
const titles: Record<string, string> = {
  applications: "Manager applications",
  access: "Building access",
  properties: "My properties",
  teams: "My clubs & groups",
  listings: "My listings",
  gigz: "Gigz",
  events: "My events",
  venues: "My venues",
  admin: "Platform administration",
};
function Row({
  title,
  detail,
  icon: Icon,
  href,
  action,
  review,
  primary,
}: {
  title: string;
  detail: string;
  icon: LucideIcon;
  href?: string;
  action?: (el: HTMLButtonElement) => void;
  review?: boolean;
  primary?: boolean;
}) {
  const body = (
    <>
      <span className="v9-index" aria-hidden="true" />
      <Icon size={22} aria-hidden />
      <span>
        <strong>{title}</strong>
        {review && <span className="v9-review">Review</span>}
        <small>{detail}</small>
      </span>
      <ChevronRight aria-hidden size={18} />
    </>
  );
  return href ? (
    <Link className="v9-row" data-review={review || undefined} data-primary={primary || undefined} state={{ fromDrawer: true }} href={href}>
      {body}
    </Link>
  ) : (
    <button type="button" className="v9-row" data-review={review || undefined} data-primary={primary || undefined} onClick={(e) => action?.(e.currentTarget)}>
      {body}
    </button>
  );
}

function Teams() {
  const groups = useMyGroupChats();
  const { user } = useAuth();
  const clubs = useQuery<CommunitySummary[]>({
    queryKey: ["/api/communities",user?.id],
    queryFn: () => apiRequest("GET","/api/communities").then(r=>r.json()),
    refetchOnMount: "always",
    enabled: !!user,
  });
  const managed = clubs.data?.filter(c=>c.canManage && c.viewerMembershipStatus==="active" &&
    (c.viewerRole==="owner" || c.viewerRole==="moderator")) ?? [];
  const { openSheet } = useInboxSheet();
  const rows = groups.data?.filter((g) => ["COMMUNITY", "ZAYDARK_GROUP", "SCENE_GROUP"].includes(g.kind));
  return (
    <>
      {clubs.isError ? (
        <p role="alert">Clubs unavailable. <button onClick={() => void clubs.refetch()}>Retry</button></p>
      ) : clubs.isFetching ? <p role="status">Checking club access…</p> : managed.map(c=>(
        <Row key={c.id} title={c.name} icon={Users} detail="Manage club"
          href={sceneLink(c.slug)} />
      ))}
      {groups.isError ? (
        <p role="alert">Groups unavailable. <button onClick={() => void groups.refetch()}>Retry</button></p>
      ) : !rows ? <p role="status">Loading your groups…</p> : rows.map((g) => (
        <Row
          key={g.kind + ":" + g.id}
          title={g.title}
          icon={Users}
          detail={g.kind === "ZAYDARK_GROUP" ? "ZayDark · Alias only" : "Open conversation"}
          action={(el) => openSheet({ view: "chats", account: "personal", group: g }, el)}
        />
      ))}
      {!groups.isError && rows?.length === 0 && clubs.isSuccess && !managed.length &&
        <p>You haven’t joined a group yet.</p>}
      <Row
        href="/b?drawer=scenez&tab=chats"
        title="Scenez"
        icon={Users}
        detail="Find a club or create a group"
      />
      <Row
        href="/b?drawer=zaydark&tab=groups"
        title="ZayDark"
        icon={Users}
        detail="Find or create a group with your alias"
      />
    </>
  );
}

export default function Manage({ work, admin }: { work: ReactNode; admin: ReactNode }) {
  const { user } = useAuth();
  const { openSheet } = useInboxSheet();
  const { canWork, canAdmin, workspace, push } = useHubAccess();
  const section = new URLSearchParams(useSearch()).get("section") || "";
  const workItems = useWorkItems(!section);
  const gigzReview = workItems.isSuccess && workItems.data.some(item => item.target === "gigz" && item.lane === "answer");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest(".mobile-home__body")?.scrollTo(0, 0);
  }, [section]);
  if (!user) return null;
  const owner = user.isPrimaryOwner;
  const venues = workspace.data?.venues || [];
  const events = workspace.data?.events || [];
  const unavailable = <p role="status">This workspace is unavailable for this account.</p>;
  const posts = (el: HTMLButtonElement) => openSheet({ account: "personal", view: "posts" }, el);
  function content() {
    if (section === "applications" || section === "access" || section === "properties")
      return section === "properties" || owner ? <PropertyDesk key={section} section={section} /> : unavailable;
    if (section === "teams") return <Teams />;
    if (section === "gigz") return <GigzDesk />;
    if (section === "admin") return canAdmin ? admin : unavailable;
    if (section === "listings")
      return (
        <>
          <ListingAgreements />
          <Row
            icon={List}
            title="Personal listings"
            detail="Your Giftz and Sellz"
            href="/b?drawer=glitz&mine=1"
          />
          <Row
            icon={Building2}
            title="Haüz"
            detail="Your rooms and households"
            href="/b?drawer=houz&board=housing&mine=1"
          />
          <Row
            icon={Building2}
            title="Managed units"
            detail="Availability, rent and website updates"
            href={manageHref("properties")}
          />
          <Row
            icon={BriefcaseBusiness}
            title="Gigz"
            detail="Applications, quotes and jobs"
            href={manageHref("gigz")}
          />
        </>
      );
    if (section === "venues") {
      if (workspace.isPending) return <p role="status">Checking venue access…</p>;
      if (workspace.isError) return <p role="alert">Venues unavailable. <button onClick={() => void workspace.refetch()}>Retry</button></p>;
      return venues.length ? <VenueDesk key={user!.id} /> : unavailable;
    }
    if (section === "events") {
      if (workspace.isPending || push.isPending) return <p role="status">Loading team access…</p>;
      if (workspace.isError) return <p role="alert">Access unavailable. <button onClick={()=>void workspace.refetch()}>Try again</button></p>;
      if (!events.length) return <><p role="status">No assigned events.</p>{canWork && work}</>;
      return <EventDesk key={user!.id} work={work}/>;
    }
    if (section) return unavailable;
    return (
      <>
        <WorkActivity compact />
        {workspace.isPending && <p role="status">Checking team access…</p>}
        {workspace.isError && (
          <p role="alert">
            Assignments unavailable. <button onClick={() => void workspace.refetch()}>Retry</button>
          </p>
        )}
        {venues.length > 0 && (
          <Row
            icon={Building2}
            title="My venues"
            detail={venues[0].name + (venues[0].roomOnly ? " · Room entrance" : " · Night System")}
            href={manageHref("venues")}
          />
        )}
        {canWork && (
          <Row
            icon={CalendarDays}
            title="My events"
            detail={events[0]?.title || "Organizer tools"}
            href={manageHref("events")}
          />
        )}
        <Row
          icon={BriefcaseBusiness}
          title="Gigz"
          detail="Hiring, applications and quotes"
          review={gigzReview}
          href={manageHref("gigz")}
        />
        <Row icon={FileText} title="My posts" detail="Drafts and scheduled posts" action={posts} />
        <Row icon={List} title="My listings" detail="Published items and status" href={manageHref("listings")} />
        <Row
          icon={KeyRound}
          title="My properties"
          detail="Request access or manage units"
          href={manageHref("properties")}
        />
        <Row
          icon={Users}
          title="My clubs & groups"
          detail="Memberships and conversations"
          href={manageHref("teams")}
        />
        {owner && (
          <>
            <Row
              icon={ClipboardCheck}
              title="Manager applications"
              detail="Review a person and company"
              href={manageHref("applications")}
            />
            <Row
              icon={KeyRound}
              title="Building access"
              detail="Review proof, permissions and website sources"
              href={manageHref("access")}
            />
          </>
        )}
        {canAdmin && (
          <Row
            icon={ShieldCheck}
            title="Platform administration"
            detail="Assigned reviews and staff tools"
            href={manageHref("admin")}
          />
        )}
        <Row
          icon={Bell}
          title="Notification settings"
          detail="Choose how you hear about changes"
          primary
          href="/settings/notifications"
        />
      </>
    );
  }
  return (
    <section className="v9-manage" data-manage-index={!section || undefined} aria-label="Private workspace">
      {section && (
        <Link href={manageHref()} state={{ fromDrawer: true }} className="v9-back">
          <ChevronLeft aria-hidden size={18} />
          Manage
        </Link>
      )}
      <h2 tabIndex={-1} ref={heading}>
        {titles[section] || "Manage"}
      </h2>
      <Suspense fallback={<p role="status">Loading workspace…</p>}>{content()}</Suspense>
    </section>
  );
}
