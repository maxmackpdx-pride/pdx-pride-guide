import { useState, type FormEvent, type ReactNode } from "react";
import { EyeToggleIcon } from "@/components/ui/animated-state-icons";
import { rememberItem } from "@shared/authReturn";
import { MIN_NEW_PASSWORD_LENGTH } from "@shared/passwordPolicy";
import { useAuth } from "@/context/AuthContext";
import { CommunityStandardsSignupBlock } from "@/components/CommunityStandardsGate";
import {
  COMMUNITY_STANDARDS_GATE_ENABLED,
  COMMUNITY_STANDARDS_VERSION,
  GUEST_STANDARDS_STORAGE_KEY,
} from "@shared/communityStandards";
import { DesktopLogin } from "./DeviceLogin";
import { AccessCard, AccessFrame } from "./AccessFrame";

type Start = "login" | "register" | "account" | "forgot";
type Step = Start | "password" | "standards" | "sent";
interface AuthModalProps {
  onClose: (reason?: "success") => void;
  defaultTab?: Start;
  /** A native top-layer dialog can explicitly host its own sign-in. */
  portalTargetSelector?: string;
  onExplore?: () => void;
  children?: ReactNode;
}

const screens = {
  account: ["A01", "Your account", "Portland / Zaylist", "Your account",
    "Sign in to open your Inbox, manage posts or pick up a plan. You can also explore first."],
  login: ["A02", "Log in", "Account / Log in", "Welcome back", "Use your username or email to sign in."],
  register: ["A03", "Join", "Join / 1 of 2", "Your account", "Choose how people will find you."],
  password: ["A04", "Create a password", "Join / 2 of 2", "Create a password",
    "Choose a password with at least " + MIN_NEW_PASSWORD_LENGTH + " characters."],
  standards: ["standards", "Community standards", "Join / Community", "Community standards", "Review the terms before you join."],
  forgot: ["A06", "Reset password", "Account / Recovery", "Forgot password?", "Enter the email address on your account."],
  sent: ["sent", "Reset requested", "Account / Recovery", "Check your email",
    "If there’s an account for that address, we’ll send a link to reset your password. It expires in an hour."],
} as const;

export default function AuthModal({ onClose, defaultTab = "login", portalTargetSelector, onExplore, children }: AuthModalProps) {
  const [target] = useState(() => (portalTargetSelector && document.querySelector(portalTargetSelector)) || document.body);
  const [step, setStep] = useState<Step>(defaultTab);
  const { login, register, user } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState(defaultTab === "forgot" ? user?.email ?? "" : "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [screen, label, kicker, title, intro] = screens[step];

  function go(next: Step) {
    if (busy) return;
    setVisible(false);
    setError("");
    setPassword("");
    setConfirm("");
    setAgreed(false);
    if (next === "forgot") setEmail(identifier.includes("@") ? identifier.trim() : "");
    if (next === "login" && (step === "forgot" || step === "sent")) setIdentifier(email);
    setStep(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (step === "register") {
      if (!/^[a-zA-Z0-9_]{3,32}$/.test(username.trim())) {
        setError("Use 3 to 32 letters, numbers or underscores for your username.");
        return;
      }
      go("password");
      return;
    }
    if (step === "password" || step === "standards") {
      if (password.length < MIN_NEW_PASSWORD_LENGTH || password !== confirm) {
        setError(password !== confirm ? "Passwords do not match." : intro);
        return;
      }
      if (COMMUNITY_STANDARDS_GATE_ENABLED && step === "password") {
        setVisible(false);
        setStep("standards");
        return;
      }
      if (COMMUNITY_STANDARDS_GATE_ENABLED && !agreed) return;
    }
    setBusy(true);
    try {
      if (step === "login") {
        await login(identifier.trim(), password);
      } else if (step === "forgot") {
        const response = await fetch("/api/auth/password/forgot", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({email:email.trim()}),
        });
        if (!response.ok) throw new Error("Couldn’t request a reset link. Try again shortly.");
        setStep("sent");
        return;
      } else if (step === "password" || step === "standards") {
        await register(username.trim(), email.trim(), password, displayName.trim() || undefined,
          COMMUNITY_STANDARDS_GATE_ENABLED ? {
            agreedToCommunityStandards: true, communityStandardsVersion: COMMUNITY_STANDARDS_VERSION,
          } : undefined);
        if (COMMUNITY_STANDARDS_GATE_ENABLED) {
          try { localStorage.setItem(GUEST_STANDARDS_STORAGE_KEY, COMMUNITY_STANDARDS_VERSION); } catch { /* optional */ }
        }
      } else return;
      onClose("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t connect. Try again.");
    } finally { setBusy(false); }
  }

  // Keep the full-page OAuth link outside the form for Android Custom Tabs.
  const here = window.location.pathname + window.location.search;
  const google = ["/placez/map", "/map"].includes(window.location.pathname)
    ? "/api/auth/google?" + new URLSearchParams({returnTo:here}) : "/api/auth/google";
  const loginStep = step === "login";
  const emailField = <label className="access-field">Email address
    <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email"
      placeholder="you@example.com" aria-label="Email address" />
  </label>;
  const secret = <div className="access-field access-secret">
    <label>Password
      <input type={visible ? "text" : "password"} value={password} onChange={e=>setPassword(e.target.value)}
        required minLength={loginStep ? undefined : MIN_NEW_PASSWORD_LENGTH} aria-label="Password"
        autoComplete={loginStep ? "current-password" : "new-password"} placeholder="Password" />
    </label>
    <button type="button" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible}
      onClick={()=>setVisible(v=>!v)}><EyeToggleIcon visible={visible} size={20} /></button>
  </div>;
  const submitText = loginStep ? "Log in" : step === "forgot" ? "Request reset link" :
    step === "register" || (step === "password" && COMMUNITY_STANDARDS_GATE_ENABLED) ? "Continue" : "Join Zaylist";
  return <AccessFrame {...{ screen, label, kicker, title, intro, target }} onClose={()=>onClose()}>
    {step === "account" ? <>
      <div className="access-stack">
        <AccessCard title="Join Zaylist" detail="Create an account with email or Google." onClick={()=>go("register")} />
        <AccessCard title="Account help" detail="Get back into an existing account." onClick={()=>go("forgot")} />
      </div>
      <div className="access-actions">
        {children && <div className="access-links">{children}</div>}
        <button className="access-primary" onClick={()=>go("login")}>Log in</button>
        <button className="access-secondary" onClick={()=>{onClose();onExplore?.();}}>Explore Hub</button>
      </div>
    </> : step === "sent" ? <div className="access-actions">
      <button className="access-primary" onClick={()=>user ? onClose() : go("login")}>{user ? "Back to settings" : "Back to log in"}</button>
    </div> : <>
      <form onSubmit={submit} key={step} aria-busy={busy}>
        <fieldset disabled={busy} className="access-stack">
          {loginStep && <>
            <label className="access-field">Username or email
              <input value={identifier} onChange={e=>setIdentifier(e.target.value)} placeholder="Username or email"
                aria-label="Username or email" autoCapitalize="none" autoCorrect="off" autoComplete="username" required />
            </label>
            {secret}
            <AccessCard title="Forgot password?" detail="Request a reset link." onClick={()=>go("forgot")} />
            <DesktopLogin onSuccess={()=>onClose("success")}/>
          </>}
          {step === "register" && <>
            <label className="access-field">Username
              <input value={username} onChange={e=>setUsername(e.target.value)} placeholder="Username" aria-label="Username"
                autoCapitalize="none" autoCorrect="off" autoComplete="username" maxLength={32} minLength={3} required />
            </label>
            <label className="access-field">Display name · Optional
              <input value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Display name (optional)"
                aria-label="Display name (optional)" autoComplete="nickname" maxLength={40} />
            </label>
            {emailField}
          </>}
          {step === "password" && <>
            <label className="access-field">Username
              <input readOnly autoComplete="username" value={username.trim()} />
            </label>
            {secret}
            <label className="access-field">Repeat password
              <input type={visible ? "text" : "password"} value={confirm} onChange={e=>setConfirm(e.target.value)}
                placeholder="Repeat password" aria-label="Repeat password" minLength={MIN_NEW_PASSWORD_LENGTH} autoComplete="new-password" required />
            </label>
          </>}
          {step === "standards" && <CommunityStandardsSignupBlock agreed={agreed} onAgreedChange={setAgreed} />}
          {step === "forgot" && emailField}
        </fieldset>
        {error && <p className="access-error" role="alert">{error}</p>}
        <div className="access-actions">
          {(loginStep || step==="register") && <button type="button" disabled={busy} className="access-text"
            onClick={()=>go(loginStep ? "register" : "login")}>{loginStep ? "Join Zaylist" : "Already a member? Log in"}</button>}
          <button className="access-primary" type="submit" disabled={busy || (step==="standards" && !agreed)}>
            {busy ? loginStep ? "Logging in…" : step === "forgot" ? "Requesting link…" : "Joining…" : submitText}
          </button>
          {step==="forgot" && <button type="button" disabled={busy} className="access-secondary" onClick={()=>user ? onClose() : go("login")}>
            {user ? "Back to settings" : "Back to log in"}</button>}
          {(step==="password" || step==="standards") && <button type="button" className="access-secondary" disabled={busy}
            onClick={()=>go(step==="password" ? "register" : "password")}>{step==="password" ? "Back to your account" : "Back to password"}</button>}
        </div>
      </form>
      {(loginStep || step==="register") && <a className="access-secondary" href={google} data-testid="auth-google"
        aria-disabled={busy} onClick={e=>{
          e.preventDefault();
          if (busy) return;
          let destination = google;
          try {
            const callback = rememberItem(here, sessionStorage);
            if (callback) destination = "/api/auth/google?" + new URLSearchParams({returnTo: callback});
          } catch { /* Session storage may be disabled. */ }
          window.location.assign(destination);
        }}>{loginStep ? "Continue with Google" : "Join with Google"}</a>}
    </>}
  </AccessFrame>;
}
