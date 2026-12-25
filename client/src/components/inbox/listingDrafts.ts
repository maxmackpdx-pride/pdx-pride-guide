import { listingHref } from "../../lib/boardRoom";
import { draftKey, loadDraft, saveDraft } from "./messageDrafts";

// Applications and ordinary questions about a gig have different recipients'
// actions. Artitz cards are Sellz listings viewed through the artist section.
const boards = { giftz: "giftz", sellz: "sellz", artitz: "sellz", housing: "housing", gigz: "gigz", "gig-note": "gigz" } as const;
type Source = keyof typeof boards;
export function listingDraftHref(id: string): string | null {
  const match = /^([a-z-]+):([1-9]\d*)$/.exec(id);
  if (!match || !Object.hasOwn(boards, match[1]) || !Number.isSafeInteger(Number(match[2]))) return null;
  const board = boards[match[1] as Source];
  return listingHref(board, board + ":" + match[2]) + "&listing=1" + (match[1] === "artitz" ? "&art=1" : "");
}

export type ListingTarget = {
  viewer?: number | null;
  source: Source;
  id: number;
  title: string;
  handle: string;
  recipient?: number | null;
  intent?: string;
};

export function listingScope(target: ListingTarget) {
  const id = target.source + ":" + target.id;
  const key = target.viewer && target.viewer !== target.recipient && listingDraftHref(id)
    ? draftKey(target.viewer, "listing", id) : "";
  const recipient = target.recipient ? String(target.recipient) : target.handle;
  return { key, id, recipient, intent: target.intent || "" };
}

const limits = { note: 1000, offer: 80, fee: 80, availability: 120, message: 500, details: 500, callTime: 5 };
export type ListingFields = Partial<Record<keyof typeof limits, string>> & { quote?: boolean };

// Copy only fields the server accepts. No attachments, object URLs, photos,
// arbitrary FormData keys or separate profile metadata belong in the draft.
function textFields(raw: ListingFields) {
  const result: ListingFields = {};
  for (const k of Object.keys(limits) as (keyof typeof limits)[]) {
    const v = raw[k];
    if (typeof v === "string") result[k] = v.slice(0, limits[k]);
  }
  if (raw.quote === true) result.quote = true;
  return result;
}

export function readListing(target: ListingTarget) {
  const { key, recipient, intent } = listingScope(target);
  const draft = key && loadDraft(key);
  if (!draft) return null;
  try {
    const saved = JSON.parse(draft.body);
    if (saved.recipient !== recipient || saved.intent !== intent || !saved.fields) return null;
    return { fields: textFields(saved.fields), requestId: draft.requestId };
  } catch { return null; }
}

export function writeListing(target: ListingTarget, fields: ListingFields, requestId: string) {
  const { key, recipient, intent } = listingScope(target);
  if (!key) return false;
  const safe = textFields(fields);
  const hasText = Object.values(safe).some(v => typeof v === "string" && v.trim());
  return saveDraft(key, { requestId, handle: target.handle, title: target.title,
    body: hasText ? JSON.stringify({ recipient, intent, fields: safe }) : "" });
}
