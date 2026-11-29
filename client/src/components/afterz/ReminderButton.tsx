import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

export default function ReminderButton({
  id,
  reminded,
  className,
}: {
  id: string;
  reminded: boolean;
  className: string;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      apiRequest(
        "PUT",
        "/api/afterz/gatherings/" + encodeURIComponent(id) + "/reminder",
        { enabled: !reminded },
      ),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["/api/afterz/gatherings"] }),
        client.invalidateQueries({ queryKey: ["/api/afterz/nights"] }),
      ]),
  });
  return (
    <>
      <button
        className={className}
        type="button"
        aria-pressed={reminded}
        disabled={save.isPending}
        onClick={() => save.mutate()}
      >
        {reminded ? "Reminder saved" : "Remind me"}
      </button>
      {save.isError && (
        <p role="alert">Could not save your reminder. Try again.</p>
      )}
    </>
  );
}
