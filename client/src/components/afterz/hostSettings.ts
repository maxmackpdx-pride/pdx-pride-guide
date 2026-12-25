import type { AfterzPlan } from "@shared/afterzPlans";

type Room = { role: string; capacity?: number; houseRules?: string; plan?: AfterzPlan };

// U144–145. Always start from blank defaults. A room response also contains
// guest records, private instructions and permissions that must never transfer.
export function reusableSettings(room: Room) {
  if (room.role !== "host" || !room.capacity) throw new Error("Only the host can copy these settings.");
  return {
    capacity: room.capacity,
    houseRules: room.houseRules ?? "",
    entryCutoff: room.plan?.door?.entryCutoff ?? undefined,
  };
}
export type ReusableSettings = ReturnType<typeof reusableSettings>;

// Use the existing houseRules field, so every invite and consent screen sees
// the same human-readable agreement. Never silently add terms to an empty room.
export const rulePairs = [
  { label: "Alcohol", on: "Alcohol allowed", off: "No alcohol" },
  { label: "Substances", on: "Substances allowed", off: "No substances" },
] as const;
export const ruleLength = 800;
export const tagLimit = 3;

export function houseRuleTools(value: string) {
  const lines = value.split("\n");
  const tags = lines.filter(line => line.startsWith("• "));
  const append = (item: string) => (value.trimEnd() + "\n" + item).trimStart();
  return {
    tags,
    addTag(text: string) {
      const tag = "• " + text.trim();
      if (!text.trim() || tags.length >= tagLimit || tags.some(line => line.toLowerCase() === tag.toLowerCase())) return null;
      const next = append(tag);
      return next.length <= ruleLength ? next : null;
    },
    removeTag(tag: string) {
      return lines.filter(line => line !== tag).join("\n");
    },
    controls: rulePairs.map(({label, on, off}) => {
      const checked = lines.includes(on);
      const next = lines.filter(line => line !== on && line !== off)
        .concat(checked ? off : on).join("\n").trimStart();
      return { label, checked, specified: checked || lines.includes(off), next };
    }),
  };
}
