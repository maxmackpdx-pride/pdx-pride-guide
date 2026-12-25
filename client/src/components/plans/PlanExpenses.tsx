import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { expenseCents, expenseDollars, recordedShareCents, sharingMembers, type PlanExpense } from "@shared/planExpenses";
import "./FriendPlans.css";
import "./PlanExpenses.css";

type Split = { members: number[]; participants: number[]; payer: number | null; requestId: string };
const people = new Intl.ListFormat("en-US", { type: "conjunction" });

export default function PlanExpenses({ plan }: { plan: FriendPlan }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) summary.current?.focus();
  }, [open]);
  if (plan.invited || !user || !plan.members.some(p => p.id === user.id && p.status === "joined")) return null;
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
            key={user.id}
            viewer={user.id}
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

function Records({ plan, viewer, close }: { plan: FriendPlan; viewer: number; close: () => void }) {
  const client = useQueryClient();
  const members = sharingMembers(plan);
  const ids = members.map(person => person.id);
  const url = friendPlansPath + "/" + encodeURIComponent(plan.id) + "/expenses";
  const queryKey = [url, viewer, members.map(person => [person.id, person.name])];
  const records = useQuery<PlanExpense[]>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", url + "?include=participants")).json(),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 15000,
    retry: 1,
  });
  const [split, setSplit] = useState<Split | null>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const rosterChanged = !!split && ids.join(",") !== split.members.join(",");
  const cents = expenseCents(amount);
  const canSave = !!split && !rosterChanged && split.participants.length >= 2 &&
    split.payer !== null && split.participants.includes(split.payer) && !!cents && !!label.trim();
  const save = useMutation({
    mutationFn: (selection: Split) =>
      apiRequest("POST", url, { label: label.trim(), cents, ...selection }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [url] });
      setLabel("");
      setAmount("");
      setSplit(null);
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
          {!split && (records.data.length === 0 ? (
            <p>No shared expenses yet.</p>
          ) : (
            <div className="fp-members" aria-live="polite">
              <h3 className="fp-expense-total">Your share {expenseDollars(recordedShareCents(records.data))}</h3>
              {records.data.map((row, index) => (
                <article key={index}>
                  <strong>{row.label}</strong>
                  <p>
                    {expenseDollars(row.cents)} shared by {row.people} people
                  </p>
                  {records.data.length > 1 && <p>{expenseDollars(row.shareCents)} for your share</p>}
                  {row.paidBy && <p>Paid by {row.paidBy}</p>}
                  {!!row.sharedWith?.length && <p>Visible to {people.format(["you", ...row.sharedWith])}.</p>}
                </article>
              ))}
            </div>
          ))}
          {members.length < 2 ? (
            <p>You can record an expense once a friend joins.</p>
          ) : split ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (canSave && !save.isPending) save.mutate(split);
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
                <fieldset className="fp-expense-people" disabled={rosterChanged}>
                  <legend>Who’s sharing?</legend>
                  <p>Split equally. Only the people you select can see this expense.</p>
                  <div className="fp-expense-list">
                    {members.map(person => (
                      <label key={person.id}>
                        <input
                          type="checkbox"
                          disabled={person.id === viewer}
                          checked={split.participants.includes(person.id)}
                          onChange={event => setSplit({
                            ...split,
                            payer: !event.target.checked && person.id === split.payer ? null : split.payer,
                            participants: event.target.checked
                              ? [...split.participants, person.id]
                              : split.participants.filter(id => id !== person.id),
                          })}
                        />
                        <strong>{person.name}{person.id === viewer ? " (you)" : ""}</strong>
                      </label>
                    ))}
                  </div>
                  <label>
                    Paid by
                    <select required value={split.payer !== null && ids.includes(split.payer) ? split.payer : ""}
                      onChange={event => setSplit({ ...split, payer: Number(event.target.value) })}>
                      <option value="" disabled>Choose who paid</option>
                      {members.filter(person => split.participants.includes(person.id)).map(person => (
                        <option key={person.id} value={person.id}>
                          {person.name}{person.id === viewer ? " (you)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                </fieldset>
                {rosterChanged ? <>
                  <p role="alert">The group changed. Check who’s sharing before saving.</p>
                  <button type="button" onClick={() => {
                    save.reset();
                    setSplit({ ...split, members: ids, participants: ids.filter(id => split.participants.includes(id)),
                      payer: split.payer !== null && ids.includes(split.payer) ? split.payer : null });
                  }}>Review participants</button>
                </> : split.participants.length < 2 && <p role="status">Choose at least one friend.</p>}
                {save.isError && !rosterChanged && (
                  <p role="alert">{parseApiError(save.error, "Couldn’t save the expense.")}</p>
                )}
                <button type="submit" className="fp-cta" disabled={!canSave}>
                  {save.isPending ? "Saving…" : "Save expense"}
                </button>
              </fieldset>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                save.reset();
                setSplit({ members: ids, participants: ids, payer: viewer, requestId: crypto.randomUUID() });
              }}
            >
              Add expense
            </button>
          )}
        </>
      )}
      <button className={split ? undefined : "fp-cta"} type="button" disabled={save.isPending} onClick={close}>
        Back to plan
      </button>
    </div>
  );
}
