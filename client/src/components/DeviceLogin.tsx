import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import "./device-login.css";

type RequestCode = { id: string; code: string; qr: string; expires: number };

async function request(action: string, id?: string, code?: string) {
  const res = await fetch("/api/auth/device/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    keepalive: action === "cancel",
    body: JSON.stringify({ id, code }),
  });
  const data = await res.json();
  if (!res.ok) {
    if (data.state === "mismatch")
      throw new Error("Check the six digits on your computer and try again.");
    if (res.status === 429)
      throw new Error("Too many attempts. Try again in a few minutes.");
    throw new Error("This request has closed. Start again on your computer.");
  }
  return data;
}

function message(error: unknown) {
  return error instanceof Error &&
    !(error instanceof TypeError || error instanceof SyntaxError)
    ? error.message
    : "Couldn’t connect. Check your connection and try again.";
}

export function DesktopLogin({ onSuccess }: { onSuccess: () => void }) {
  const { refreshUser, user } = useAuth();
  const [ticket, setTicket] = useState<RequestCode | null>(null);
  const [approved, setApproved] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ticket) return;
    let stopped = false;
    let timer: number;
    const close = (note: string) => {
      if (!stopped) {
        setError(note);
        setTicket(null);
      }
    };
    const expires = window.setTimeout(
      () => close("Code expired. Start again."),
      Math.max(0, ticket.expires - Date.now()),
    );
    const check = async () => {
      try {
        const result = await request("status", ticket.id);
        if (stopped) return;
        if (result.state === "approved") setApproved(result.username);
        else timer = window.setTimeout(check, 3000);
      } catch (err) {
        close(message(err));
      }
    };
    timer = window.setTimeout(check, 2500);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(expires);
      void request("cancel", ticket.id).catch(() => {});
    };
  }, [ticket]);

  async function start() {
    setBusy(true);
    setError("");
    setApproved("");
    try {
      const qr = await import("qrcode");
      const { id, code, ttlMs } = await request("start");
      const url = new URL("/pair-device", window.location.origin);
      url.hash = id;
      const image = await qr.toDataURL(url.href, { margin: 4, scale: 5 });
      setTicket({ id, code, qr: image, expires: Date.now() + ttlMs });
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!ticket || busy) return;
    setBusy(true);
    try {
      await request("finish", ticket.id);
      await refreshUser();
      onSuccess();
    } catch (err) {
      setError(message(err));
      setTicket(null);
    } finally {
      setBusy(false);
    }
  }

  if (user) return null;
  return (
    <section className="device-login device-desktop" aria-label="Phone sign-in">
      {!ticket ? (
        <button type="button" disabled={busy} onClick={start}>
          {busy ? "Preparing code…" : "Log in with your phone"}
        </button>
      ) : (
        <>
          {approved ? (
            <>
              <p role="status">
                Approved by @{approved}. Is this your account?
              </p>
              <button
                type="button"
                className="device-primary"
                disabled={busy}
                onClick={finish}
              >
                Log in on this computer
              </button>
            </>
          ) : (
            <>
              <p>
                Scan this QR code with a phone signed in to Zaylist. Enter these
                six digits on your phone within two minutes.
              </p>
              <img
                src={ticket.qr}
                width={196}
                height={196}
                alt="Scan on your signed-in phone"
              />
              <strong aria-label={"Code " + ticket.code.split("").join(" ")}>
                {ticket.code}
              </strong>
            </>
          )}
          <button type="button" disabled={busy} onClick={() => setTicket(null)}>
            Cancel phone login
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default function PhoneApproval() {
  const { loading, user } = useAuth();
  const [id] = useState(() => window.location.hash.slice(1));
  const [code, setCode] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
  }, []);

  async function decide(approve: boolean) {
    setBusy(true);
    setError("");
    try {
      await request(approve ? "approve" : "decline", id, code);
      setResult(
        approve
          ? "Approved. Finish logging in on your computer."
          : "Declined. Your computer stays signed out.",
      );
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="device-phone">
      <section className="device-login">
        <h1>Computer login</h1>
        {loading ? (
          <p role="status">Checking your account…</p>
        ) : result ? (
          <p role="status">{result}</p>
        ) : !/^[0-9a-f]{64}$/.test(id) ? (
          <p>Scan a new QR code on your computer.</p>
        ) : !user ? (
          <p>Log in to Zaylist on this phone first, then scan a new code.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 6 && !busy) void decide(true);
            }}
          >
            <p>
              Only approve if you started this login on your own computer. It
              will have access to your account as @{user.username}.
            </p>
            <label>
              Six digits on your computer
              <input
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="off"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ""))}
              />
            </label>
            <button
              className="device-primary"
              disabled={busy || code.length !== 6}
              type="submit"
            >
              Approve computer
            </button>
            <button type="button" disabled={busy} onClick={() => decide(false)}>
              Decline
            </button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        <a href="/">Back to Zaylist</a>
      </section>
    </main>
  );
}
