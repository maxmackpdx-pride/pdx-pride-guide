import { MIN_NEW_PASSWORD_LENGTH } from "@shared/passwordPolicy";
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";

export default function ResetPassword() {
  const token = useMemo(() => new URLSearchParams(window.location.search).get("token") || "", []);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = "Reset password · Zaylist";
  }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!token) return setError("This reset link is invalid or expired.");
    if (password.length < MIN_NEW_PASSWORD_LENGTH) return setError(`Password must be at least ${MIN_NEW_PASSWORD_LENGTH} characters.`);
    if (password !== confirm) return setError("Passwords do not match.");
    setLoading(true);
    void resetPassword(token, password)
      .then(() => {
        window.history.replaceState({}, "", "/reset-password");
        setDone(true);
      })
      .catch((err: Error) => setError(err.message || "This reset link is invalid or expired."))
      .finally(() => setLoading(false));
  };

  return (
    <section style={pageStyle}>
      <div style={cardStyle}>
        <p style={kickerStyle}>ACCOUNT RECOVERY</p>
        <h1 style={titleStyle}>{done ? "PASSWORD UPDATED" : "RESET PASSWORD"}</h1>
        {done ? (
          <>
            <p>Your password has been changed. Return to Zaylist and log in with the new password.</p>
            <Link className="zay-action zay-action--solid pdx-glass-rebind" href="/" style={actionStyle}>RETURN TO ZAYLIST <ArrowRight size={14} aria-hidden="true" /></Link>
          </>
        ) : !token ? (
          <>
            <p role="alert">This reset link is missing its recovery code. Request a new link from Log in → Forgot password.</p>
            <Link href="/" style={actionStyle}>RETURN TO ZAYLIST <ArrowRight size={14} aria-hidden="true" /></Link>
          </>
        ) : (
          <form onSubmit={submit}>
            <p style={{ color: "#c8c4bb" }}>Use at least {MIN_NEW_PASSWORD_LENGTH} characters. This link expires after use.</p>
            <label htmlFor="reset-password" style={labelStyle}>New password</label>
            <input id="reset-password" style={inputStyle} type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={MIN_NEW_PASSWORD_LENGTH} required autoComplete="new-password" />
            <label htmlFor="reset-password-confirm" style={labelStyle}>Enter it again</label>
            <input id="reset-password-confirm" style={inputStyle} type="password" value={confirm} onChange={e => setConfirm(e.target.value)} minLength={MIN_NEW_PASSWORD_LENGTH} required autoComplete="new-password" />
            {error && <div role="alert" style={errorStyle}>{error}</div>}
            <button className="zay-action zay-action--solid pdx-glass-rebind" style={buttonStyle} disabled={loading}>{loading ? "UPDATING..." : "UPDATE PASSWORD"}</button>
          </form>
        )}
      </div>
    </section>
  );
}

async function resetPassword(token: string, password: string) {
  const res = await fetch("/api/auth/password/reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  const data = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) throw new Error(data.error || "This reset link is invalid or expired.");
}

const pageStyle: React.CSSProperties = { minHeight: "70vh", display: "grid", placeItems: "center", padding: "32px 16px", background: "var(--z-oled)", color: "var(--text-hi)", font: "400 16px/1.55 var(--font-body)" };
const cardStyle: React.CSSProperties = { width: "100%", minWidth: 0, maxWidth: 460, padding: 20, background: "var(--panel-card)", border: "1px solid var(--panel-border-2)", borderRadius: 24 };
const kickerStyle: React.CSSProperties = { color: "var(--neon-cyan)", font: "600 11px/1.4 var(--font-mono)", letterSpacing: ".2em" };
const titleStyle: React.CSSProperties = { margin: "8px 0 24px", font: "900 32px/1.05 'Barlow Semi Condensed',sans-serif", letterSpacing: ".015em" };
const labelStyle: React.CSSProperties = { display: "block", margin: "16px 0 8px", font: "900 17px/1.05 'Barlow Semi Condensed',sans-serif", letterSpacing: ".015em", textTransform: "uppercase" };
const inputStyle: React.CSSProperties = { width: "100%", minHeight: 48, padding: "12px 16px", background: "var(--z-black)", color: "var(--text-hi)", border: "1px solid var(--panel-border-2)", borderRadius: 12, fontSize: 16 };
const buttonStyle: React.CSSProperties = { width: "100%", minHeight: 52, marginTop: 24, font: "700 16px/1.2 'Barlow Semi Condensed',sans-serif", textTransform: "uppercase", letterSpacing: ".06em", background: "var(--neon-cyan)", color:"var(--z-oled)", borderRadius: 32 };
const actionStyle: React.CSSProperties = { ...buttonStyle, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none" };
const errorStyle: React.CSSProperties = { marginTop: 16, borderLeft: "4px solid var(--status-bad)", paddingLeft: 12 };
