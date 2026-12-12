import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import type { PeopleFollowingPayload } from "@shared/peopleHub";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import "./SendProfile.css";

type Props = { username: string; url: string };
const followingPath = "/api/users/me/people/following";

export default function SendProfile({ username, url }: Props) {
  const { user } = useAuth();
  if (!user) return null;
  // Changing accounts or visiting another profile requires a new selection.
  return <ProfilePicker key={user.id + ":" + username} viewerId={user.id} username={username} url={url} />;
}

function ProfilePicker({ viewerId, username, url }: Props & { viewerId: number }) {
  const id = useId();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [recipient, setRecipient] = useState("");
  const following = useQuery<PeopleFollowingPayload>({
    queryKey: [followingPath, viewerId],
    queryFn: () => apiRequest("GET", followingPath).then(res => res.json()),
    enabled: open,
    staleTime: 0,
    retry: false,
  });
  // Blocking removes existing follows. The message endpoint also checks
  // both directions at send time, including changes since the picker opened.
  const people = following.data?.people.filter(person => person.id !== viewerId && person.isFollowing) ?? [];
  const target = people.find(person => person.username === recipient);
  const send = useMutation({
    mutationFn: (to: string) => apiRequest("POST", `/api/users/${encodeURIComponent(to)}/message`, {
      subject: `@${username} on Zaylist`,
      body: `Check out @${username} on Zaylist\n${url}`,
    }),
    retry: false,
    onSuccess: () => {
      setRecipient("");
      setOpen(false);
      void client.invalidateQueries({ queryKey: ["/api/messages/sent"] });
    },
    onError: () => void following.refetch(),
  });

  return (
    <div className="pp-send-profile">
      <button type="button" aria-controls={id} aria-expanded={open} disabled={send.isPending}
        onClick={() => {
          setRecipient("");
          send.reset();
          setOpen(!open);
        }}>
        <Send size={16} aria-hidden="true" />Send to a friend
      </button>
      <div id={id} hidden={!open}>
        {open && (following.isError ? (
          <button type="button" onClick={() => void following.refetch()}>Reload people you follow</button>
        ) : following.isPending ? (
          <p role="status">Loading friends…</p>
        ) : !people.length ? (
          <p>Follow someone to send them this profile.</p>
        ) : (
          <>
            <label>
              People you follow
              <select value={target?.username ?? ""} disabled={send.isPending || following.isFetching}
                onChange={event => {
                  send.reset();
                  setRecipient(event.target.value);
                }}>
                <option value="">Choose a friend</option>
                {people.map(person => (
                  <option key={person.id} value={person.username}>
                    {person.displayName ? person.displayName + " " : ""}@{person.username}
                  </option>
                ))}
              </select>
            </label>
            {target && (
              <>
                <p>Send @{username}’s profile to @{target.username} in Inbox?</p>
                <a href={url}>{url}</a>
                <button type="button" className="pp-send-profile__confirm"
                  disabled={send.isPending || following.isFetching}
                  onClick={() => send.mutate(target.username)}>
                  {send.isPending ? "Sending…" : `Send to @${target.username}`}
                </button>
              </>
            )}
          </>
        ))}
        <button type="button" disabled={send.isPending}
          onClick={() => { setOpen(false); setRecipient(""); send.reset(); }}>Cancel</button>
      </div>
      {send.isError && <p role="alert">{parseApiError(send.error, "Couldn’t send this profile. Try again.")}</p>}
      {send.isSuccess && <p role="status">Sent @{username}’s profile to @{send.variables}.</p>}
    </div>
  );
}
