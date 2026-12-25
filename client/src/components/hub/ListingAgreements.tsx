import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { gigDeskPath, gigStatus, type GigDeal } from "@shared/gigAgreements";
import { manageHref } from "@shared/workInbox";
import { eventPath } from "@shared/eventSlug";

// Use the same two-party feed and focus key as the private Gigz desk.
export default function ListingAgreements() {
  const { user } = useAuth();
  const deals = useQuery<GigDeal[]>({
    queryKey: [gigDeskPath, user?.id],
    enabled: !!user, gcTime: 0, staleTime: 0, retry: false, refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const response = await fetch(gigDeskPath, { credentials: "include", signal, cache: "no-store" });
      if (!response.ok) throw new Error("Gigz is unavailable.");
      return (await response.json()).items;
    },
  });
  if (!user) return null;
  if (deals.isError) return <div role="alert">Couldn’t check job status.
    <button type="button" onClick={() => void deals.refetch()}>Retry</button>
  </div>;
  if (!deals.data) return <p role="status">Checking job status…</p>;
  const hiring = deals.data.filter(item => item.role === "hiring" && item.active);
  if (!hiring.length) return null;
  return (
    <section className="v9-listing-deals" aria-label="Listing status">
      <h3>Listing status</h3>
      {hiring.map(item => (
        <article key={item.id}>
          <Link className="v9-row" href={manageHref("gigz")}
            state={{fromDrawer: true, workFocus: "gig-" + item.id}}>
            <span>
              <strong>{item.title}</strong>
              <small>{item.status === "BOOKED" ? "Filled" : gigStatus[item.status]} · View agreement</small>
            </span>
            <ChevronRight size={18} aria-hidden />
          </Link>
          {item.event && <Link className="v9-back" state={{fromDrawer: true}}
            href={eventPath(item.event.id, item.event.title, item.event.dayOfWeek, item.event.occurrenceDate)}>
            {item.event.title} · {item.event.occurrenceDate}
          </Link>}
          {item.status === "BOOKED" && <p>Both people must agree before the call time changes.</p>}
        </article>
      ))}
    </section>
  );
}
