import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { apiRequest, parseApiError } from "@/lib/queryClient";

type Props = { recipientId: number; username: string };
type Share = {
  id: string;
  peerId: number;
  username: string;
  outgoing: 0 | 1;
  accepted: 0 | 1;
  alias: string | null;
  interests: string | null;
  bio: string | null;
};
const base = "/api/maps/v1/zaydark/";
const primary = "min-h-11 rounded-full bg-primary text-black font-semibold px-4 disabled:opacity-50";
const secondary = "min-h-11 rounded-full border border-white/25 px-4 disabled:opacity-50";
const field = "block w-full rounded-xl border border-white/20 bg-black/50 mt-1 p-3 text-base";

export default function ShareZayDark(props: Props) {
  const { user } = useAuth();
  if (!user) return null;
  return <PrivateShares key={user.id + "/" + props.recipientId} {...props} viewerId={user.id} />;
}

function PrivateShares(props: Props & { viewerId: number }) {
  const [open, setOpen] = useState(false);
  const own = props.viewerId === props.recipientId;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className="mc-action" type="button" aria-label={own ? "Manage ZayDark shares" : "Share my ZayDark profile"}>
          <LockKeyhole size={15} aria-hidden />{own ? "ZayDark shares" : "Share my ZayDark profile"}
        </button>
      </DialogTrigger>
      {open && (
        <DialogContent className="z-[2000] max-h-[86dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-white/20 bg-zinc-950 text-sm text-white">
          <DialogTitle className="pr-6">{own ? "ZayDark shares" : "Share my ZayDark profile"}</DialogTitle>
          <DialogDescription>
            {own ? "Manage private invitations and revoke access here." : "Private shares with @" + props.username + ". Your public profile stays the same."}
          </DialogDescription>
          <SharePanel {...props} />
        </DialogContent>
      )}
    </Dialog>
  );
}

async function getConsent(): Promise<boolean> {
  const gate = await (await apiRequest("GET", base + "consent")).json();
  if (!gate.signedIn) throw Error("Sign in again to continue.");
  return gate.adultOptIn;
}

async function getShares(viewerId: number): Promise<Share[]> {
  const data = await (await apiRequest("GET", base + "profile-shares")).json();
  if (data.viewerId !== viewerId) throw Error("Account changed. Reload this page.");
  return data.shares;
}

function SharePanel({ viewerId, recipientId, username }: Props & { viewerId: number }) {
  const own = viewerId === recipientId;
  const [consent, setConsent] = useState<boolean | null>(null);
  const [shares, setShares] = useState<Share[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Share | null | undefined>(undefined);
  const [revision, setRevision] = useState(0);

  // Only load private data inside the open dialog. Never put it in a shared query cache.
  useEffect(() => {
    if (busy) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (!consent) {
          const optedIn = await getConsent();
          if (!disposed) setConsent(optedIn);
          return;
        }
        const data = await getShares(viewerId);
        if (!disposed) {
          setShares(data);
          setDraft(previous => previous === undefined ? data.find(s => s.outgoing) ?? null : previous);
          timer = setTimeout(refresh, 10000);
        }
      } catch (err) {
        if (!disposed) {
          setShares(null);
          setError(parseApiError(err, "Could not load private shares."));
        }
      }
    }
    void refresh();
    return () => { disposed = true; clearTimeout(timer); };
  }, [busy, consent, revision, viewerId]);

  async function act(action: string, details: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "consent") {
        await apiRequest("POST", base + "consent", { confirmed18: true });
        setConsent(true);
      } else {
        await apiRequest("POST", base + "profile-shares", { action, viewerId, ...details });
        setShares(null);
      }
    } catch (err) {
      setError(parseApiError(err, "Could not update private shares."));
    }
    setBusy(false);
  }

  const visible = shares?.filter(s => own || s.peerId === recipientId);
  return (
    <>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {error && consent !== false && !shares && (
        <button className={secondary} onClick={() => { setError(""); setRevision(n => n + 1); }}>Retry</button>
      )}
      {consent === false ? (
        <>
          <p>ZayDark is for adults only. Confirm your age to view or send private invitations.</p>
          <button disabled={busy} className={primary} onClick={() => void act("consent")}>I confirm I’m 18 or older</button>
        </>
      ) : !visible ? (
        !error && <p role="status">Loading private shares…</p>
      ) : (
        <>
          {own && !visible.length && <p>No shares yet. Open another member’s profile to send a private invitation.</p>}
          {visible.map(s => (
            <section key={s.id} className="grid gap-2 rounded-2xl bg-white/5 p-4 [overflow-wrap:anywhere]">
              <h3 className="font-semibold">{s.outgoing ? "To" : "From"} @{s.username} · {s.accepted ? "Accepted" : "Pending"}</h3>
              {s.alias && <strong className="text-lg text-primary">{s.alias}</strong>}
              {s.interests && <p>{s.interests}</p>}
              {s.bio && <p className="whitespace-pre-wrap">{s.bio}</p>}
              {!s.outgoing && !s.accepted && <p>Accept to view their private profile. Your profile stays private.</p>}
              <div className="flex flex-wrap gap-2">
                {!s.outgoing && !s.accepted && (
                  <button disabled={busy} className={primary} onClick={() => void act("accept", { id: s.id })}>Accept</button>
                )}
                <button disabled={busy} className={secondary} onClick={() => void act(s.outgoing ? "revoke" : "decline", { id: s.id })}>
                  {s.outgoing ? "Revoke" : s.accepted ? "Remove" : "Decline"}
                </button>
              </div>
            </section>
          ))}
          {!own && !visible.some(s => s.outgoing) && (
            <form className="grid gap-3" onSubmit={event => {
              event.preventDefault();
              void act("share", { recipientId, username, confirmed: true, ...Object.fromEntries(new FormData(event.currentTarget)) });
            }}>
              <label>Private name<input className={field} autoComplete="off" required name="alias" maxLength={40} defaultValue={draft?.alias ?? ""} /></label>
              <label>Interests (optional)<input className={field} autoComplete="off" name="interests" maxLength={120} defaultValue={draft?.interests ?? ""} /></label>
              <label>About me (optional)<textarea className={field} autoComplete="off" name="bio" maxLength={320} defaultValue={draft?.bio ?? ""} /></label>
              <label className="flex items-start gap-3">
                <input type="checkbox" required className="mt-1 size-5 shrink-0" />
                <span>Invite @{username} to view just this card. They’ll see my member username, then these details if they accept.</span>
              </label>
              <button className={primary} disabled={busy} type="submit">Send private invitation</button>
            </form>
          )}
        </>
      )}
    </>
  );
}
