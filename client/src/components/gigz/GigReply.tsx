import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { parseApiError } from "@/lib/queryClient";
import { manageHref } from "@shared/workInbox";
import { GigTermsFields, useGigResponse } from "./GigzDesk";
import "../hub/manage.css";

type Props = { gigId: number; talent: boolean; mine?: boolean; recipient?: string };
export function GigReply({ gigId, talent, mine, recipient }: Props) {
  const { user } = useAuth();
  const { openSheet } = useInboxSheet();
  const [quote, setQuote] = useState(false);
  const response = useGigResponse();
  const detail = response.data;
  if (!user) return null;
  if (mine)
    return (
      <div className="v9-manage">
        <Link className="v9-back" state={{ fromDrawer: true }} href={manageHref("gigz")}>
          Manage Gigz
        </Link>
      </div>
    );
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    response.mutate({
      path: "/api/gigs/" + gigId + "/applications",
      body: { ...data, action: talent ? "offer" : quote ? "quote" : "apply" },
    });
  }
  return (
    <div className="v9-manage gz-reply">
      {detail ? (
        <>
          <p role="status">
            {detail.status === "APPLIED"
              ? "Application sent. The shift isn’t booked yet."
              : detail.status === "QUOTED"
                ? "Private quote sent."
                : "Your response is in Manage."}
          </p>
          <button
            type="button"
            onClick={(e) =>
              openSheet({ view: "inbox", account: "personal", threadId: detail.threadId }, e.currentTarget)
            }
          >
            Open messages
          </button>
          <Link
            className="v9-back"
            state={{ fromDrawer: true, workFocus: "gig-" + detail.id }}
            href={manageHref("gigz")}
          >
            View in Manage
          </Link>
        </>
      ) : (
        <details className="v9-record">
          <summary>{talent ? "Make a private offer" : "Apply or send a quote"}</summary>
          <div className="v9-content">
            <p>Private response to {recipient || (talent ? "the talent" : "the hiring contact")}.</p>
            <form onSubmit={send}>
              <fieldset disabled={response.isPending}>
                {talent ? (
                  <GigTermsFields />
                ) : (
                  <>
                    <div className="v9-actions">
                      <button
                        type="button"
                        aria-pressed={!quote}
                        className={!quote ? "primary" : ""}
                        onClick={() => setQuote(false)}
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        aria-pressed={quote}
                        className={quote ? "primary" : ""}
                        onClick={() => setQuote(true)}
                      >
                        Quote
                      </button>
                    </div>
                    <label>
                      {quote ? "Private quote" : "Your rate (optional)"}
                      <input
                        name="fee"
                        required={quote}
                        maxLength={80}
                        placeholder={quote ? "$350 flat" : "$20 per hour plus tips"}
                      />
                    </label>
                    <label>
                      Availability{quote ? " (optional)" : ""}
                      <input name="availability" required={!quote} maxLength={120} />
                    </label>
                    <label>
                      Message
                      <textarea name="message" required maxLength={500} rows={3} />
                    </label>
                  </>
                )}
                <button className="primary">
                  {response.isPending
                    ? "Sending…"
                    : talent
                      ? "Send offer"
                      : quote
                        ? "Send quote"
                        : "Send application"}
                </button>
              </fieldset>
              {response.isError && (
                <p role="alert">{parseApiError(response.error, "Couldn’t send. Try again.")}</p>
              )}
            </form>
          </div>
        </details>
      )}
    </div>
  );
}
