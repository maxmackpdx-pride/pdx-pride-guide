import { useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { useAuth, type AuthUser } from "@/context/AuthContext";
import { apiRequest, parseApiError, queryClient } from "@/lib/queryClient";
import { AccessFrame } from "./AccessFrame";

export default function FirstProfile() {
  const { user, firstProfile, dismissFirstProfile } = useAuth();
  if (!user || !firstProfile || !dismissFirstProfile) return null;
  return <ProfileSetup key={user.id} user={user} dismiss={dismissFirstProfile} />;
}

function ProfileSetup({ user, dismiss }: { user: AuthUser, dismiss: () => void }) {
  const { refreshUser } = useAuth();
  const [, navigate] = useLocation();
  const [name, setName] = useState(user.displayName || user.username);
  const [bio, setBio] = useState(user.bio ?? "");
  const [pronouns, setPronouns] = useState(user.pronouns ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Choose a display name or close to finish later.");
    setError("");
    setBusy(true);
    try {
      const auth = await apiRequest("GET", "/api/auth/session", undefined, { "Cache-Control": "no-cache" });
      if ((await auth.json())?.id !== user.id) throw new Error("Your account changed. Reopen your profile.");
      await apiRequest("PUT", "/api/users/me", {
        displayName: name.trim(), bio: bio.trim(), pronouns: pronouns.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: ["/api/users/" + user.username] });
      await refreshUser();
      dismiss();
    } catch (err) {
      setError(parseApiError(err, "Couldn’t save your profile. Try again."));
    } finally { setBusy(false); }
  }

  return <AccessFrame screen="A05" label="Set up your profile" title="Set up your profile" kicker="Profile / First visit"
    intro="Choose the name people see on your public profile. Your ZayDark alias stays separate."
    onClose={()=>{ if (!busy) dismiss(); }}>
    <form onSubmit={save} aria-busy={busy}>
      <fieldset className="access-stack" disabled={busy}>
        <label className="access-field">Display name
          <input aria-label="Display name" value={name} onChange={e=>setName(e.target.value)} maxLength={40} autoComplete="nickname" required/>
        </label>
        <label className="access-field">About me · Optional
          <textarea aria-label="About me (optional)" rows={2} maxLength={160} value={bio} placeholder="A bit about you" onChange={e=>setBio(e.target.value)}/>
        </label>
        <label className="access-field">Pronouns · Optional
          <input aria-label="Pronouns (optional)" value={pronouns} onChange={e=>setPronouns(e.target.value)} placeholder="Add your pronouns" maxLength={40}/>
        </label>
      </fieldset>
      {error && <p role="alert" className="access-error">{error}</p>}
      <div className="access-actions">
        <button className="access-primary" disabled={busy} type="submit">{busy ? "Saving…" : "Save profile"}</button>
        <button className="access-secondary" disabled={busy} type="button"
          onClick={()=>{ dismiss(); navigate("/dashboard?section=settings", {state: {fromDrawer:true}}); }}>Account settings</button>
      </div>
    </form>
  </AccessFrame>;
}
