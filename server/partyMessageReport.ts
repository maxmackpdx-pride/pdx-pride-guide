import type Database from "better-sqlite3";
import type { Request } from "express";
import type { IStorage } from "./storage";
import { afterzPartyEvidence } from "./afterzDoors";
import { darkPartyEvidence } from "./zaydarkParties";

// Resolve a selected message from the room itself, never from submitted text.
// This exact copy survives expiry only in the private owner review record.
// Receipt subjects and member replies remain separate from the snapshot.
export function partyMessageReport(
  db: Database.Database, storage: Pick<IStorage,"createOwnerDeskItem">,
  req: Request, reporter: number, note: string, now = Date.now(),
) {
  const { kind, partyId, messageId } = req.body.partyMessage ?? {};
  if (reporter !== req.session?.userId || !reporter || !req.is("application/json") ||
      req.get("Sec-Fetch-Site") === "cross-site" ||
      typeof partyId !== "string" || !/^[a-f0-9-]{36}$/i.test(partyId) ||
      !Number.isSafeInteger(messageId) || messageId<1) return;
  const consent = req.session.zaydarkMapConsent;
  const snapshot = kind === "afterz" ? afterzPartyEvidence(db,partyId,messageId,reporter,now)
    : kind === "zd" && consent?.userId === reporter && consent.version === "zaydark18/v1"
      ? darkPartyEvidence(db,partyId,messageId,reporter,now) : undefined;
  if (!snapshot) return;
  return storage.createOwnerDeskItem({
    kind:"feedback", title: (kind === "afterz" ? "Afterz" : "ZayDark") + " party message report",
    severity:"HIGH", summary:note.slice(0,160),
    body:`Room ${partyId} · Message ${messageId}\nOriginal message\n${snapshot}\n\nReporter’s note\n${note}`,
    metaJson:{ kind, partyId, messageId, reportedAt:now },
  });
}
