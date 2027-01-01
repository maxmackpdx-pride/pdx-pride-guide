import type { ReactNode } from "react";
import BoardHero from "@/components/BoardHero";
import BoardStatsBar from "@/components/BoardStatsBar";
import type { NudeBeachTab, NudeBeachesSnapshot } from "@shared/nudeBeaches";
import { formatWindStat, normalizeSwimStatusLabel } from "@shared/nudeBeaches";

type Props = {
  activeTab: NudeBeachTab;
  snapshot?: NudeBeachesSnapshot | null;
  statsKey?: string;
  tabs?: ReactNode;
};

export default function NudeBeachesHero({ activeTab, snapshot, statsKey, tabs }: Props) {
  const isRooster = activeTab === "rooster-rock";
  const roosterWind = formatWindStat(snapshot?.roosterRock.wind);
  const sauvieWind = formatWindStat(snapshot?.sauvieIsland.wind);

  const stats = isRooster
    ? [
        {
          num: snapshot?.roosterRock.airTempF != null ? `${snapshot.roosterRock.airTempF}°` : "-",
          label: "air temp",
          color: "var(--neon-orange, #FF7B00)",
        },
        {
          num:
            snapshot?.roosterRock.waterTempF != null
              ? `${Math.round(snapshot.roosterRock.waterTempF)}°`
              : "-",
          label: "water temp",
          color: "#19e3ff",
        },
        {
          num: roosterWind.value,
          label: roosterWind.label,
          color: "var(--neon-orange, #FF7B00)",
        },
      ]
    : [
        {
          num:
            normalizeSwimStatusLabel(
              snapshot?.sauvieIsland.swimStatusLabel,
              snapshot?.sauvieIsland.swimStatus,
            ) || "-",
          label: "Collins swim",
          color: "var(--green-acid, #2BFF00)",
        },
        {
          num: snapshot?.sauvieIsland.airTempF != null ? `${snapshot.sauvieIsland.airTempF}°` : "-",
          label: "air temp",
          color: "var(--green-acid, #2BFF00)",
        },
        {
          num: sauvieWind.value,
          label: sauvieWind.label,
          color: "var(--neon-cyan, #19e3ff)",
        },
      ];

  return (
    <>
      <div className="nude-beaches-hero-row">
        <div className="nude-beaches-hero-row__brand">
          <img className="nude-beaches-hero-row__zout" src="/brand/family/outzide.svg" alt="Outzide" />
        </div>
        <BoardHero
          accent={isRooster ? "orange" : "green"}
          kicker={isRooster ? "Columbia River · Corbett" : "Sauvie Island · Collins Beach"}
          title={
            isRooster ? (
              <>
                Rooster <span className="board-hero__title-local-accent">Rock</span>
              </>
            ) : (
              <>
                Sauvie <span className="board-hero__title-local-accent">Island</span>
              </>
            )
          }
          lede={
            isRooster
              ? "River level, air and water temps, forecast, directions, and day-use parking pass info - plus a shared beach chat that opens when you plan a check-in with your username. GPS only confirms when you are there."
              : "Swim Guide water quality, Sauvie Island Parking permits, island weather, and the links Collins Beach travelers use."
          }
        />
        {tabs}
      </div>
      <BoardStatsBar key={statsKey ?? activeTab} stats={stats} variant="band" showLive={false} />
    </>
  );
}
