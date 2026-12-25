import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import type { HostEvent } from "@/components/zaylist/HostCard";

type Workspace = {
  events: HostEvent[];
  venues: {id: number; name: string; type?: string; logoImageUrl?: string | null; eventIds?: number[]; roomOnly?: boolean}[];
  personal: {interested: number; going: number; admitted: number};
};

// These queries are shared with the host cards and composer. An event assignment
// and an account's audience grant are independent of its site administration role.
export function useHubAccess() {
  const { user } = useAuth();
  const workspace = useQuery({
    queryKey: ["/api/hub/workspace", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: () => apiRequest("GET", "/api/hub/workspace").then(r => r.json() as Promise<Workspace>),
  });
  const push = useQuery({
    queryKey: ["/api/hub/push", user?.id, null],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: () => apiRequest("GET", "/api/hub/push").then(r => r.json() as Promise<{allowed: boolean}>),
  });
  const canPush = !!user && push.data?.allowed === true;
  const canWork = !!user && (canPush || !!workspace.data?.events.length ||
    !!workspace.data?.venues.some(venue=>!venue.roomOnly) || user.promoterStatus === "approved");
  const canAdmin = !!(user?.isAdmin || user?.isSuperAdmin);
  return { canWork, canAdmin, canPush, workspace, push };
}
