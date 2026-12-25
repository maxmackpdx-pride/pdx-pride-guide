import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { zaylistApi } from "@/lib/zaylistApi";
import "@/components/zaylist/zaylist.css";
import "@/components/hub/workspace.css";
import "./mobile-hub-body.css";

const MemberHub = lazy(() => import("../demo-b/MemberHub"));
type Tab = "hub" | "deck" | "updates" | "mizzed" | "manage" | "schedule";

export default function MobileHubBody({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const { user, loading } = useAuth();
  const spots = useQuery({
    queryKey: ["/api/me/zaylist", user?.id], queryFn: zaylistApi.mine, enabled: !!user,
  });
  if (!user || loading) return null;
  return <Suspense fallback={<p role="status">Loading Hub…</p>}>
    <MemberHub key={user.id} tab={tab} onTab={onTab} entries={spots.data?.entries} />
  </Suspense>;
}
