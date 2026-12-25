import type { Database } from "better-sqlite3";

// The one-hour minimum applies only to owner messages sent platform-wide.
const ownerMinimumSeconds = 60 * 60;
export function claimPlatformBroadcast(db: Database, seconds: string | undefined, now = Date.now()) {
  const configured = Number(seconds?.trim() || ownerMinimumSeconds);
  const duration = Math.max(ownerMinimumSeconds, configured) * 1000;
  if (!Number.isSafeInteger(configured) || configured <= 0 || !Number.isSafeInteger(now + duration))
    return { ok: false, reason: "unconfigured" } as const;
  db.exec(
    "CREATE TABLE IF NOT EXISTS platform_broadcast_clock (slot INTEGER PRIMARY KEY, until_ms INTEGER NOT NULL)",
  );
  return db
    .transaction(() => {
      const until = db.prepare("SELECT until_ms FROM platform_broadcast_clock WHERE slot=1").pluck().get() as
        number | undefined;
      if (until && now < until)
        return { ok: false, reason: "cooldown", retryIn: Math.ceil((until - now) / 1000) } as const;
      db.prepare("INSERT OR REPLACE INTO platform_broadcast_clock VALUES (1,?)").run(now + duration);
      return { ok: true } as const;
    })
    .immediate();
}

export function platformDestination(value: string) {
  if (!value.startsWith("/") || /^\/[/\\]/.test(value) || /[\x00-\x1f\x7f]/.test(value)) return null;
  try {
    const url = new URL(value, "https://zaylist.com");
    if (url.origin !== "https://zaylist.com" || url.pathname.startsWith("//")) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export function mayReceiveBroadcast(
  user: { status?: string | null; calmMode?: boolean | null } | undefined,
  allowed: boolean,
) {
  return user?.status === "active" && !user.calmMode && allowed;
}
