import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { builderHref } from "@shared/discoveryRooms";
import { postStatus, postStatuses, type PostStatus } from "./postStatus";
import "./PostsView.css";

type RecordData = {
  id: number; title?: string; body?: string; eventTitle?: string;
  status?: string; venueName?: string; dayOfWeek?: string; publishAt?: number;
};
type Entry = { title: string; meta: string; href: string; label: string; group?: PostStatus };
type Source = { title: string; url: string; href: (id:number) => string; action: string };
const times = "/api/maps/v1/zaydark/city-chat?scheduledTimes=1";
const sources: Source[] = [
  { title: "My events", url: "/api/events/mine/claimed", href: id => "/dashboard?view=posts&editEvent="+id, action: "Edit" },
  { title: "Submissions", url: "/api/events/mine/submitted", href: () => "/dashboard?view=posts&section=events", action: "View" },
  { title: "Gig posts", url: "/api/gigs/mine", href: id => "/dashboard?view=posts&editGig="+id, action: "Edit" },
  { title: "Mizzed", url: "/api/missed-connections/mine", href: () => "/mizzed", action: "Open" },
  { title: "Giftz", url: "/api/gifting/mine", href: () => "/giftz", action: "Open" },
  { title: "Sellz", url: "/api/sellz/mine", href: id => "/sellz?post="+id, action: "Open" },
  { title: "Check-ins", url: "/api/events/mine/check-ins", href: () => "/dashboard?view=posts&section=checkins", action: "View" },
  { title: "City Chat", url: times, href: () => "/b?drawer=zaydark&tab=city", action: "Open" },
];
const pacific = new Intl.DateTimeFormat("en-US", {
  weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles",
});

function entries(source: Source, rows: RecordData[]): Entry[] {
  if (source.url === times) return rows.flatMap(row => row.publishAt && row.publishAt > Date.now() ?
    [{title:"City Chat", meta:pacific.format(row.publishAt), group:"Scheduled" as const, href:source.href(0), label:"Open"}] : []);
  return rows.map(row => ({
    title: row.eventTitle || row.title || row.body?.slice(0,40) || source.title,
    meta: [source.title, row.venueName, row.dayOfWeek, row.status?.toLowerCase().replaceAll("_", " ")].filter(Boolean).join(" · "),
    href: source.href(row.id),
    label: source.action,
    group: source.title === "Check-ins" ? undefined : postStatus(row.status),
  }));
}

function draftFor(id: number): Entry[] {
  // EventBuilder's draft stays in this tab. The builder revalidates it on resume.
  try {
    const draft = JSON.parse(sessionStorage.getItem("eventz:builder:v1:"+id) || "null");
    if (typeof draft?.event?.title === "string") return [{
      title: draft.event.title || "Untitled event", meta: "Eventz · In this tab", group: "Drafts",
      href: builderHref("eventz"), label: "Resume",
    }];
  } catch { /* Unavailable or invalid local draft */ }
  return [];
}

export default function PostsView({ onNavigate }: { onNavigate?: (href: string) => void }) {
  const { user } = useAuth();
  const { closeSheet } = useInboxSheet();
  const [categories, setCategories] = useState(false);
  const queries = useQueries({queries:sources.map(source => ({
    queryKey:[source.url, user?.id, "personal-posts"],
    enabled:!!user, gcTime:0, staleTime:0, retry:false,
    refetchInterval: source.url === times ? 30_000 : false as const,
    queryFn:async ({signal}: {signal: AbortSignal}): Promise<RecordData[] | null> => {
      const response = await fetch(source.url, {credentials:"include",cache:"no-store",signal});
      if (source.url === times && response.status === 403) return null;
      if (!response.ok) throw Error("Unavailable");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw Error("Invalid response");
      return rows;
    },
  }))});
  if (!user) return null;
  const failed = queries.filter(q => q.isError);
  const pending = queries.some(q => q.isPending);
  const partial = !!failed.length || pending;
  const draft = draftFor(user.id);
  const groups = sources.flatMap((source,i) => {
    const q = queries[i];
    if (q.isError || !q.data) return [];
    return [{title:source.title, items: entries(source,q.data)}];
  });
  const all = [...draft,...groups.flatMap(g => g.items)];
  const other = all.filter(row => !row.group);
  const sections = categories ? [...(draft.length ? [{title:"Drafts",items:draft}] : []),...groups] : [
    ...postStatuses.map(title => ({title,items:all.filter(row => row.group===title)})),
    ...(other.length ? [{title:"Other activity",items:other}] : []),
  ];
  const params = new URLSearchParams(window.location.search);
  const fromManage = params.get("drawer")==="hub" && params.get("tab")==="manage";
  return (
    <section className="v9-my-posts" aria-label="My posts">
      <h2>My posts</h2>
      <div className="v9-post-modes">
        <button type="button" aria-pressed={!categories} onClick={()=>setCategories(false)}>By status</button>
        <button type="button" aria-pressed={categories} onClick={()=>setCategories(true)}>By category</button>
      </div>
      {pending && <p role="status">Checking your posts…</p>}
      {failed.length>0 && <div role="alert">
        Couldn’t load {sources.filter((_,i)=>queries[i].isError).map(s=>s.title).join(", ")}.
        <button type="button" onClick={()=>failed.forEach(q=>void q.refetch())}>Retry</button>
      </div>}
      {sections.map(({title,items}) => (
        <details key={String(categories)+title}>
          <summary>{title}<span>{partial ? "…" : items.length}</span></summary>
          {!items.length && <p>{partial ? "Results are incomplete." : title==="Drafts" ? "No saved drafts in this tab." : "Nothing here yet."}</p>}
          {items.map((item,i) => <article key={item.href+":"+i}>
            <strong>{item.title}</strong>
            <p>{item.meta}</p>
            {onNavigate && <button type="button" aria-label={item.label+" "+item.title}
              onClick={()=>onNavigate(item.href)}>{item.label}</button>}
          </article>)}
        </details>
      ))}
      {fromManage && <button type="button" onClick={closeSheet}>Back to Manage</button>}
    </section>
  );
}
