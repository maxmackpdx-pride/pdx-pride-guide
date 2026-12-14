import { useQuery } from "@tanstack/react-query";
import { lazy, useEffect } from "react";
import { apiRequest } from "@/lib/queryClient";

import { useAuth } from "@/context/AuthContext";
import HomeStage from "@/components/home/HomeStage";
import HomeStatStrip from "@/components/HomeStatStrip";
import HomeConstructionNudge from "@/components/HomeConstructionNudge";
import { usePageSeo } from "@/hooks/usePageSeo";
import { listenForHomeMapIntent } from "@/lib/homeMapIntent";
import "./Home.css";
import { shareCardUrl } from "@shared/shareCards";

type HomeStats = {
  eventCount: number;
  placesCount: number;
  newUsers90Days: number;
};

const MobileHome = lazy(() => import("@/components/home/MobileHome"));

export default function Home({ mobile }: { mobile: boolean }) {
  const { user, loading } = useAuth();
  usePageSeo(
    "Zaylist | Queer Portland, all in one place",
    "Queer Portland, connected. Explore events, local places, outdoor escapes, and communities on Zaylist.",
    { image: shareCardUrl("home"), imageAlt: "Zaylist: Portland queer events and community" },
  );

  useEffect(listenForHomeMapIntent, []);

  const { data: stats, isPending: statsPending, isError: statsError } = useQuery<HomeStats>({
    queryKey: ["/api/home/stats"],
    queryFn: () => apiRequest("GET", "/api/home/stats").then(r => r.json()),
    enabled: !mobile,
    staleTime: 60_000,
    refetchOnMount: "always",
    refetchInterval: 60_000,
  });

  const counts = (
    <HomeStatStrip
      eventCount={stats?.eventCount ?? 0}
      placesCount={stats?.placesCount ?? 0}
      newUsers90Days={stats?.newUsers90Days ?? 0}
      pending={{ events: statsPending, places: statsPending, users: statsPending }}
      error={statsError}
    />
  );

  if (mobile) return <MobileHome />;

  return (
    <div className="home-main-stage">
      {!loading && !user && <HomeConstructionNudge />}
      <HomeStage afterWelcome={<div className="home-hero-stats-boundary">{counts}</div>} />
    </div>
  );
}
