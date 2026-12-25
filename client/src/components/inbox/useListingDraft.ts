import { useLayoutEffect, useState } from "react";
import { clearSentDraft } from "./messageDrafts";
import { listingScope, readListing, writeListing, type ListingFields, type ListingTarget } from "./listingDrafts";

export function useListingDraft(target: ListingTarget) {
  const { key, id, recipient, intent } = listingScope(target);
  const scope = JSON.stringify([key, id, recipient, intent]);
  function initial() {
    const saved = readListing(target);
    return { scope, fields: saved?.fields ?? {} as ListingFields, requestId: saved?.requestId,
      failed: false, resume: !!saved && window.history.state?.inboxDraft === id };
  }
  const [draft, setDraft] = useState(initial);
  // Some legacy cards stay mounted across account changes.
  if (scope !== draft.scope) setDraft(initial());
  useLayoutEffect(() => {
    if (!draft.resume) return;
    const frame = requestAnimationFrame(() => {
      const form = document.querySelector<HTMLElement>('[data-inbox-listing="' + id + '"]');
      form?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [draft.resume, id]);

  function edit(values: ListingFields) {
    const fields = { ...draft.fields, ...values };
    const requestId = crypto.randomUUID();
    const failed = !!key && !writeListing(target, fields, requestId);
    setDraft({ scope, fields, requestId, failed, resume: false });
  }
  function sent() {
    if (key && draft.requestId) clearSentDraft(key, draft.requestId);
    setDraft(current => current.scope === scope && current.requestId === draft.requestId
      ? { ...current, fields: {}, failed: false, requestId: undefined, resume: false } : current);
  }
  return { ...draft, id, edit, sent };
}
