import type { FriendPlan } from "./friendPlans";

export type PlanExpense = {
  label: string;
  cents: number;
  people: number;
  shareCents: number;
  /** The other participants' current display names. Only available on a visible split. */
  sharedWith?: string[];
  /** Display name or "you" when a participant explicitly recorded a payer. */
  paidBy?: string;
};

export function sharingMembers(plan: FriendPlan) {
  return plan.members.filter((m) => m.status === "joined").sort((a, b) => a.id - b.id);
}

// Sum only the viewer's server-calculated shares. A hidden record cannot
// contribute to their total, even indirectly through rounding.
export function recordedShareCents(rows: readonly PlanExpense[]) {
  return rows.reduce((sum, row) => sum + BigInt(row.shareCents), 0n);
}

export function expenseDollars(cents: number | bigint) {
  const exact = BigInt(cents);
  return "$" + (exact / 100n).toLocaleString("en-US") + "." + String(exact % 100n).padStart(2, "0");
}

// Decimal input stays exact even for amounts such as 1.15.
export function expenseCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
