import { useChatModeration } from "@/components/ChatModeration";
import { useEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";

const base = "/api/maps/v1/zaydark";
type Message = { id: number; name: string; body: string };

export default function CityChat({ userId, displayName }: { userId: number; displayName: string }) {
  const { refreshUser } = useAuth();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [streamError, setStreamError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [body, setBody] = useState("");
  const requestId = useRef("");
  const history = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  useEffect(() => {
    if (following.current && history.current)
      history.current.scrollTop = history.current.scrollHeight;
  }, [messages]);
  const access = useQuery<{ signedIn: boolean; adultOptIn: boolean }>({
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
    onError: () => { void access.refetch(); },
  });
  const permitted = !access.isError && access.data?.signedIn && access.data.adultOptIn;
  useEffect(() => {
    if (!permitted) {
      setMessages(null);
      setStreamError(false);
      return;
    }
    let stopped = false;
    const stream = new EventSource(base + "/city-chat");
    const close = () => {
      stopped = true;
      stream.close();
    };
    const lost = () => {
      if (stopped) return;
      setMessages(null);
      setStreamError(true);
    };
    const recheck = () => {
      if (stopped) return;
      lost();
      close();
      void access.refetch();
    };
    stream.onmessage = event => {
      if (stopped) return;
      try {
        const next = JSON.parse(event.data);
        if (!Array.isArray(next)) return recheck();
        setMessages(next);
        setStreamError(false);
      } catch {
        recheck();
      }
    };
    // Retain native EventSource reconnect on temporary network failures.
    // A server-closed session or rejected stream requires a fresh consent check.
    stream.onerror = () => stream.readyState === EventSource.CLOSED ? recheck() : lost();
    stream.addEventListener("closed", recheck);
    return close;
  }, [permitted, access.refetch, userId, attempt]);

  const send = useMutation({
    mutationFn: () =>
      apiRequest("POST", base + "/city-chat", {
        body: body.trim(),
        requestId: requestId.current,
      }),
    onSuccess: () => {
      setBody("");
      requestId.current = "";
      following.current = true;
    },
    onError: error => {
      if (/^(401|403):/.test(error.message)) void access.refetch();
    },
  });
  const retry = (
    <button
      type="button"
      className="zd-button"
      disabled={access.isFetching}
      onClick={async () => {
        const check = await access.refetch();
        if (check.isError || !check.data?.adultOptIn || !check.data.signedIn) return;
        setStreamError(false);
        setAttempt(n => n + 1);
      }}
    >
      Try again
    </button>
  );
  const desk = useChatModeration(base+"/city-chat/moderation",!!permitted && !!messages,messages ?? []);
  if (access.isError) return <div role="alert">City Chat couldn’t load. {retry}</div>;
  if (access.isPending) return <p role="status">Opening City Chat…</p>;
  if (!access.data.signedIn) return (
    <div className="md-stack">
      <p role="alert">Your session ended.</p>
      <button type="button" className="zd-button" onClick={() => void refreshUser()}>Refresh account</button>
    </div>
  );
  const header = (
    <>
      <h2><Radio aria-hidden /> City Chat</h2>
      <p className="zd-byline">The room sees your messages as <b>{displayName}</b>.</p>
    </>
  );
  if (!access.data.adultOptIn)
    return (
      <div className="md-stack">
        {header}
        <button
          className="zd-button zd-primary"
          type="button"
          onClick={() => confirm.mutate()}
          disabled={confirm.isPending}
        >
          {confirm.isPending ? "Opening…" : "I’m 18+ · Enter City Chat"}
        </button>
        {confirm.isError && (
          <p role="alert">Your confirmation could not be saved. Try again.</p>
        )}
      </div>
    );
  return (
    <div className="md-room-chat">
      {header}
      {desk.panel}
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
          <div role="alert">Chat disconnected. {retry}</div>
        ) : !messages ? (
          <p role="status">Opening City Chat…</p>
        ) : messages.length === 0 ? (
          <p>Start the conversation.</p>
        ) : (
          messages.map(m => (
            <p className="md-room-chat__msg" key={m.id}>
              <strong>{m.name}</strong> {m.body}{desk.messageAction(m.id)}
            </p>
          ))
        )}
      </div>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (messages && !desk.muted && body.trim() && !send.isPending) {
            requestId.current ||= crypto.randomUUID();
            send.mutate();
          }
        }}
      >
        <input
          aria-label="City chat message"
          placeholder="Write to the room"
          autoComplete="off"
          maxLength={500}
          value={body}
          disabled={desk.muted || send.isPending}
          onChange={e => {
            setBody(e.target.value);
            requestId.current = "";
            if (send.isError) send.reset();
          }}
        />
        <button
          type="submit"
          disabled={desk.muted || !body.trim() || send.isPending || !messages}
        >
          {send.isPending ? "Sending…" : "Send"}
        </button>
      </form>
      {send.isError && <p role="alert">{parseApiError(send.error, "Couldn’t send. Try again.")}</p>}
    </div>
  );
}
