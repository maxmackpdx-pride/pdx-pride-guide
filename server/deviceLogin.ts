import { randomBytes, randomInt } from "node:crypto";
import type { Express, Request } from "express";

declare module "express-session" {
  interface SessionData {
    deviceLogin?: string;
  }
}

type Pairing = {
  desktop: string;
  expires: number;
  code: string;
  attempts: number;
  approval?: { phone: string; userId: number };
};

// An intentional single-instance, short-lived exchange. A restart cancels outstanding
// requests. Neither the QR nor the displayed digits are a login credential on their own.
export function registerDeviceLogin(
  app: Express,
  options: {
    sameOrigin: (req: Request) => boolean;
    eligibleUsername: (id: number) => string | null;
    now?: () => number;
  },
) {
  const pending = new Map<string, Pairing>();
  const now = options.now ?? Date.now;
  const ttlMs = 120_000;
  const prune = () => {
    for (const [id, item] of pending)
      if (item.expires <= now()) pending.delete(id);
  };
  setInterval(prune, 30_000).unref();

  app.post("/api/auth/device/:action", (req, res) => {
    res.set("Cache-Control", "no-store");
    const stop = (status = 410) => res.status(status).json({ state: "closed" });
    if (!options.sameOrigin(req) || !req.is("application/json"))
      return stop(403);
    const action = req.params.action;
    const session = req.session;
    const signedIn = session.userId || session.promoterId || session.isAdmin;
    if (action === "start") {
      if (signedIn) return stop(409);
      if (session.deviceLogin) pending.delete(session.deviceLogin);
      if (pending.size >= 2000) return stop(429);
      const id = randomBytes(32).toString("hex");
      const code = String(randomInt(100000, 1000000));
      session.deviceLogin = id;
      pending.set(id, {
        desktop: req.sessionID,
        expires: now() + ttlMs,
        code,
        attempts: 0,
      });
      return res.json({ id, code, ttlMs });
    }
    const id = req.body?.id;
    const item =
      typeof id === "string" && id.length === 64 ? pending.get(id) : undefined;
    if (!item || item.expires <= now()) return stop();
    if (action === "approve" || action === "decline") {
      if (
        !session.userId ||
        !options.eligibleUsername(session.userId) ||
        req.sessionID === item.desktop
      )
        return stop(403);
      if (action === "decline") {
        if (item.approval && item.approval.phone !== req.sessionID)
          return stop(403);
        pending.delete(id);
        return res.json({ state: "closed" });
      }
      if (item.approval) return stop(409);
      if (req.body.code !== item.code) {
        if (++item.attempts >= 3) {
          pending.delete(id);
          return stop();
        }
        return res.status(400).json({ state: "mismatch" });
      }
      item.approval = { phone: req.sessionID, userId: session.userId };
      return res.json({ state: "approved" });
    }
    if (
      signedIn ||
      session.deviceLogin !== id ||
      req.sessionID !== item.desktop
    )
      return stop(403);
    if (action === "cancel") {
      pending.delete(id);
      delete session.deviceLogin;
      return res.json({ state: "closed" });
    }
    if (action === "status") {
      if (!item.approval) return res.json({ state: "pending" });
      const username = options.eligibleUsername(item.approval.userId);
      if (!username) {
        pending.delete(id);
        return stop();
      }
      return res.json({ state: "approved", username });
    }
    if (action !== "finish" || !item.approval) return stop(409);
    // Consume before any asynchronous work. Check the original phone session again
    // and create a fresh member session without transferring admin flags or consent.
    const { phone, userId } = item.approval;
    pending.delete(id);
    req.sessionStore.get(phone, (error, source) => {
      if (
        error ||
        source?.userId !== userId ||
        now() >= item.expires ||
        !options.eligibleUsername(userId)
      )
        return stop();
      session.regenerate((err) => {
        if (err) return stop(500);
        req.session.userId = userId;
        req.session.save((saveError) =>
          saveError ? stop(500) : res.json({ state: "signedIn" }),
        );
      });
    });
  });
}
