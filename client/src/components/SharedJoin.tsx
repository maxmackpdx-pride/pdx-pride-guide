import ZLineIcon from "@/components/ZLineIcon";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLocation, useSearch } from "wouter";

/** A public link opens its item first. Never put an account wall over a service. */
export default function SharedJoin() {
  const { user, loading } = useAuth();
  const [path] = useLocation();
  const params = new URLSearchParams(useSearch());
  const [closed, setClosed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  if (user || loading || closed || !ready || params.has("auth") || params.get("via") !== "share") return null;
  if (!/^\/(directory\/\d+|events\/-?\d+|outzide\/share\/[^/]+|boardz|needz)(\/|$)/.test(path)) return null;
  const target = new URL(window.location.href);
  target.searchParams.delete("via");
  target.searchParams.set("auth", "register");
  return <aside id="zsJoin" aria-label="Join Zaylist">
    <a href={target.pathname + target.search}><strong>Join Zaylist</strong><span>{path === "/needz" ? "Keep resources handy" : "Save your finds and make plans"}</span></a>
    <button type="button" aria-label="Dismiss" onClick={() => setClosed(true)}><ZLineIcon name="close" size={20} /></button>
  </aside>;
}
