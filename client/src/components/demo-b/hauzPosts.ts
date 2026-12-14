import type { CSSProperties } from "react";
import type { HousingType } from "@shared/housing";

// The world is HAÜZ. “Forming a HAÜS” describes a post, not a change to
// existing household names or the legacy slugs derived from their kickers.
export const hauzPostLabels: Record<HousingType, string> = {
  LOOKING: "Looking",
  OFFERING: "Offering a room",
  FORMING: "Forming a HAÜS",
  MANAGED: "Managed property",
};

export const hauzPostColors: Record<HousingType, string> = {
  LOOKING: "#19E3FF",
  OFFERING: "#FF8C00",
  FORMING: "#2BFF00",
  MANAGED: "#B06BFF",
};

export function hauzPostStyle(type: HousingType) {
  return { "--mbm-acc": hauzPostColors[type] } as CSSProperties;
}
