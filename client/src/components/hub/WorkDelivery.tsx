import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deliveryScopes, workPath, type DeliveryScope, type DeliveryMode } from "@shared/workInbox";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import "./manage.css";

const names = { personal: "Personal", business: "Business", administration: "Administration" };
const url = workPath + "/delivery";
type Preferences = Record<DeliveryScope, DeliveryMode>;
export default function WorkDelivery() {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = [url, user?.id];
  const prefs = useQuery<Preferences>({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => (await apiRequest("GET", url)).json(),
  });
  const save = useMutation({
    mutationFn: async (data: { scope: DeliveryScope; mode: DeliveryMode }) =>
      (await apiRequest("PATCH", url, data)).json(),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  if (!user) return null;
  return (
    <section className="v9-manage v9-delivery" aria-label="Manage notifications">
      <h3>Manage notifications</h3>
      <p>Choose how you hear about new property and Gigz requests. All updates stay in your Hub.</p>
      {prefs.isError ? (
        <p role="alert">
          Couldn’t load preferences.{" "}
          <button type="button" onClick={() => void prefs.refetch()}>
            Retry
          </button>
        </p>
      ) : prefs.data ? (
        deliveryScopes
          .filter((s) => s !== "administration" || user.isPrimaryOwner)
          .map((scope) => (
            <label key={scope}>
              {names[scope]}
              <select
                disabled={save.isPending}
                value={
                  save.variables?.scope === scope && save.isPending ? save.variables.mode : prefs.data[scope]
                }
                onChange={(e) => save.mutate({ scope, mode: e.currentTarget.value as DeliveryMode })}
              >
                <option value="regular">Regular notification in Hub</option>
                <option value="immediate">Immediate push</option>
                <option value="daily">Daily summary</option>
              </select>
            </label>
          ))
      ) : (
        <p role="status">Loading preferences…</p>
      )}
      <p>
        Time-sensitive alerts can arrive before your daily summary. Push and daily summaries need device permission, Calm Mode off and the matching account
        {user.isPrimaryOwner ? " or admin" : ""} alerts enabled below.
      </p>
      {save.isError ? (
        <p role="alert">Change not saved. Try again.</p>
      ) : (
        <p role="status">{save.isPending ? "Saving…" : save.isSuccess ? "Preference saved." : ""}</p>
      )}
    </section>
  );
}
