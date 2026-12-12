import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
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

/**
 * `beta` marks a board that is built and reachable but still settling. Set on
 * every card so the `as const` union keeps the field and card.beta stays
 * type-safe on all six.
 */
export default function Home() {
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
    staleTime: 60_000,
    refetchOnMount: "always",
    refetchInterval: 60_000,
  });

  const eventCount = stats?.eventCount ?? 0;
  const placesCount = stats?.placesCount ?? 0;
  const newUsers90Days = stats?.newUsers90Days ?? 0;

  return (
    <div className="home-main-stage">
      {!loading && !user && <HomeConstructionNudge />}
      <HomeStage
        afterWelcome={(
          <div className="home-hero-stats-boundary">
            <HomeStatStrip
              eventCount={eventCount}
              placesCount={placesCount}
              newUsers90Days={newUsers90Days}
              pending={{ events: statsPending, places: statsPending, users: statsPending }}
              error={statsError}
            />
          </div>
        )}
      />
    </div>
  );
}
