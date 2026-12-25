import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MessageCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { base, privateRead, type Gathering } from "@/components/afterz/AfterzInvitations";

export function useMyGatherings() {
  const { user } = useAuth();
  return useQuery<Gathering[]>({
    queryKey: [base, "mine", user?.id],
    queryFn: ({ signal }) => privateRead(base, signal),
    enabled: !!user, retry: false, refetchInterval: 15_000, gcTime: 0,
  });
}

// Keep the gathering key in the account's Inbox state, never in a URL.
export function PartyChatButton({ room, compact = false }: { room: Gathering; compact?: boolean }) {
  "use memo";
  const { openSheet } = useInboxSheet();
  if (room.role !== "host" && room.role !== "accepted") return null;
  return <button type="button" className={compact ? "bn-btn" : "bn-row"}
    onClick={e => openSheet({
      view: "chats", account: "personal", group: { kind: "AFTERZ", id: room.id, title: room.title },
    }, e.currentTarget)}>
    <MessageCircle aria-hidden />
    {compact ? "Party chat" : <>
      <span>{room.title}<small>{room.role === "host" ? "Hosting" : room.attendanceConfirmed ? "Going" : "Approved"} · Open party chat</small></span>
      <ChevronRight aria-hidden />
    </>}
  </button>;
}

export function PartyChats({ hideEmpty = false }: { hideEmpty?: boolean }) {
  "use memo";
  const mine = useMyGatherings();
  if (mine.isPending) return <p role="status">Opening party chats…</p>;
  if (mine.isError) return <button type="button" className="bn-btn" onClick={() => void mine.refetch()}>Retry party chats</button>;
  const rooms = mine.data.filter(room => room.role === "host" || room.role === "accepted");
  return rooms.length ? <section className="bn-list" aria-label="Party chats">
    <h3>Party chats</h3>
    {rooms.map(room => <PartyChatButton room={room} key={room.id} />)}
  </section> : hideEmpty ? null : <p>You can chat here when you host a night or a host approves you.</p>;
}
