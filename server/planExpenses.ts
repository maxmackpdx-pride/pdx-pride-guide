import type Database from "better-sqlite3";
import type { Express, Response } from "express";
import { z } from "zod";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { sharingMembers, type PlanExpense } from "@shared/planExpenses";

const record = z
  .object({
    requestId: z.string().uuid(),
    label: z.string().trim().min(1).max(64),
    cents: z.number().int().positive().safe(),
    members: z.array(z.number().int().positive().safe()).min(2).max(51),
  })
  .strict();

type Entry = { label: string; cents: number; members: string };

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
      PRIMARY KEY(plan,author,request_id)
    )
  `);
  const path = friendPlansPath + "/:id/expenses";
  const all = db.prepare("SELECT label,cents,members FROM friend_plan_expenses WHERE plan=? ORDER BY rowid");
  const existing = db.prepare(
    "SELECT label,cents,members FROM friend_plan_expenses WHERE plan=? AND author=? AND request_id=?",
  );
  const add = db.prepare(
    "INSERT INTO friend_plan_expenses(plan,author,request_id,label,cents,members) VALUES(?,?,?,?,?,?)",
  );

  function roster(id: string, viewer: number) {
    const plan = getPlan(id, viewer);
    if (!plan || plan.invited) return null;
    const ids = sharingMembers(plan).map((p) => p.id);
    return ids.includes(viewer) ? ids : null;
  }

  app.get(path, (req, res) => {
    const viewer = res.locals.viewer as number;
    const ids = roster(String(req.params.id), viewer);
    if (!ids) return res.status(404).json({ error: "This plan is unavailable." });
    const visible = new Set(ids);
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
      expenses.push({ label: row.label, cents: row.cents, people, shareCents });
    }
    res.json(expenses);
  });

  const save = db.transaction((id: string, viewer: number, data: z.infer<typeof record>) => {
    const ids = roster(id, viewer);
    if (!ids) return 404;
    const members = JSON.stringify(data.members);
    const prior = existing.get(id, viewer, data.requestId) as Entry | undefined;
    if (prior) {
      return prior.label === data.label && prior.cents === data.cents && prior.members === members
        ? 200
        : 409;
    }
    if (JSON.stringify(ids) !== members) return 409;
    add.run(id, viewer, data.requestId, data.label, data.cents, members);
    return 201;
  });

  app.post(path, (req, res) => {
    const parsed = record.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the expense name and amount." });
    const viewer = res.locals.viewer as number;
    if (moderate(res, "Private plan", { expense: parsed.data.label })) return;
    const status = save(String(req.params.id), viewer, parsed.data);
    if (status === 404) return res.status(404).json({ error: "This plan is unavailable." });
    if (status === 409)
      return res.status(409).json({ error: "The plan changed. Check who’s sharing and try again." });
    res.status(status).json({ saved: true });
  });
}
