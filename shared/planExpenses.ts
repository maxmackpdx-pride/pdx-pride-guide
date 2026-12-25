import type { FriendPlan } from "./friendPlans";

export type PlanExpense = {
  label: string;
  cents: number;
  people: number;
  shareCents: number;
};

export function sharingMembers(plan: FriendPlan) {
  return plan.members.filter((m) => m.status === "joined").sort((a, b) => a.id - b.id);
}

// Decimal input stays exact even for amounts such as 1.15.
export function expenseCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
