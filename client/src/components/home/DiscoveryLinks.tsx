import { useState } from "react";
import { CalendarDays, MapPin, UserRound } from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "../AuthModal";
import "./DiscoveryLinks.css";

export default function DiscoveryLinks({ onHub }: { onHub: () => void }) {
  const { user, loading } = useAuth();
  const [login, setLogin] = useState(false);
  return <>
    <nav className="discovery-links" aria-label="Explore Portland">
      <Link href="/b?drawer=eventz"><CalendarDays aria-hidden />Eventz</Link>
      <Link href="/b?drawer=placez"><MapPin aria-hidden />Placez</Link>
      <button type="button" disabled={loading && !user} onClick={() => user ? onHub() : setLogin(true)}>
        <UserRound aria-hidden />{user ? "My Hub" : loading ? "…" : "Sign in"}
      </button>
    </nav>
    {login && !user && <AuthModal onClose={() => setLogin(false)} />}
  </>;
}
