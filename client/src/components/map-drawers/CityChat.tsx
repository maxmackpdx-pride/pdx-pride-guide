import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

const base = "/api/maps/v1/zaydark";
type Message = { id: number; name: string; body: string };

export default function CityChat({ userId }: { userId: number }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [streamError, setStreamError] = useState(false);
  const [body, setBody] = useState("");
  const requestId = useRef("");
  const history = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  useEffect(() => {
    if (following.current && history.current)
      history.current.scrollTop = history.current.scrollHeight;
  }, [messages]);
  const access = useQuery<{ adultOptIn: boolean }>({
    queryKey: [base + "/consent", userId],
    queryFn: () => apiRequest("GET", base + "/consent").then((r) => r.json()),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const confirm = useMutation({
    mutationFn: () =>
      apiRequest("POST", base + "/consent", { confirmed18: true }),
    onSuccess: () => access.refetch(),
  });
  useEffect(() => {
    if (!access.data?.adultOptIn) return;
    const stream = new EventSource(base + "/city-chat");
    stream.onmessage = (event) => {
      setMessages(JSON.parse(event.data));
      setStreamError(false);
    };
    stream.onerror = () => {
      setMessages(null);
      setStreamError(true);
    };
    stream.addEventListener("closed", () => {
      stream.close();
      setMessages(null);
      setStreamError(true);
      void access.refetch();
    });
    return () => stream.close();
  }, [access.data?.adultOptIn, access.refetch, userId]);
  const send = useMutation({
    mutationFn: () =>
      apiRequest("POST", base + "/city-chat", {
        body,
        requestId: requestId.current,
      }),
    onSuccess: () => {
      setBody("");
      requestId.current = "";
    },
  });
  if (access.isError) return <p role="alert">City chat could not load.</p>;
  if (access.isPending) return <p role="status">Opening city chat…</p>;
  if (!access.data.adultOptIn)
    return (
      <div>
        <button
          className="md-action"
          type="button"
          onClick={() => confirm.mutate()}
          disabled={confirm.isPending}
        >
          I confirm I am 18+ · Enter city chat
        </button>
        {confirm.isError && (
          <p role="alert">Your confirmation could not be saved.</p>
        )}
      </div>
    );
  return (
    <div className="md-room-chat">
      <div
        className="md-city-history"
        ref={history}
        role="log"
        aria-label="City messages"
        aria-relevant="additions"
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          following.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {streamError ? (
          <p role="status">Reconnecting to city chat…</p>
        ) : !messages ? (
          <p role="status">Opening city chat…</p>
        ) : messages.length === 0 ? (
          <p>No messages in city chat yet.</p>
        ) : (
          messages.map((m) => (
            <p className="md-room-chat__msg" key={m.id}>
              <strong>{m.name}</strong> {m.body}
            </p>
          ))
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim() && !send.isPending) {
            requestId.current ||= crypto.randomUUID();
            send.mutate();
          }
        }}
      >
        <input
          aria-label="City chat message"
          placeholder="Say it to the room"
          maxLength={500}
          value={body}
          disabled={send.isPending}
          onChange={(e) => {
            setBody(e.target.value);
            requestId.current = "";
          }}
        />
        <button
          type="submit"
          disabled={!body.trim() || send.isPending || !messages}
        >
          Send
        </button>
      </form>
      {send.isError && <p role="alert">{send.error.message}</p>}
    </div>
  );
}
