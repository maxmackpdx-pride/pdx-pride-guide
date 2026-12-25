// A draft belongs to one member in one browser tab. Draft content never enters
// the URL, navigation state, conversation cache or the index shown in Inbox.
export type DraftKind = "thread" | "new" | "mizzed" | "listing";
export type DraftRef = { kind: DraftKind; id: string };
export type MailDraft = { body: string; handle: string; title?: string; requestId: string; attempted?: boolean };

function prefix(owner: number, kind: DraftKind) {
  return kind === "mizzed" ? "zaylist.mizzed.draft." + owner + "."
    : "zaylist.inbox.draft." + owner + "." + kind + ".";
}

export function draftKey(owner: number, kind: DraftKind, id: string) {
  return prefix(owner, kind) + id;
}

export function loadDraft(key: string): MailDraft | null {
  try {
    const row = JSON.parse(sessionStorage.getItem(key) || "null");
    if (typeof row?.body !== "string" || !row.body.trim() || typeof row?.requestId !== "string") return null;
    return {body: row.body, requestId: row.requestId, attempted: row.attempted === true,
      ...(typeof row.title === "string" ? {title: row.title} : {}),
      handle: typeof row.handle === "string" ? row.handle : ""};
  } catch { return null; }
}

export function saveDraft(key: string, draft: MailDraft) {
  try {
    if (draft.body.trim()) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  } catch { return false; }
}

// A previous browser request can succeed after the user has left the thread,
// reopened it and started a new message. Only clear its own earlier draft.
export function clearSentDraft(key: string, requestId: string) {
  if (loadDraft(key)?.requestId !== requestId) return;
  try { sessionStorage.removeItem(key); } catch { /* Storage was disabled. */ }
}

export function listDrafts(owner: number): DraftRef[] {
  const drafts: DraftRef[] = [];
  try {
    for (const kind of ["thread","new","mizzed","listing"] as const) {
      const start = prefix(owner, kind);
      for (let i=0; i<sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (!key?.startsWith(start)) continue;
        const id = key.slice(start.length);
        if (!id || (kind === "mizzed" && !/^[1-9]\d*$/.test(id))) continue;
        if (loadDraft(key)) drafts.push({ kind, id });
      }
    }
  } catch { /* The editor still works in memory when storage is unavailable. */ }
  return drafts;
}
