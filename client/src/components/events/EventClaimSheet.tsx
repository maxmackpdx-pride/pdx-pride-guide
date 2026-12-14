import { useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { formatPacificDateTime } from "@/lib/countdown";
import type { EventListing } from "@shared/multiDayEvents";

/**
 * Claim this exact listing without leaving the card. The listing (title, date,
 * venue) is pinned above the proof field, so a weekly repeat can't be picked by
 * accident. "Wrong listing?" stays a separate path to the full claim page.
 */
export function EventClaimSheet({ event, onClose, onSent }: {
  event: EventListing; onClose: () => void; onSent?: () => void;
}) {
  const [role, setRole] = useState("Organizer");
  const [proof, setProof] = useState("");
  const [org, setOrg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { autoApproved: boolean }>(null);
  const token = useRef<{ fingerprint: string; key: string } | null>(null);
  const when = formatPacificDateTime(event.dateStart, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const reason = `${role}. ${proof.trim()}`;
    if (proof.trim().length < 8) { setError("Add a link or a short note that shows your connection."); return; }
    const body = { type: "CLAIM", eventId: String(event.id), claimReason: reason, submitterOrg: org.trim() };
    const fingerprint = JSON.stringify(body);
    if (token.current?.fingerprint !== fingerprint) token.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setError(null);
    try {
      const r = await apiRequest("POST", "/api/submit", body, { "Idempotency-Key": token.current.key });
      const payload = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(payload.message || payload.error || "The claim didn't send.");
      setDone({ autoApproved: payload.autoApproved === true });
      onSent?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The claim didn't send.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="evz-claim-sheet" role="dialog" aria-modal="false" aria-label={`Claim ${event.title}`}>
    <button type="button" className="evz-claim-sheet__close" onClick={onClose} aria-label="Close claim"><X size={16}/></button>
    <p className="evz-x__claim-t">Claim this listing</p>
    <dl className="evz-claim-sheet__pin">
      <div><dt>Event</dt><dd>{event.title}</dd></div>
      <div><dt>When</dt><dd>{when}</dd></div>
      <div><dt>Where</dt><dd>{event.venueName}</dd></div>
    </dl>
    {done ? <div role="status">
      <p className="evz-x__claim-s">{done.autoApproved
        ? "You're the host now. Manage it from Hub, Work."
        : "Claim sent. A reviewer checks it and the answer lands in your Inbox."}</p>
      <button type="button" className="evz-x__act evz-claim-sheet__done" onClick={onClose}>
        <span className="evz-x__act-main"><span className="evz-x__act-t">Done</span></span>
      </button>
    </div> : <form onSubmit={submit}>
      <label className="evz-claim-sheet__field">Your role
        <select value={role} onChange={e => setRole(e.target.value)} disabled={busy}>
          <option>Organizer</option>
          <option>Promoter</option>
          <option>Venue staff</option>
          <option>Performer or DJ</option>
        </select>
      </label>
      <label className="evz-claim-sheet__field">Proof
        <textarea rows={3} maxLength={1200} value={proof} disabled={busy}
          placeholder="Paste the ticket or social link for this night, or say how you're connected."
          onChange={e => setProof(e.target.value)}/>
      </label>
      <label className="evz-claim-sheet__field">Group or brand (optional)
        <input value={org} maxLength={120} disabled={busy} onChange={e => setOrg(e.target.value)}/>
      </label>
      <p className="evz-x__claim-s">A reviewer checks your connection to this exact night. Promoter access is a separate application.</p>
      {error && <p className="evz-claim-sheet__error" role="alert">{error}</p>}
      <button type="submit" className="evz-x__act" disabled={busy}>
        <span className="evz-x__act-main"><span className="evz-x__act-t">{busy ? "Sending…" : "Send claim"}</span></span>
        <span className="evz-x__act-ar" aria-hidden="true">›</span>
      </button>
      <Link className="evz-claim-sheet__wrong" href="/submit?mode=claim">Wrong listing?</Link>
    </form>}
  </section>;
}
