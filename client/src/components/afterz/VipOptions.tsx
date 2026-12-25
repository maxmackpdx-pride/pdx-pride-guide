import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import "./vip-options.css";

export type VipMember = {
  id: number;
  username: string;
  displayName: string;
  autoInvite?: boolean;
  autoApprove?: boolean;
};

export function useVipList(account: number | undefined) {
  return useQuery({
    queryKey: ["/api/afterz/vip", account],
    queryFn: async (): Promise<{members: VipMember[]}> =>
      (await apiRequest("GET", "/api/afterz/vip")).json(),
    enabled: !!account, retry: false, staleTime: 0, gcTime: 0,
  });
}

// Keep the host aware of the audience before publishing a private invitation.
export function VipSummary() {
  const {user} = useAuth();
  const list = useVipList(user?.id);
  if (list.isError) return <p role="alert">Couldn’t check your VIP list. Any automatic settings still apply.</p>;
  if (!list.data) return <p role="status">Checking VIP settings…</p>;
  const invites = list.data.members.filter(person => person.autoInvite).length;
  const approvals = list.data.members.filter(person => person.autoApprove).length;
  if (!invites && !approvals) return null;
  return <div className="az-vip-summary">
    {!!invites && <p>This night goes to {invites} {invites === 1 ? "VIP" : "VIPs"} automatically.</p>}
    {!!approvals && <p>{approvals === 1 ? "One VIP has" : approvals + " VIPs have"} automatic approval if there’s room.</p>}
  </div>;
}

const options = [
  ["autoInvite", "Auto-invite", "Show new nights you host in their Afterz invites."],
  ["autoApprove", "Auto-approve", "Approve their request if there’s room. They still confirm attendance."],
] as const;

export default function VipOptions({ account, member }: { account: number; member: VipMember }) {
  const cache = useQueryClient();
  const change = useMutation({
    mutationFn: (key: typeof options[number][0]) =>
      apiRequest("PATCH", "/api/afterz/vip/" + member.id, { [key]: !member[key] }),
    onSettled: () => cache.invalidateQueries({ queryKey: ["/api/afterz/vip", account] }),
  });

  return <div className="az-vip-options" role="group" aria-label={"Afterz VIP settings for " + member.displayName}>
    {options.map(([key, title, description]) => <div key={key}>
      <button type="button" role="switch" aria-checked={!!member[key]} disabled={change.isPending}
        aria-label={title + " " + member.displayName} onClick={() => change.mutate(key)}>
        {title}<span aria-hidden="true">{member[key] ? "On" : "Off"}</span>
      </button>
      <p>{description}</p>
    </div>)}
    {change.isError && <p role="alert">Couldn’t save this setting. Try again.</p>}
  </div>;
}
