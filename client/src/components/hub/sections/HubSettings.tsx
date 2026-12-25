import { useEffect, useId, useState } from "react";
import { ChevronRight, LockKeyhole } from "lucide-react";
import { Link, useSearch } from "wouter";
import { openWorldPicker } from "../../home/worldArt";
import { builderHref, roomPath } from "@shared/discoveryRooms";
import { Button } from "@/components/ds";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import DashboardNotificationPrefs from "@/components/DashboardNotificationPrefs";
import "./HubSettings.css";

function ToggleSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`sw${on ? " on" : ""}`}
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? "Disable calm mode" : "Enable calm mode"}
    >
      <span className="knob" />
    </button>
  );
}

type Props = {
  onLogout: () => void;
};

function AccountActions({ username }: { username?: string | null }) {
  const locationRequested = new URLSearchParams(useSearch()).get("panel") === "location";
  const [showPrivacy, setShowPrivacy] = useState(locationRequested);
  const [showRecovery, setShowRecovery] = useState(false);
  const panelId = useId();
  useEffect(() => setShowPrivacy(locationRequested), [locationRequested]);
  useEffect(() => {
    if (!showPrivacy) return;
    const id = requestAnimationFrame(() => document.getElementById(panelId)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(id);
  }, [showPrivacy, panelId]);

  return (
    <section className="hub-access" data-access="A07" aria-labelledby={panelId + "-title"}>
      <div className="hub-access__kicker">Profile / You</div>
      <h1 id={panelId + "-title"}>Account settings</h1>
      <p>Keep your public profile and location choices separate.</p>
      <div className="hub-access__stack">
        <Link className="hub-access__row" href={builderHref("profile")} aria-label="Edit profile">
          <span><strong>Edit profile</strong><span>Display name, pronouns and bio</span></span>
          <ChevronRight size={20} aria-hidden />
        </Link>
        <button type="button" className="hub-access__row" aria-label="Location privacy"
          aria-expanded={showPrivacy} aria-controls={panelId} onClick={() => setShowPrivacy(open => !open)}>
          <span><strong>Location privacy</strong><span>Choose how to browse the map.</span></span>
          <ChevronRight size={20} aria-hidden />
        </button>
        <section id={panelId} hidden={!showPrivacy} className="hub-access__map" data-access="U84"
          aria-labelledby={panelId + "-map"}>
          <div className="hub-access__kicker">Map settings</div>
          <h2 id={panelId + "-map"}>Location and layers</h2>
          <div className="hub-access__area">
            <LockKeyhole size={20} aria-hidden />
            <strong>Browse by area</strong>
            <span className="hub-access__kicker">Private</span>
          </div>
          <p>Explore a neighborhood or service area without sharing your device location.</p>
          <Link className="hub-access__layer" href={roomPath("placez")} aria-label="Browse Placez">
            <span><strong>Browse Placez</strong><span>Venues and flyers</span></span>
            <ChevronRight size={20} aria-hidden />
          </Link>
          <Link className="hub-access__layer" href={roomPath("needz")} aria-label="Browse Needz">
            <span><strong>Browse Needz</strong><span>Services by area</span></span>
            <ChevronRight size={20} aria-hidden />
          </Link>
          <button type="button" className="hub-access__layer" onClick={openWorldPicker}>All worlds<ChevronRight size={20} aria-hidden /></button>
        </section>
        <button type="button" className="hub-access__row" aria-label="Change password"
          aria-haspopup="dialog" onClick={() => setShowRecovery(true)}>
          <span><strong>Change password</strong><span>Request a reset link.</span></span>
          <ChevronRight size={20} aria-hidden />
        </button>
        {username && (
          <Link className="hub-access__back" href={`/u/${encodeURIComponent(username)}`}>
            Back to profile
          </Link>
        )}
      </div>
      {showRecovery && <AuthModal defaultTab="forgot" onClose={() => setShowRecovery(false)} />}
    </section>
  );
}

export default function HubSettings({ onLogout }: Props) {
  const { calmMode, toggleCalmMode } = useTheme();
  const { user } = useAuth();
  const isAdmin = Boolean(user?.isAdmin);

  return (
    <div className="reveal hub-settings">
      <AccountActions username={user?.username} />

      <div className="card hub-settings__card hub-settings__card--tight pdx-glass-rebind">
        <div className="kick hub-settings__section-kick">Notifications</div>
        <p className="hub-settings__lede">
          Choose the device push alerts you receive. Messages and account notices remain available in your inbox.
        </p>
        <div className="hub-settings__prefs">
          <DashboardNotificationPrefs isAdmin={isAdmin} embedded />
        </div>
      </div>

      <div className="card hub-settings__card hub-settings__card--tight pdx-glass-rebind">
        <div className="kick hub-settings__section-kick">Appearance</div>
        <div className="hub-settings__row">
          <div className="hub-settings__row-copy">
            <div className="hub-settings__row-title">Calm mode</div>
            <div className="hub-settings__row-desc">
              Silence grain, glitch, and glows. Flag rings stay. Saves on this device.
            </div>
          </div>
          <ToggleSwitch on={calmMode} onToggle={toggleCalmMode} />
        </div>
      </div>

      <div className="card hub-settings__card hub-settings__card--comfortable pdx-glass-rebind">
        <div className="kick hub-settings__section-kick hub-settings__section-kick--privacy">Privacy</div>
        <p className="hub-settings__note">
          Your saved events are private. Going publicly shows your name on the event and follows its updates.
          Your profile shows the details you choose to share.
        </p>
      </div>

      <div className="card hub-settings__card hub-settings__card--roomy pdx-glass-rebind">
        <div className="kick hub-settings__section-kick hub-settings__section-kick--account">Account</div>
        <div className="hub-settings__actions">
          <Button variant="ghost" accent="cyan" onClick={onLogout}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
