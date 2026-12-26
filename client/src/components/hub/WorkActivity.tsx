import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { manageHref, workPath, type WorkItem } from "@shared/workInbox";
import "./manage.css";

export function useWorkItems(enabled = true) {
  const { user } = useAuth();
  return useQuery<WorkItem[]>({
    queryKey: [workPath, user?.id],
    enabled: !!user && enabled,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(workPath, { credentials: "include", signal, cache: "no-store" });
      if (!response.ok) throw new Error("Cannot load work");
      return (await response.json()).items;
    },
  });
}

export function useOpenWorkItem(close?: () => void) {
  const cache = useQueryClient();
  const [, navigate] = useLocation();
  return useMutation({
    mutationFn: async (key: string) =>
      (await apiRequest("POST", workPath + "/open", { key })).json() as Promise<WorkItem>,
    onSuccess: (item) => {
      close?.();
      navigate(manageHref(item.target), { state: { fromDrawer: true, workFocus: item.focus } });
    },
    onSettled: () => cache.invalidateQueries({ queryKey: [workPath] }),
  });
}

export default function WorkActivity({
  alerts = false,
  close,
  compact = false,
}: {
  alerts?: boolean;
  close?: () => void;
  compact?: boolean;
}) {
  const q = useWorkItems();
  const { user } = useAuth();
  const action = useOpenWorkItem(close);
  if (!user) return null;
  if (q.isError)
    return (
      <p className="v9-activity" role="alert">
        Work updates unavailable.{" "}
        <button type="button" onClick={() => void q.refetch()}>
          Retry
        </button>
      </p>
    );
  if (!q.data) return <p role="status">Checking requests…</p>;
  const rows = alerts ? q.data.filter((i) => i.lane !== "asked") : q.data;
  if (!rows.length && !action.isError) return null;
  const groups = alerts
    ? [{ title: "Manage updates", items: rows }]
    : [
        { title: "Needs your answer", items: rows.filter((i) => i.lane === "answer") },
        { title: "Your asks", items: rows.filter((i) => i.lane === "asked" || i.lane === "receipt") },
      ];
  return (
    <div className="v9-activity">
      {action.isError && <p role="alert">{parseApiError(action.error, "Couldn’t open this request.")}</p>}
      {groups.map(
        ({ title, items }) =>
          items.length > 0 && (
            <details key={title} open={!compact || title === "Needs your answer"}>
              <summary>
                {title} <span>{items.length}</span>
              </summary>
              {items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={action.isPending}
                  onClick={() => action.mutate(item.key)}
                >
                  <span>{item.title}</span>
                  <small>
                    {alerts && !item.read && <strong>New · </strong>}
                    {new Date(item.at).toLocaleDateString(undefined, {
                      timeZone: "America/Los_Angeles",
                      month: "short",
                      day: "numeric",
                    })}
                  </small>
                </button>
              ))}
            </details>
          ),
      )}
    </div>
  );
}
