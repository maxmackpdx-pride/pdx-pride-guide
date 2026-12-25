import { useListingDraft } from "@/components/inbox/useListingDraft";
import { useLayoutEffect, useRef, type FormEvent } from "react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { parseApiError } from "@/lib/queryClient";
import { manageHref } from "@shared/workInbox";
import { GigTermsFields, useGigResponse } from "./GigzDesk";
import "../hub/manage.css";

type Props = { gigId: number; talent: boolean; mine?: boolean; recipient?: string; recipientId?: number | null; title: string };
export function GigReply({ gigId, talent, mine, recipient, recipientId, title }: Props) {
  const { user } = useAuth();
  const { openSheet } = useInboxSheet();
  const target = recipient || (talent ? "the talent" : "the hiring contact");
  const draft = useListingDraft({
    viewer: mine ? null : user?.id, source: "gigz", id: gigId, title,
    handle: target, recipient: recipientId, intent: talent ? "offer" : "application",
  });
  const quote = !!draft.fields.quote;
  const disclosure = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (draft.resume && disclosure.current) disclosure.current.open = true;
  }, [draft.resume]);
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
    void response.mutateAsync({
      path: "/api/gigs/" + gigId + "/applications",
      body: { ...data, action: talent ? "offer" : quote ? "quote" : "apply" },
    }).then(draft.sent, () => { /* The form below displays the error and keeps the draft. */ });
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
        <details ref={disclosure} className="v9-record" data-inbox-listing={draft.id}>
          <summary>{talent ? "Make a private offer" : "Apply or send a quote"}</summary>
          <div className="v9-content">
            <p>Private response to {target}.</p>
            <form key={draft.scope} onSubmit={send} onChange={event => {
              const input = event.target;
              if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
                draft.edit({ [input.name]: input.value });
              }
            }}>
              <fieldset disabled={response.isPending}>
                {talent ? (
                  <GigTermsFields terms={{fee: draft.fields.fee ?? "", callTime: draft.fields.callTime ?? "", details: draft.fields.details ?? ""}} />
                ) : (
                  <>
                    <div className="v9-actions">
                      <button
                        type="button"
                        aria-pressed={!quote}
                        className={!quote ? "primary" : ""}
                        onClick={() => draft.edit({ quote:false })}
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        aria-pressed={quote}
                        className={quote ? "primary" : ""}
                        onClick={() => draft.edit({ quote:true })}
                      >
                        Quote
                      </button>
                    </div>
                    <label>
                      {quote ? "Private quote" : "Your rate (optional)"}
                      <input
                        name="fee" defaultValue={draft.fields.fee}
                        required={quote}
                        maxLength={80}
                        placeholder={quote ? "$350 flat" : "$20 per hour plus tips"}
                      />
                    </label>
                    <label>
                      Availability{quote ? " (optional)" : ""}
                      <input name="availability" defaultValue={draft.fields.availability} required={!quote} maxLength={120} />
                    </label>
                    <label>
                      Message
                      <textarea name="message" defaultValue={draft.fields.message} required maxLength={500} rows={3} />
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
              {draft.failed && <p role="alert">Your response is here, but this tab couldn’t save it.</p>}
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
