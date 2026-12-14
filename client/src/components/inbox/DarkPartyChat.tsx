import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { AfterzChat, privateRead } from "@/components/afterz/AfterzInvitations";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { darkPartyHref, darkPartyPath, partyMember, type DarkParty } from "@shared/zaydarkParties";

// The invitation and Inbox row are name-free. Never fetch the room roster,
// address or chat while the invitation or approval is pending.
export default function DarkPartyChat({id}:{id:string}) {
  const {user}=useAuth();
  const {closeSheet}=useInboxSheet();
  const invitations=useQuery<Pick<DarkParty,"id"|"going"|"role">[]>({
    queryKey:[darkPartyPath,"inbox",user?.id],
    queryFn:({signal})=>privateRead(darkPartyPath+"?inbox=1&invites=1",signal),
    enabled:!!user,gcTime:0,retry:false,refetchOnMount:"always",refetchInterval:15_000,
  });
  if (invitations.isError) return <button onClick={()=>void invitations.refetch()}>Retry invitation</button>;
  if (!invitations.isFetchedAfterMount) return <p role="status">Checking invitation…</p>;
  const party=invitations.data?.find(p=>p.id===id);
  if (!party) return <p role="status">This private night is unavailable.</p>;
  return <>
    <Link className="az-action" href={darkPartyHref(id)} onClick={closeSheet}>
      {party.going} going · Open invitation
    </Link>
    {partyMember(party.role) ? <AfterzChat id={id} zaydark/> :
      <p>Chat opens after you accept and the host approves your spot.</p>}
  </>;
}
