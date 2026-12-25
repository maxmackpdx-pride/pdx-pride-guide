import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Utensils } from "lucide-react";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { pacificTodayDate } from "@shared/missedConnections";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import "./PlanDinner.css";

export const dinnerRevision = (plan: FriendPlan) => plan.dinnerRevision ?? plan.dinner?.revision ?? 0;
export const tableSize = (party: number) => party === 5 ? "5+" : String(party);
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit",
});

type DinnerRequest =
  | { action: "dinner"; placeId: number; startsAt: string; partySize: number; expectedRevision: number }
  | { action: "retryDinner"; expectedRevision: number };

export function useDinnerAction(plan: FriendPlan) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: DinnerRequest): Promise<{ id: string; deliveryPending?: boolean }> =>
      (await apiRequest("POST", friendPlansPath + "/" + plan.id, body)).json(),
    retry: false,
    onSettled: async () => {
      void client.invalidateQueries({ queryKey: ["/api/inbox/delivery"] });
      await client.invalidateQueries({ queryKey: [friendPlansPath, plan.creator.id] });
    },
  });
}

// A failed alert has its own action. It cannot replace a stop or resubmit a dinner edit.
export function DinnerDelivery({ plan, pending = false }: { plan: FriendPlan; pending?: boolean }) {
  const retry = useDinnerAction(plan);
  const revision = dinnerRevision(plan);
  const sent = retry.isSuccess && !retry.data.deliveryPending && retry.variables.expectedRevision === revision;
  // A fresh plan can clear a failure that another device has already resolved.
  if (!(plan.dinner?.notifyFailed ?? pending)) return sent ? <p role="status">Group update sent.</p> : null;
  return <section className="fp-dinner-delivery" data-plan="W515">
    <p role="status">Dinner saved. The group update didn’t send.</p>
    {retry.isError && <p role="alert">{parseApiError(retry.error, "Couldn’t send the update. Try again.")}</p>}
    <button type="button" disabled={retry.isPending}
      onClick={() => retry.mutate({ action: "retryDinner", expectedRevision: revision })}>
      {retry.isPending ? "Sending…" : "Retry message"}
    </button>
  </section>;
}

export function DinnerSlot({ plan, mine, open }: { plan: FriendPlan; mine: boolean; open: () => void }) {
  const dinner = plan.dinner;
  const editable = mine && !plan.invited && pacificTodayDate(plan.startsAt) >= pacificTodayDate(Date.now());
  if (!dinner && !editable) return null;
  return <section className="fp-dinner-slot" data-plan={dinner ? "W053" : "W044"} aria-label="Plan dinner">
    {dinner ? <>
      {plan.invited && <h3>{clock.format(dinner.startsAt)} · {dinner.name}</h3>}
      <p>Dinner for {tableSize(dinner.partySize)}. Confirm your table directly with the restaurant.</p>
      {editable && <button type="button" onClick={open}>Change dinner</button>}
      {mine && !plan.invited && <DinnerDelivery plan={plan} />}
    </> : <>
      {dinnerRevision(plan) > 0 && <p>The previous dinner place is unavailable. Choose another place.</p>}
      <button type="button" className="fp-row" aria-label="Dinner or drinks" onClick={open}>
        <Utensils size={20} aria-hidden />
        <span>Dinner or drinks<small>Pick a stop in Placez</small></span>
        <ChevronRight size={20} aria-hidden />
      </button>
    </>}
  </section>;
}
