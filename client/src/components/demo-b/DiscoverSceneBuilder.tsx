import { useRef, useState, type FormEvent } from "react";
import { confirmSheet } from "@/components/ConfirmSheet";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import type { CommunityDetail } from "@shared/community";
import { sceneTypes } from "@/components/scenez/sceneModel";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { Retry, useCommunities } from "./DiscoverCommon";
import { useBuilderClose } from "./builders";

type Props = { onClose: () => void };
const base = "/api/communities";
const apiPath = (slug: string) => base + "/" + encodeURIComponent(slug);

function CommunityForm({ current, onClose }: Props & { current?: CommunityDetail }) {
  const cache = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [visibility, setVisibility] = useState<string>(current?.visibility ?? "public");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const result = await apiRequest(current ? "PATCH" : "POST", current ? apiPath(current.slug) : base, body);
      return await result.json() as CommunityDetail;
    },
    onSuccess: scene => {
      for (const endpoint of [base, apiPath(scene.slug), apiPath(scene.slug) + "/manage", "/api/chats/mine",
        "/api/card-notifications", "/api/hub/feed", "/api/hub/feed/head"]) {
        void cache.invalidateQueries({queryKey:[endpoint]});
      }
    },
    retry: false, gcTime: 0,
  });
  useBuilderClose(() => {
    if (save.isPending) return;
    if (!dirty || save.isSuccess) { onClose(); return; }
    void confirmSheet({ kicker: "SCENEZ · COMMUNITY", title: "Discard community changes?", confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true }).then(ok => { if (ok) onClose(); });
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    const fields = new FormData(event.currentTarget);
    const get = (key: string) => String(fields.get(key) ?? "").trim();
    const name = get("name");
    const description = get("description");
    if (name.length < 3 || description.length < 10) {
      setError("Use at least 3 characters for the name and 10 for the description.");
      return;
    }
    const rules = get("rules").split("\n").map(rule => rule.trim()).filter(Boolean);
    if (rules.length > 12 || rules.some(rule => rule.length > 240)) {
      setError("Use up to 12 rules with 240 characters or fewer per rule.");
      return;
    }
    if (current?.visibility === "private" && visibility !== "private" &&
        !(await confirmSheet({ kicker: "SCENEZ · VISIBILITY", title: "Change visibility?", body: "Anyone will be able to find this group and read its posts.", confirmLabel: "Change it", cancelLabel: "Keep it private" }))) return;
    setError("");
    save.mutate({name, description, neighborhood:get("neighborhood"), visibility,
      membershipPolicy:get("membershipPolicy"), sceneCategory:get("sceneCategory") || undefined, ...(current ? {rules} : {})});
  }
  if (save.isSuccess) return <div className="bdraft-stack">
    <h2 role="status">{current ? "Changes saved" : "Community created"}</h2>
    <Link className="bdraft-save" href={"/z/" + encodeURIComponent(save.data.slug)}>Open {save.data.name}</Link>
    <button className="bdraft-link" type="button" onClick={onClose}>Done</button>
  </div>;
  return <form data-changed={dirty || undefined} onSubmit={submit} onChange={() => setDirty(true)} aria-busy={save.isPending}>
    <fieldset className="bdraft-stack" disabled={save.isPending}>
      <h2>{current ? current.name : "Start a group"}</h2>
      {!current && <p>You’ll own the group, set the rules and moderate posts.</p>}
      <label>Name<input name="name" required minLength={3} maxLength={100} defaultValue={current?.name} /></label>
      <label>Description<textarea name="description" rows={4} required minLength={10} maxLength={1200}
        placeholder="Who is it for? What do you do together?" defaultValue={current?.description} /></label>
      <label>Neighborhood (optional)<input name="neighborhood" maxLength={100} defaultValue={current?.neighborhood || ""} /></label>
      <label>Scene type<select name="sceneCategory" defaultValue={current?.sceneCategory ?? ""}>
        {!current?.sceneCategory && <option value="">General community</option>}
        {sceneTypes.map(([key,title]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <label>Visibility<select name="visibility" value={visibility} onChange={e => setVisibility(e.target.value)}>
        <option value="public">Public</option><option value="discoverable">Discoverable</option><option value="private">Private</option>
      </select></label>
      <p>{visibility === "private" ? "Only active members can find the group and read its posts."
        : "Anyone can find the group and read its posts. Choose who can join below."}</p>
      <label>Joining<select name="membershipPolicy" defaultValue={current?.membershipPolicy ?? "open"}>
        <option value="open">Open</option><option value="request">Request approval</option><option value="invite">Invite only</option>
      </select></label>
      {current && <label>Rules, one per line<textarea name="rules" rows={5} defaultValue={current.rules.join("\n")}/></label>}
      {(error || save.isError) && <p role="alert">{error || parseApiError(save.error, "Couldn’t save community.")}</p>}
      <button className="bdraft-save" type="submit">{save.isPending ? "Saving…" : current ? "Save changes" : "Create community"}</button>
    </fieldset>
  </form>;
}

function ManagedCommunity({ slug, onClose }: Props & { slug: string }) {
  const { user } = useAuth();
  const detail = useQuery<CommunityDetail>({
    queryKey:[apiPath(slug),user?.id],
    queryFn:() => apiRequest("GET", apiPath(slug)).then(response => response.json()),
    retry:false,
  });
  if (detail.isError) return <Retry retry={() => void detail.refetch()}>Couldn’t load community.</Retry>;
  if (!detail.data) return <p role="status">Opening community…</p>;
  if (!detail.data.canManage) return <p role="alert">You don’t have permission to edit this community.</p>;
  return <CommunityForm current={detail.data} onClose={onClose}/>;
}

export default function DiscoverSceneBuilder({ onClose }: Props) {
  "use memo";
  const list = useCommunities();
  const [slug, setSlug] = useState("");
  const editor = useRef<HTMLDivElement>(null);
  const managed = list.data?.filter(scene => scene.canManage) || [];
  return <>
    {list.isError && <Retry retry={() => void list.refetch()}>Couldn’t load groups you manage.</Retry>}
    {!!managed.length && <label>Create or edit<select value={slug} onChange={event => {
      if (editor.current?.querySelector('form[aria-busy=true]')) return;
      const next = event.target.value;
      if (!editor.current?.querySelector('form[data-changed]')) { setSlug(next); return; }
      void confirmSheet({ kicker: "SCENEZ · COMMUNITY", title: "Discard community changes?", confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true }).then(ok => { if (ok) setSlug(next); });
    }}>
      <option value="">New community</option>
      {managed.map(scene => <option key={scene.id} value={scene.slug}>Edit {scene.name}</option>)}
    </select></label>}
    <div ref={editor}>{slug ? <ManagedCommunity key={slug} slug={slug} onClose={onClose}/> : <CommunityForm onClose={onClose}/>}</div>
  </>;
}
