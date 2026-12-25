import type { DecisionContext } from "@shared/decisionInbox";
import type { IStorage } from "./storage";

/** One Inbox item (and its push) for anything waiting on someone's yes or no. */
export type NoticeInput = {
  to: number;
  subject: string;
  body: string;
  context: DecisionContext;
  thread: string;
  label?: string | null;
};
export type NoticeSource = {
  actor: number;
  ref: string;
  revision: number;
  kind: "invitation" | "ballot" | "attendance" | "pickup" | "dinner";
};
export type DecisionNotice = ((input: NoticeInput) => void) & {
  outbox?: {
    checks: Partial<Record<NoticeSource["kind"], (source: NoticeSource, to: number) => string | undefined>>;
    stage: (source: NoticeSource, notice: NoticeInput) => () => boolean;
    pending?: (source: NoticeSource) => Array<() => boolean>;
  };
};

export function stageNotice(inbox: DecisionNotice | undefined, source: NoticeSource, input: NoticeInput) {
  if (inbox?.outbox) return inbox.outbox.stage(source, input);
  return () => {
    inbox?.(input);
    return true;
  };
}

/**
 * Sends from the shared Zaylist sender, never from the other member, so an
 * Afterz or ZayDark request can't reveal anyone's public profile. Callers
 * notify only after the state actually changed, so a second tap, another
 * device or an old notification never repeats a decision.
 */
export function createDecisionNotifier(storage: Pick<IStorage, "sendMessage" | "resolveGuideAdminUser">): DecisionNotice {
  return ({ to, subject, body, context, thread, label }) => {
    try {
      const sender = storage.resolveGuideAdminUser();
      if (!sender || !Number.isSafeInteger(to) || to <= 0 || sender.id === to) return;
      storage.sendMessage(sender.id, to, subject, body, {
        threadId: thread,
        contextType: context,
        contextLabel: label ?? null,
      });
    } catch (error) {
      console.warn("[decision-inbox] notice failed", context, error);
    }
  };
}
