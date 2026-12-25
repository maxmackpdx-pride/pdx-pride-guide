import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Clock, MapPin, X } from "lucide-react";
import { exchangesPath, type Exchange, type ExchangeBoard } from "@shared/glitzExchanges";
import { parsePacificDateTime } from "@shared/missedConnections";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scrollLock";
import "../plans/FriendPlans.css";
import "./Exchanges.css";

type Target = { board?: ExchangeBoard; interestId?: number; postId?: number; threadId?: string };
function matches(row: Exchange, target: Target) {
  return (
    (!target.board || row.board === target.board) &&
    (!target.interestId || row.interestId === target.interestId) &&
    (!target.postId || row.postId === target.postId) &&
    (!target.threadId || row.threadId === target.threadId)
  );
}
const date = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const price = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 });
function label(row: Exchange) {
  return row.state === "confirmed"
    ? "Both confirmed"
    : row.state === "suggested"
      ? row.owner
        ? "Waiting for an answer"
        : "Review pickup"
      : row.state === "change"
        ? "Change requested"
        : row.owner
          ? "Suggest pickup"
          : "Message sent";
}
function Details({
  row,
  close,
  chat,
  done,
}: {
  row: Exchange;
  close: () => void;
  chat: boolean;
  done: (text: string) => void;
}) {
  const { openSheet } = useInboxSheet();
  const client = useQueryClient();
  const [invalid, setInvalid] = useState(false);
  const [verify, setVerify] = useState<"cancel" | "received" | null>(null);
  const save = useMutation({
    mutationFn: async (data: {
      action: "suggest" | "confirm" | "change" | "cancel" | "received";
      point?: string;
      at?: number;
    }) => {
      await apiRequest("POST", exchangesPath, {
        board: row.board,
        interestId: row.interestId,
        revision: row.revision,
        ...data,
      });
    },
    onSuccess: async (_result, data) => {
      if (data.action === "cancel")
        done("Pickup cancelled. The listing is available again. The old meeting point has been removed.");
      if (data.action === "received") done("Handoff complete. The listing has been archived.");
      void client.invalidateQueries({ queryKey: ["/api/messages/thread", row.threadId] });
      for (const key of [
        "/api/board-archive",
        "/api/board-collection",
        "/api/messages/inbox",
        "/api/messages/sent",
        "/api/messages/unread-count",
        "/api/gifting",
        "/api/gifting/mine",
        "/api/sellz",
        "/api/sellz/mine",
      ]) {
        void client.invalidateQueries({ queryKey: [key] });
      }
      await client.invalidateQueries({ queryKey: [exchangesPath] });
    },
    onError: () => void client.invalidateQueries({ queryKey: [exchangesPath] }),
  });
  const held = row.state === "confirmed";
  const expired = row.state === "suggested" && !!row.at && row.at <= Date.now();
  const propose = row.owner && (expired || row.state === "contact" || row.state === "change");
  return (
    <fieldset className="gx-item" data-market={row.market} disabled={save.isPending}>
      <p className="fp-k">
        {row.market} / {label(row)}
      </p>
      <h2>{row.title}</h2>
      <p>
        {row.priceCents === null ? "Free" : price.format(row.priceCents / 100)} · @{row.peer}
      </p>
      {row.at && (
        <div className="gx-place">
          <strong>
            <Clock size={18} />
            {date.format(row.at)} PT
          </strong>
          <p>
            {held && <MapPin size={18} aria-hidden />}
            {row.point}
          </p>
          <p>
            {held
              ? "Reserved. Only the two of you see this pickup."
              : expired
                ? "This time has passed."
                : row.owner
                  ? "You confirmed this time and place. Waiting for @" + row.peer + "."
                  : "@" + row.peer + " confirmed this time and place. Agree only if it works for you."}
          </p>
        </div>
      )}
      {propose && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const at = parsePacificDateTime(String(fields.get("time")));
            if (!at || at <= Date.now()) {
              setInvalid(true);
              return;
            }
            setInvalid(false);
            save.mutate({ action: "suggest", point: String(fields.get("point")), at });
          }}
        >
          <label>
            Public meeting point
            <input
              name="point"
              required
              minLength={3}
              maxLength={180}
              placeholder="Library plaza, beside the clock"
            />
          </label>
          <label>
            Pickup · Pacific time
            <input type="datetime-local" name="time" required />
          </label>
          <p>Only @{row.peer} gets your suggestion. The item stays available until you both agree.</p>
          {invalid && <p role="alert">Choose a future pickup time.</p>}
          <button type="submit" className="fp-cta">
            Confirm and suggest
          </button>
        </form>
      )}
      {!row.owner && row.state === "suggested" && (
        <>
          <button
            type="button"
            className="fp-cta"
            disabled={expired}
            onClick={() => save.mutate({ action: "confirm" })}
          >
            Confirm pickup
          </button>
          <button type="button" onClick={() => save.mutate({ action: "change" })}>
            Ask to change
          </button>
        </>
      )}
      {!row.owner && row.state === "contact" && (
        <p>
          Arrange a public meeting in this conversation. You can review a suggestion before reserving the item.
        </p>
      )}
      {!row.owner && row.state === "change" && (
        <p>Change requested. Send a different time or place in the same chat.</p>
      )}
      {held && !verify && (
        <>
          {!row.owner && (
            <button className="fp-cta" type="button" onClick={() => setVerify("received")}>
              Item received
            </button>
          )}
          <button type="button" onClick={() => setVerify("cancel")}>
            Cancel pickup
          </button>
        </>
      )}
      {held && verify && (
        <>
          <p>
            {verify === "cancel"
              ? "Cancel this pickup and make the item available again?"
              : "Have you received the item? This completes the exchange and archives the listing."}
          </p>
          <button className="fp-cta" type="button" onClick={() => save.mutate({ action: verify })}>
            {verify === "cancel" ? "Yes, cancel pickup" : "Complete exchange"}
          </button>
          <button type="button" onClick={() => setVerify(null)}>
            Go back
          </button>
        </>
      )}
      {save.isError && <p role="alert">{parseApiError(save.error, "Couldn’t save. Please try again.")}</p>}
      <button
        type="button"
        onClick={() => {
          close();
          if (!chat) openSheet({ view: "inbox", account: "personal", threadId: row.threadId });
        }}
      >
        {chat ? "Back to chat" : "Message @" + row.peer}
      </button>
    </fieldset>
  );
}

function Sheet({ target, userId, close }: { target: Target; userId: number; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selection, setSelection] = useState<Target | null>(
    target.interestId || target.threadId || target.postId ? target : null,
  );
  const [receipt, setReceipt] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    lockBodyScroll();
    return () => {
      dialog.close();
      unlockBodyScroll();
    };
  }, []);
  const list = useQuery<Exchange[]>({
    queryKey: [exchangesPath, userId],
    queryFn: async () => (await apiRequest("GET", exchangesPath)).json(),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 15000,
    retry: 1,
  });
  const row = selection && list.data?.find((item) => matches(item, selection));
  return createPortal(
    <dialog
      ref={ref}
      className="fp fp-panel gx"
      aria-label="My exchanges"
      onCancel={close}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <button
          type="button"
          onClick={() => {
            setSelection(null);
            setReceipt("");
          }}
        >
          My exchanges
        </button>
        <button type="button" aria-label="Close exchanges" onClick={close}>
          <X size={20} />
        </button>
      </header>
      {receipt ? (
        <div className="fp-stack">
          <p role="status">{receipt}</p>
          <button type="button" onClick={close}>
            Done
          </button>
        </div>
      ) : list.isError ? (
        <button type="button" onClick={() => void list.refetch()}>
          Retry exchanges
        </button>
      ) : list.isLoading ? (
        <p role="status">Loading exchanges…</p>
      ) : selection ? (
        row ? (
          <Details
            key={row.threadId + row.revision}
            row={row}
            chat={row.threadId === target.threadId}
            close={close}
            done={setReceipt}
          />
        ) : (
          <p>This pickup is no longer available.</p>
        )
      ) : list.data?.length ? (
        list.data.map((item) => (
          <button
            className="fp-row"
            key={item.board + item.interestId}
            type="button"
            data-market={item.market}
            onClick={() => setSelection({ board: item.board, interestId: item.interestId })}
          >
            <span>
              {item.market} · {item.title}
              <small>
                @{item.peer} · {label(item)}
              </small>
              {item.at && <small>{date.format(item.at)} PT</small>}
            </span>
            <ChevronRight size={20} />
          </button>
        ))
      ) : (
        <p>When you message someone about a listing, the conversation and pickup will appear here.</p>
      )}
    </dialog>,
    document.body,
  );
}

// Artitz shares Sellz inventory, but its controls keep the Artitz accent.
export default function Exchanges({ market, ...target }: Target & { market?: Exchange["market"] }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <span className="fp gx-launch" data-market={market ?? target.board}>
      <button
        className="pdx-glass-rebind"
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {target.threadId ? "Review pickup" : target.interestId ? "Arrange pickup" : "My exchanges"}
      </button>
      {open && <Sheet key={user.id} target={target} userId={user.id} close={() => setOpen(false)} />}
    </span>
  );
}
