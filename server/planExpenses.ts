import type Database from "better-sqlite3";
import type { Express, Response } from "express";
import { z } from "zod";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { sharingMembers, type PlanExpense } from "@shared/planExpenses";

const memberIds = z.array(z.number().int().positive().safe()).min(2).max(51);
const record = z
  .object({
    requestId: z.string().uuid(),
    label: z.string().trim().min(1).max(64),
    cents: z.number().int().positive().safe(),
    // The full joined roster guards against a stale draft. Older clients
    // send only this field and split the amount with everyone on it.
    members: memberIds,
    participants: memberIds.optional(),
    payer: z.number().int().positive().safe().optional(),
  })
  .strict();

type Entry = { label: string; cents: number; members: string; payer: number | null };

/** Register below the private plan auth, no-store and same-origin middleware. */
export function registerPlanExpenses(
  app: Express,
  db: Database.Database,
  getPlan: (planId: string, viewer: number) => FriendPlan | null,
  moderate: (res: Response, board: string, fields: Record<string, string>) => boolean,
) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS friend_plan_expenses (
      plan TEXT NOT NULL REFERENCES friend_plans(id) ON DELETE CASCADE,
      author INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_id TEXT NOT NULL, label TEXT NOT NULL, cents INTEGER NOT NULL,
      members TEXT NOT NULL,
      payer INTEGER REFERENCES users(id) ON DELETE SET NULL,
      PRIMARY KEY(plan,author,request_id)
    )
  `);
  // The author of a legacy entry wasn't necessarily the person who paid.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('friend_plan_expenses') WHERE name='payer'").get())
    db.exec("ALTER TABLE friend_plan_expenses ADD COLUMN payer INTEGER REFERENCES users(id) ON DELETE SET NULL");
  const path = friendPlansPath + "/:id/expenses";
  const all = db.prepare("SELECT label,cents,members,payer FROM friend_plan_expenses WHERE plan=? ORDER BY rowid");
  const existing = db.prepare(
    "SELECT label,cents,members,payer FROM friend_plan_expenses WHERE plan=? AND author=? AND request_id=?",
  );
  const add = db.prepare(
    "INSERT INTO friend_plan_expenses(plan,author,request_id,label,cents,members,payer) VALUES(?,?,?,?,?,?,?)",
  );

  function roster(id: string, viewer: number) {
    const plan = getPlan(id, viewer);
    if (!plan || plan.invited) return null;
    const joined = sharingMembers(plan);
    return joined.some(person => person.id === viewer) ? joined : null;
  }

  app.get(path, (req, res) => {
    const viewer = res.locals.viewer as number;
    const joined = roster(String(req.params.id), viewer);
    if (!joined) return res.status(404).json({ error: "This plan is unavailable." });
    const visible = new Map(joined.map(person => [person.id, person.name]));
    const expenses: PlanExpense[] = [];
    for (const row of all.iterate(req.params.id) as IterableIterator<Entry>) {
      // A later join never changes existing amounts or reveals old records.
      // Hide the whole entry if a participant is no longer visible to this viewer.
      const participants = JSON.parse(row.members) as number[];
      const position = participants.indexOf(viewer);
      if (position < 0 || !participants.every((id) => visible.has(id))) continue;
      const people = participants.length;
      // Distribute the leftover cents once in the saved order so shares add up exactly.
      const shareCents = Math.floor(row.cents / people) + Number(position < row.cents % people);
      const entry: PlanExpense = { label: row.label, cents: row.cents, people, shareCents };
      if (req.query.include === "participants") {
        entry.sharedWith = participants.filter(id => id !== viewer).map(id => visible.get(id)!);
        if (row.payer !== null && participants.includes(row.payer))
          entry.paidBy = row.payer === viewer ? "you" : visible.get(row.payer);
      }
      expenses.push(entry);
    }
    res.json(expenses);
  });

  const save = db.transaction((id: string, viewer: number, data: z.infer<typeof record>) => {
    const ids = roster(id, viewer)?.map(person => person.id);
    if (!ids) return 404;
    const participants = data.participants ?? data.members;
    const payer = data.payer ?? null;
    if (payer !== null && !participants.includes(payer)) return 422;
    if (!participants.includes(viewer) || new Set(participants).size !== participants.length ||
        !participants.every(person => data.members.includes(person))) return 400;
    if (!participants.every(person => ids.includes(person))) return 409;
    // Keep the same deterministic remainder order across selections and retries.
    // Only the saved participants belong in the persisted members column.
    const members = JSON.stringify(ids.filter(person => participants.includes(person)));
    const prior = existing.get(id, viewer, data.requestId) as Entry | undefined;
    if (prior) {
      return prior.label === data.label && prior.cents === data.cents && prior.members === members && prior.payer === payer
        ? 200
        : 409;
    }
    if (JSON.stringify(ids) !== JSON.stringify(data.members)) return 409;
    add.run(id, viewer, data.requestId, data.label, data.cents, members, payer);
    return 201;
  });

  app.post(path, (req, res) => {
    const parsed = record.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the expense name, amount and participants." });
    const viewer = res.locals.viewer as number;
    if (moderate(res, "Private plan", { expense: parsed.data.label })) return;
    const status = save.immediate(String(req.params.id), viewer, parsed.data);
    if (status === 400)
      return res.status(400).json({ error: "Include yourself and at least one friend who joined this plan." });
    if (status === 422)
      return res.status(422).json({ error: "Choose a payer from the people sharing this expense." });
    if (status === 404) return res.status(404).json({ error: "This plan is unavailable." });
    if (status === 409)
      return res.status(409).json({ error: "The plan changed. Check who’s sharing and try again." });
    res.status(status).json({ saved: true });
  });
}
