import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { expenseCents, sharingMembers, type PlanExpense } from "@shared/planExpenses";
import "./FriendPlans.css";
import "./PlanExpenses.css";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const price = (cents: number) => dollars.format(cents / 100);

export default function PlanExpenses({ plan }: { plan: FriendPlan }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) summary.current?.focus();
  }, [open]);
  if (plan.invited) return null;
  return (
    <section aria-label="Shared expenses" className="fp-stack">
      <button
        ref={trigger}
        type="button"
        className="fp-row fp-expense-trigger"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Shared expenses <ChevronRight size={18} aria-hidden />
      </button>
      {open && (
        <div ref={summary} tabIndex={-1} role="group" aria-label="Expense details">
          <Records
            plan={plan}
            close={() => {
              setOpen(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          />
        </div>
      )}
    </section>
  );
}

function Records({ plan, close }: { plan: FriendPlan; close: () => void }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const members = sharingMembers(plan);
  const url = friendPlansPath + "/" + encodeURIComponent(plan.id) + "/expenses";
  const queryKey = [url, user?.id, members.map((person) => person.id)];
  const records = useQuery<PlanExpense[]>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", url)).json(),
    enabled: !!user,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 15000,
    retry: 1,
  });
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const cents = expenseCents(amount);
  const save = useMutation({
    mutationFn: async () =>
      apiRequest("POST", url, {
        label: label.trim(),
        cents,
        requestId,
        members: members.map((p) => p.id),
      }),
    onSuccess: async () => {
      setLabel("");
      setAmount("");
      setAdding(false);
      setRequestId(crypto.randomUUID());
      await client.invalidateQueries({ queryKey: [url] });
    },
    onError: () => void client.invalidateQueries({ queryKey: [friendPlansPath] }),
  });
  return (
    <div className="fp-stack fp-expenses" data-hub="HP1">
      <p className="fp-k">{plan.name} / Optional</p>
      <h2>Shared expenses</h2>
      <p>Keep a record for this plan. No money moves here.</p>
      {records.isError ? (
        <button type="button" onClick={() => void records.refetch()}>
          Retry expenses
        </button>
      ) : records.isPending ? (
        <p role="status">Loading expenses…</p>
      ) : (
        <>
          {records.data.length === 0 ? (
            <p>No shared expenses yet.</p>
          ) : (
            <div className="fp-members">
              {records.data.map((row, index) => (
                <article key={index}>
                  <strong>{row.label}</strong>
                  <p>
                    {price(row.cents)} shared by {row.people} people
                  </p>
                  {records.data.length === 1 && <p>Your share {price(row.shareCents)}</p>}
                </article>
              ))}
              {records.data.length > 1 && (
                <article>
                  <strong>Your share</strong>
                  {records.data.map((row, index) => (
                    <p key={index}>
                      {price(row.shareCents)} for {row.label}
                    </p>
                  ))}
                </article>
              )}
            </div>
          )}
          {members.length < 2 ? (
            <p>You can record an expense once a friend joins.</p>
          ) : adding ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (cents && label.trim() && !save.isPending) save.mutate();
              }}
            >
              <fieldset disabled={save.isPending}>
                <label>
                  Expense name
                  <input required maxLength={64} value={label} onChange={(e) => setLabel(e.target.value)} />
                </label>
                <label>
                  Total amount in dollars
                  <input
                    required
                    inputMode="decimal"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                {amount && !cents && <p role="alert">Enter a positive amount, like 18.50.</p>}
                <p>Shared equally by {members.map((p) => p.name).join(", ")}.</p>
                {save.isError && (
                  <p role="alert">{parseApiError(save.error, "Couldn’t save the expense.")}</p>
                )}
                <button type="submit" className="fp-cta" disabled={!cents || !label.trim()}>
                  {save.isPending ? "Saving…" : "Save expense"}
                </button>
              </fieldset>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                save.reset();
                setAdding(true);
              }}
            >
              Add expense
            </button>
          )}
        </>
      )}
      <button className="fp-cta" type="button" disabled={save.isPending} onClick={close}>
        Back to plan
      </button>
    </div>
  );
}
