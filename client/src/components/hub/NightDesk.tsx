import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import { zaylistApi, type ZaylistDrink } from "@/lib/zaylistApi";
import type { HostEvent } from "../zaylist/HostCard";
import Scanner from "../zaylist/Scanner";
import { PanelCard } from "./VenueDesk";

type Shift = "door" | "bar";
type Worker = { username: string; role: Shift };
type Night = {
  role: Shift | "operator";
  room: string | null;
  arrived: number;
  maxCap: number;
  poolSize: number;
  canAssign?: boolean;
  staff?: Worker[];
  drinks?: number;
  promoterSpots?: number;
  promoterUsed?: number;
  gigs?: { id: number; title: string }[];
};
type Context = { event: HostEvent; night: Night; back: () => void };
const route = (id: number) => "/api/events/" + id + "/zaylist/night";
const state = { fromDrawer: true };

function Staff({ event, night, back }: Context) {
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Shift>("door");
  const qc = useQueryClient();
  const path = route(event.id);
  const save = useMutation({
    mutationFn: ({
      username,
      role,
      previous,
    }: {
      username: string;
      role: Shift | null;
      previous: Shift | null;
    }) => apiRequest("PUT", path + "/assignments", { username, role, previous }),
    onSuccess: () => setUsername(""),
    onSettled: () => qc.invalidateQueries({ queryKey: [path] }),
  });
  return (
    <PanelCard code="B47" title="Staff assignments" label={"Night System / " + event.title}>
      <div className="venue-block">
        <h4>Promoter</h4>
        <p>Assigned guests and comps only.</p>
        <Link href={"/hub?tab=work&tool=list&event=" + event.id} state={state}>
          Guest allocations
        </Link>
        <h4>Door team</h4>
        <p>Check passes and guest-list headcount.</p>
        <h4>Bar team</h4>
        <p>Validate and redeem drinks for this show.</p>
      </div>
      <p>A Gigz booking alone gives no access to passes, staff tools or reports.</p>
      {night.staff?.map((worker) => (
        <div className="night-worker" key={worker.username}>
          <p>
            @{worker.username} · {worker.role === "door" ? "Door" : "Bar"}
          </p>
          {night.canAssign && (
            <button
              disabled={save.isPending}
              aria-label={"Remove " + worker.username + " from " + worker.role}
              onClick={() => save.mutate({ username: worker.username, role: null, previous: worker.role })}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      {night.canAssign && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (username.trim() && !save.isPending)
              save.mutate({ username: username.trim(), role, previous: null });
          }}
        >
          <label>
            Member username
            <input
              required
              maxLength={60}
              value={username}
              autoComplete="off"
              autoCapitalize="none"
              onChange={(e) => {
                save.reset();
                setUsername(e.target.value);
              }}
            />
          </label>
          <label>
            Shift
            <select value={role} onChange={(e) => setRole(e.target.value as Shift)}>
              <option value="door">Door only</option>
              <option value="bar">Bar only</option>
            </select>
          </label>
          <button className="primary" disabled={save.isPending || !username.trim()}>
            Assign shift
          </button>
          {save.isError && (
            <p role="alert">{parseApiError(save.error, "Couldn’t change this shift. Try again.")}</p>
          )}
          {save.isSuccess && <p role="status">Staff assignments updated.</p>}
        </form>
      )}
      <button onClick={back}>Back to Run tonight</button>
    </PanelCard>
  );
}

function Scan({ event, mode, night, back }: Context & { mode: Shift }) {
  const qc = useQueryClient();
  const [camera, setCamera] = useState(0);
  const [pass, setPass] = useState<{ token: string; drinks: ZaylistDrink[] }>();
  const scan = useMutation({
    mutationFn: async ({ token, drink }: { token: string; drink?: number }) => {
      setPass(undefined);
      if (mode === "bar") {
        if (drink != null) {
          const result = await zaylistApi.scanDrink(token, event.id, drink);
          return { title: "Drink redeemed", body: result.remaining + " left on this pass." };
        }
        const result = await zaylistApi.inspectPass(token, event.id);
        const drinks = result.drinks.filter((d) => !d.revoked && d.remaining > 0);
        if (drinks.length) setPass({ token, drinks });
        return {
          title: drinks.length ? "Bar pass" : "No drinks remaining",
          body: "Checking a drink pass does not admit a guest.",
        };
      }
      const result = await zaylistApi.scan(token, event.id);
      if (result.result === "admitted") return { title: "Admitted", body: "Entry recorded." };
      const at = result.firstScan?.at;
      const time = at
        ? new Date(at.includes(" ") ? at.replace(" ", "T") + "Z" : at).toLocaleTimeString("en-US", {
            timeZone: "America/Los_Angeles",
            hour: "numeric",
            minute: "2-digit",
          })
        : null;
      const by = result.firstScan?.by;
      return {
        title: "Already used",
        body:
          (by ? "Scanned in by " + by : "Entry was recorded") +
          (time ? " at " + time : "") +
          ". Ask the shift lead to review it. The headcount stayed the same.",
      };
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: [route(event.id)] }),
        qc.invalidateQueries({ queryKey: ["zaylist", event.id] }),
        qc.invalidateQueries({ queryKey: ["/api/hub/workspace"] }),
      ]),
  });
  return (
    <PanelCard
      code="B46"
      title={mode === "door" ? "Door check" : "Bar service"}
      label={event.title + " / " + mode + " shift"}
    >
      {scan.isPending && <p role="status">Checking pass…</p>}
      {scan.isError && (
        <p role="alert">{parseApiError(scan.error, "Couldn’t check this pass. Try again.")}</p>
      )}
      {scan.data && (
        <div role="status" className="venue-block">
          <h4>{scan.data.title}</h4>
          <p>{scan.data.body}</p>
        </div>
      )}
      <dl className="venue-block">
        <div>
          <dt>Assignment</dt>
          <dd>{night.role === "operator" ? "Operator" : mode === "door" ? "Door only" : "Bar only"}</dd>
        </div>
        {night.room && (
          <div>
            <dt>Room</dt>
            <dd>{night.room}</dd>
          </div>
        )}
        {mode === "door" && (
          <div>
            <dt>Checked in</dt>
            <dd>
              {night.arrived}
              {night.maxCap ? " of " + night.maxCap + " passes" : ""}
            </dd>
          </div>
        )}
      </dl>
      {mode === "door" && !night.poolSize && <p>No guest spots allocated.</p>}
      {pass?.drinks.map((d) => (
        <button
          key={d.id}
          disabled={scan.isPending}
          onClick={() => scan.mutate({ token: pass.token, drink: d.id })}
        >
          {d.kind === "comp" ? "Serve comp" : "Apply " + d.percent + "% discount"} · {d.remaining} left
        </button>
      ))}
      <div className="night-scan">
        <Scanner
          key={camera}
          dark
          onToken={(token) => {
            if (!scan.isPending) scan.mutate({ token });
          }}
        />
        <button onClick={() => setCamera((n) => n + 1)}>Retry camera</button>
      </div>
      <button onClick={back}>Back to {night.role === "operator" ? "Run tonight" : "My events"}</button>
    </PanelCard>
  );
}

export default function NightDesk({ event, back }: { event: HostEvent; back: () => void }) {
  const { user } = useAuth();
  const path = route(event.id);
  const [screen, setScreen] = useState<"run" | "staff" | Shift>("run");
  const query = useQuery({
    queryKey: [path, user?.id],
    staleTime: 0,
    refetchInterval: 20000,
    queryFn: async () => (await apiRequest("GET", path)).json() as Promise<Night>,
  });
  if (query.isPending) return <p role="status">Loading team access…</p>;
  if (query.isError)
    return (
      <>
        <p role="alert">Team access unavailable.</p>
        <button onClick={() => void query.refetch()}>Try again</button>
        <button onClick={back}>Back to My events</button>
      </>
    );
  const night = query.data;
  const run = () => setScreen("run");
  if (night.role !== "operator")
    return <Scan key={night.role} event={event} mode={night.role} night={night} back={back} />;
  if (screen === "staff") return <Staff event={event} night={night} back={run} />;
  if (screen !== "run") return <Scan key={screen} event={event} mode={screen} night={night} back={run} />;
  return (
    <PanelCard code="B45" title="Run tonight" label="Hub / Night System">
      <div>
        <h4>{event.title}</h4>
        {night.room && <p>{night.room}</p>}
      </div>
      <dl className="venue-block">
        <div>
          <dt>Guest passes checked in</dt>
          <dd>
            {night.arrived}
            {night.maxCap ? " of " + night.maxCap : ""}
          </dd>
        </div>
        <div>
          <dt>Promoter allocations</dt>
          <dd>
            {night.promoterUsed} of {night.promoterSpots} used
          </dd>
        </div>
        <div>
          <dt>Drink passes</dt>
          <dd>{night.drinks} redeemed</dd>
        </div>
      </dl>
      {!night.poolSize && <p>No guest spots allocated.</p>}
      <button className="primary" onClick={() => setScreen("door")}>
        Door team
      </button>
      <button onClick={() => setScreen("bar")}>Bar team</button>
      <button onClick={() => setScreen("staff")}>Staff assignments</button>
      <Link state={state} href={"/hub?tab=work&tool=list&event=" + event.id}>
        Guest list & passes
      </Link>
      <Link state={state} href={"/hub?tab=work&tool=team&event=" + event.id}>
        Team & live operations
      </Link>
      {night.gigs?.map((g) => (
        <Link key={g.id} state={state} href={"/b?drawer=gigz&board=gigz&post=gigz%3A" + g.id + "&listing=1"}>
          Open linked gig · {g.title}
        </Link>
      ))}
      <button onClick={back}>Back to My events</button>
    </PanelCard>
  );
}
