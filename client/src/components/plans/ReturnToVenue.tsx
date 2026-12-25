import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { visiblePlace } from "@/components/placez/discoveryListing";
import { apiRequest } from "@/lib/queryClient";
import type { Business } from "@/pages/Directory";
import { publishedPlanVenue, showingPlanVenue } from "./returnVenue";

type Props = { venue: string; viewer: number; close: () => void };

export default function ReturnToVenue({ venue, viewer, close }: Props) {
  const [, navigate] = useLocation();
  const [status, setStatus] = useState<"idle" | "checking" | "unavailable" | "failed">("idle");
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  // Read only the signed-in viewer's public Placez listings. The directory
  // never receives a plan ID, guest list, itinerary or private stop.
  const directory = useQuery<Business[]>({
    queryKey: ["/api/directory", "browse", viewer],
    queryFn: async () => {
      const rows = await (await apiRequest("GET", "/api/directory")).json();
      if (!Array.isArray(rows)) throw Error("Directory unavailable");
      return rows.filter(visiblePlace);
    },
    staleTime: 60_000,
    retry: false,
  });
  const match = directory.data && publishedPlanVenue(venue, directory.data);
  if (status === "unavailable") return <p role="status">That venue is no longer available.</p>;
  if (!match || (directory.isError && status !== "failed")) return null;

  const visit = async () => {
    setStatus("checking");
    const latest = await directory.refetch({ cancelRefetch: false });
    if (!mounted.current) return;
    if (!latest.isSuccess) return setStatus("failed");
    const verified = publishedPlanVenue(venue, latest.data);
    if (!verified || verified.id !== match.id) return setStatus("unavailable");
    const selected = showingPlanVenue(location.pathname, new URLSearchParams(location.search), verified.id);
    close();
    if (!selected) navigate(verified.href, { state: { fromDrawer: true } });
  };
  return <>
    {status === "failed" && <p role="alert">Couldn’t check the venue. Try again.</p>}
    <button type="button" className="fp-cta" data-plan="W048" disabled={status === "checking"} onClick={visit}>
      {status === "checking" ? "Checking Placez…" : "Return to " + match.name}
    </button>
  </>;
}
