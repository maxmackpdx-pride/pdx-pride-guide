import { readRoom, roomPath } from "./discoveryRooms";
const origin = "https://www.zaylist.com";
const marker = /^\/\?authResume=[0-9a-f]{32}$/;
const pendingKey = "zaylist.google.open-item";
const MAX_AGE = 15 * 60_000;

export function safeMapReturnTo(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\r\n\\]/.test(value)) return undefined;
  // Signed OAuth state can carry a random reference, never the private tab data.
  if (marker.test(value)) return value;
  try {
    const url = new URL(value, origin);
    return url.origin === origin && ["/placez/map", "/map"].includes(url.pathname) ? url.pathname + url.search : undefined;
  } catch { return undefined; }
}

// Only ordinary item selectors are kept across Google sign-in. Do not retain
// fragments, invite credentials, free-text searches or arbitrary return URLs.
export function publicItemPath(value: string): string | undefined {
  if (!value.startsWith("/") || value.startsWith("//") || /[\r\n\\]/.test(value)) return;
  const url = new URL(value, origin);
  const path = url.pathname;
  if (url.origin !== origin) return;
  if (path === "/" || path === "/b" || path === "/b/") {
    const room = readRoom(url.searchParams.get("drawer"));
    if (!room) return path === "/" ? undefined : "/b";
    // The root shell shares the B drawer allowlist. Never carry a previous
    // account's staff context into the public return marker.
    if (room === "hub") {
      if (["work", "admin", "manage"].includes(url.searchParams.get("tab") ?? "")) url.searchParams.delete("tab");
      url.searchParams.delete("section");
    }
    const drawer = roomPath(room, url.searchParams);
    return path === "/" ? drawer.replace(/^\/b\?/, "/?") : drawer;
  }
  if (!/^\/(?:(?:events|directory|outzide)(?:\/[\w%-]+){0,2}|boardz|needz|scenez|z\/[\w-]+)\/?$/.test(path)) return;
  const query = new URLSearchParams();
  for (const name of ["event", "chat", "night", "schedule", "place", "resource", "community", "board", "post", "intent", "compose", "type", "beach", "day", "date", "tab", "layout"]) {
    const raw = url.searchParams.get(name);
    if (raw && raw.length <= 180 && !/[\r\n]/.test(raw)) query.set(name, raw);
  }
  return path + (query.size ? "?" + query.toString() : "");
}

export function rememberItem(path: string, storage: Storage, now = Date.now()) {
  const item = publicItemPath(path);
  if (!item) return;
  const token = crypto.randomUUID().replaceAll("-", "");
  const callback = "/?authResume=" + token;
  storage.setItem(pendingKey, JSON.stringify({ callback, item, now }));
  return callback;
}

export function takeItem(callback: string, storage: Storage, now = Date.now()): string | undefined {
  if (!marker.test(callback)) return;
  const record = JSON.parse(storage.getItem(pendingKey) || "null");
  if (!record || record.callback !== callback) return;
  storage.removeItem(pendingKey);
  if (!Number.isFinite(record.now) || record.now > now || now - record.now > MAX_AGE || typeof record.item !== "string") return;
  return publicItemPath(record.item);
}
