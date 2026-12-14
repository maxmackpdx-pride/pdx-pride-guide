import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "wouter";
import { groupKind, groupsPath, type GroupWorld, type GroupSummary, type MemberGroups as Directory } from "@shared/memberGroups";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { builderHref } from "./builders";
import "./MemberGroups.css";

export default function MemberGroups({world,term}:{world:GroupWorld;term?:string}) {
  const {user} = useAuth();
  const {openSheet} = useInboxSheet();
  const cache = useQueryClient();
  const path = groupsPath(world);
  const key = [path, user?.id];
  const [newGroup, setNewGroup] = useState(false);
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(5);
  const trigger = useRef<HTMLButtonElement>(null);
  const name = user?.displayName?.trim();
  const query = useQuery<Directory>({
    queryKey:key, enabled:!!name, retry:false, gcTime:0, staleTime:0,
    queryFn:()=>apiRequest("GET",path).then(r=>r.json()),
  });
  const open = (group: GroupSummary, element?: HTMLElement) =>
    openSheet({view:"chats",account:"personal",group:{kind:groupKind(world),id:group.id,title:group.title}},element);
  const action = useMutation({
    mutationFn: async (group?:GroupSummary) => {
      const response = group
        ? await apiRequest("POST",path+"/"+group.id+"/join",{})
        : await apiRequest("POST",path,{title:title.trim()});
      return response.json() as Promise<GroupSummary>;
    },
    onSuccess:(group)=>{
      setNewGroup(false);
      setTitle("");
      for (const queryKey of [["/api/chats/mine"],[groupsPath("scenez")],[groupsPath("zaydark")]]) {
        void cache.invalidateQueries({queryKey});
      }
      open(group, trigger.current ?? undefined);
    },
    onError:()=>void query.refetch(),
  });

  if (!user) return null;
  if (!name) return <Link className="bdis-action" href={builderHref("profile")}>Set a display name to join member chats</Link>;
  if (query.isError) return <p role="alert">Couldn’t load member chats. <button type="button" onClick={()=>void query.refetch()}>Retry</button></p>;
  if (!query.data || !query.isFetchedAfterMount) return <p role="status">Loading member chats…</p>;
  const { groups, monthlyAvailable, yearlyRemaining } = query.data;
  const filter = term ?? search.trim().toLowerCase();
  const visible = groups.filter(group=>group.title.toLowerCase().includes(filter))
    .sort((a,b)=>Number(b.joined)-Number(a.joined));
  const canCreate = monthlyAvailable && yearlyRemaining>0;
  return <section className="member-groups" aria-label="Member chats">
    <header>
      <h3>Member chats</h3>
      <button type="button" ref={trigger} disabled={action.isPending} aria-expanded={newGroup}
        onClick={()=>{setNewGroup(!newGroup);action.reset();}}>
        {!newGroup && <Plus size={16} aria-hidden/>}{newGroup?"Cancel":"Create chat"}
      </button>
    </header>
    {newGroup && <form onSubmit={e=>{
      e.preventDefault();
      if (title.trim() && canCreate && !action.isPending) action.mutate(undefined);
    }}>
      <p>One new chat a month, three a year across Scenez and ZayDark. Deleting a small chat returns your monthly slot. Remakes count toward the yearly limit.</p>
      {canCreate ? <>
        <label>Group name
          <input type="text" value={title} maxLength={64} required onChange={e=>setTitle(e.currentTarget.value)}/>
        </label>
        <p>Anyone in {world==="scenez"?"Scenez":"ZayDark"} with a display name can join and read past messages. You’ll post as <strong>{name}</strong>.</p>
        <button type="submit" disabled={!title.trim() || action.isPending}>Start chat</button>
      </> : <p role="status">{yearlyRemaining ? "You’ve used this month’s slot." : "You’ve used all three slots this year."}</p>}
    </form>}
    {action.isError && <p role="alert">{parseApiError(action.error,"Couldn’t open this group.")}</p>}
    {groups.length>0 && <>
      {term===undefined && <input type="search" aria-label="Search member chats" placeholder="Search member chats"
        value={search} onChange={e=>{setSearch(e.target.value);setLimit(5);}}/>}
      <p>Members see your display name when you post. Joining opens the chat history.</p>
    </>}
    {visible.length===0 && <p>{filter ? "No matching member chats." : "No member chats yet. Start one above."}</p>}
    {visible.slice(0,limit).map(group=><button className="member-groups__row" key={group.id} type="button"
      disabled={action.isPending} onClick={e=>group.joined?open(group,e.currentTarget):action.mutate(group)}>
      <span>{group.title}<small>{group.members} {group.members===1?"member":"members"}{group.founder?" · Founder":""}</small></span>
      {group.joined?"Open":"Join"} <ArrowUpRight aria-hidden size={16}/>
    </button>)}
    {visible.length>limit && <button type="button" onClick={()=>setLimit(limit+10)}>More groups</button>}
  </section>;
}
