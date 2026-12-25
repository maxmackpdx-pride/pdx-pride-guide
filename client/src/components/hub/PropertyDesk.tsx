import { Link } from "wouter";
import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { workPath, workHeadline } from "@shared/workInbox";

const pm = "/api/housing/pm";
const admin = "/api/admin/housing";
type Application = {
  id: number;
  company: string;
  name: string;
  site_url: string;
  business_license: string;
  note: string;
  domain_proof: string;
};
type Grant = {
  id: number;
  building: string;
  company: string;
  status: string;
  version: number;
  feedback?: string;
  sourceUrl?: string;
};
type OwnerGrant = Grant & {
  proof: string;
  name: string;
  pausedCount: number;
  remainingManagers: number;
  history: { action: string; at: string }[];
};
type Unit = {
  id: number;
  grantId: number;
  building: string;
  headline: string;
  status: string;
  rent: string | null;
  deposit: string | null;
  fees: string | null;
  vacancyConfirmedUntil: string | null;
  vacancy: { stage: "current" | "reminder" | "grace"; due: string; hide: string } | null;
  vacancyExpired: boolean;
  hidden: boolean;
  version: number;
};
type Observation = {
  id: number;
  unitId: number;
  field: "rent" | "deposit";
  previous: string | null;
  value: string;
  sourceUrl: string;
  observedAt: string;
  version: number;
};
type Mine = {
  approved: boolean;
  suspended?: boolean;
  application?: { id: number; company: string; status: string };
  manager?: { company: string; membershipStatus: string };
  grants: Grant[];
  units: Unit[];
  observations: Observation[];
};
type Data = { mine?: Mine; applications?: Application[]; grants?: OwnerGrant[] };
type Command = { path: string; body: Record<string, unknown>; success: string; method?: "PATCH" | "POST" };
type Save = (command: Command) => void;
const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget).entries());
};

function Disclosure({
  focus,
  title,
  status,
  children,
  expanded = false,
}: {
  focus: string;
  title: string;
  status: string;
  children: ReactNode;
  expanded?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const requested = window.history.state?.workFocus === focus;
  useEffect(() => {
    if (!requested || !ref.current) return;
    ref.current.open = true;
    ref.current.querySelector("summary")?.focus({ preventScroll: true });
    ref.current.scrollIntoView({ block: "nearest" });
  }, [focus, requested]);
  return (
    <details className="v9-record" ref={ref} open={expanded || requested || undefined}>
      <summary>
        <strong>{title}</strong>
        <small>{status}</small>
      </summary>
      <div className="v9-content">{children}</div>
    </details>
  );
}

function OwnerApplications({ items, save }: { items: Application[]; save: Save }) {
  return (
    <>
      <p>Verify the applicant and company first. Review each building separately.</p>
      {!items.length && <p role="status">No applications waiting for review.</p>}
      {items.map((a) => (
        <Disclosure key={a.id} title={a.company} status={a.name} focus={"application-" + a.id}>
          <p>{a.site_url}</p>
          {a.business_license && <p>License · {a.business_license}</p>}
          {a.domain_proof && <p>Domain check · {a.domain_proof}</p>}
          {a.note && <p>{a.note}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save({
                path: admin + "/pm-applications/" + a.id + "/approve",
                body: {},
                success: "Manager approved. Building access still needs review.",
              });
            }}
          >
            <label className="v9-check">
              <input type="checkbox" required />I verified this person and company.
            </label>
            <button className="primary">Approve manager</button>
          </form>
          <form
            onSubmit={(e) =>
              save({
                path: admin + "/pm-applications/" + a.id + "/reject",
                body: fields(e),
                success: "Application declined.",
              })
            }
          >
            <label>
              Private review note
              <input name="notes" maxLength={500} />
            </label>
            <button>Decline application</button>
          </form>
        </Disclosure>
      ))}
    </>
  );
}

function OwnerAccess({ g, save }: { g: OwnerGrant; save: Save }) {
  const active = g.status === "APPROVED",
    pending = g.status === "PENDING",
    suspended = g.status === "SUSPENDED";
  const change = (action: string, success: string, body: Record<string, unknown> = {}) =>
    save({ path: admin + "/grants/" + g.id, body: { ...body, action, version: g.version }, success });
  return (
    <Disclosure title={g.building} focus={"grant-" + g.id} status={workHeadline(g.status) + " · " + g.name}>
      <h3>{g.company}</h3>
      <p>{g.name}</p>
      <details>
        <summary>Private proof</summary>
        <p>{g.proof}</p>
      </details>
      {g.feedback && <p>Applicant feedback · {g.feedback}</p>}
      {(pending || suspended) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change(
              suspended ? "restore" : "approve",
              suspended
                ? "Access restored. Listings remain paused until relisted."
                : "Access approved for this building.",
              { verified: true },
            );
          }}
        >
          <label className="v9-check">
            <input required type="checkbox" />I independently verified the person, company and building.
          </label>
          <button className="primary">{suspended ? "Restore access" : "Approve this building"}</button>
        </form>
      )}
      {(pending || g.status === "PROOF") && (
        <form
          onSubmit={(e) => {
            const body = fields(e);
            const ask = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "proof";
            change(ask ? "request-proof" : "decline", ask ? "Proof requested." : "Request declined.", body);
          }}
        >
          <label>
            Feedback visible to the applicant
            <textarea name="feedback" maxLength={500} placeholder="What still needs verification?" />
          </label>
          <div className="v9-actions">
            {pending && <button value="proof">Request proof</button>}
            <button value="decline">Decline</button>
          </div>
        </form>
      )}
      {active && (
        <details>
          <summary>Website monitoring</summary>
          <p>Only proposed changes to matched units can be reviewed. A manager decides what to publish.</p>
          {g.sourceUrl ? (
            <>
              <p>{g.sourceUrl}</p>
              <button type="button" onClick={() => change("pause-source", "Website source paused.")}>
                Pause source
              </button>
            </>
          ) : (
            <form
              onSubmit={(e) =>
                change("set-source", "Source approved for review. No listing changed.", fields(e))
              }
            >
              <label>
                Verified listing page
                <input
                  required
                  type="url"
                  pattern="https://.+"
                  name="sourceUrl"
                  maxLength={500}
                  placeholder="https://"
                />
              </label>
              <button>Approve source</button>
            </form>
          )}
        </details>
      )}
      {(active || suspended) && (
        <details>
          <summary>Remove access</summary>
          <p>
            {g.remainingManagers ?? 0} other managers. {g.pausedCount ?? 0} live listings would pause. Personal
            room posts stay unchanged.
          </p>
          <p>Suspension can be reversed after a fresh check. Revocation requires a new request.</p>
          <form
            onSubmit={(e) => {
              const body = fields(e);
              const suspend = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "suspend";
              change(suspend ? "suspend" : "revoke", suspend ? "Access suspended." : "Access revoked.", body);
            }}
          >
            <label>
              Reason visible to the manager
              <textarea name="feedback" required maxLength={500} />
            </label>
            <label className="v9-check">
              <input type="checkbox" required />I reviewed which listings will pause.
            </label>
            <div className="v9-actions">
              {active && <button value="suspend">Suspend</button>}
              <button value="revoke">Revoke</button>
            </div>
          </form>
        </details>
      )}
      {!!g.history?.length && (
        <details>
          <summary>Access history</summary>
          {g.history.map((h, i) => (
            <p key={i}>
              {h.action.replaceAll("-", " ")} · {time(h.at)}
            </p>
          ))}
        </details>
      )}
    </Disclosure>
  );
}

function ListingForm({ save, unit, grant }: { save: Save; unit?: Unit; grant?: Grant }) {
  return (
    <form
      onSubmit={(e) => {
        const data = fields(e);
        save(
          unit
            ? {
                method: "PATCH",
                path: "/api/housing/" + unit.id,
                body: { ...data, version: unit.version },
                success: "Listing updated.",
              }
            : {
                path: "/api/housing",
                body: { ...data, type: "MANAGED", grantId: grant!.id },
                success: "Draft saved. Review the unit before publishing.",
              },
        );
      }}
    >
      <label>
        Unit and headline
        <input name="headline" required maxLength={60} defaultValue={unit?.headline} />
      </label>
      <label>
        Monthly rent
        <input name="rent" maxLength={32} defaultValue={unit?.rent ?? ""} />
      </label>
      <div className="v9-pair">
        <label>
          Deposit
          <input name="deposit" maxLength={80} defaultValue={unit?.deposit ?? ""} />
        </label>
        <label>
          Other fees
          <input name="fees" maxLength={80} defaultValue={unit?.fees ?? ""} />
        </label>
      </div>
      {!unit && (
        <label>
          Unit on your website (optional)
          <input type="url" pattern="https://.+" name="sourceUrl" maxLength={500} />
        </label>
      )}
      <button className="primary">{unit ? "Save changes" : "Save draft"}</button>
    </form>
  );
}

function UnitRow({ u, save, paused }: { u: Unit; save: Save; paused: boolean }) {
  const live = u.status === "ACTIVE";
  const status = u.vacancyExpired
    ? "Expired"
    : u.vacancy?.stage === "grace"
      ? "Confirm now"
      : u.vacancy?.stage === "reminder"
        ? "Check availability"
        : workHeadline(u.status);
  const change = (action: string, success: string) =>
    save({ path: pm + "/units/" + u.id, body: { version: u.version, action }, success });
  return (
    <Disclosure title={u.headline} status={status} focus={"unit-" + u.id}>
      <p>{u.building}</p>
      <dl>
        {(["rent", "deposit", "fees"] as const).map((k) => (
          <div key={k}>
            <dt>{k === "fees" ? "Other fees" : k === "rent" ? "Rent" : "Deposit"}</dt>
            <dd>{u[k] || "Not listed"}</dd>
          </div>
        ))}
      </dl>
      {paused || u.hidden ? (
        <p>Editing is paused.</p>
      ) : (
        <>
          <details>
            <summary>Edit unit</summary>
            <ListingForm save={save} unit={u} />
          </details>
          {u.vacancy ? (
            <>
              {u.vacancy.stage === "grace" ? (
                <p>
                  Confirmation is overdue. We’ll hide this unit at {time(u.vacancy.hide)} unless you confirm.
                </p>
              ) : (
                <p>
                  {u.vacancy.stage === "current" ? "We’ll remind you after 3 days." : "Still available?"}{" "}
                  Confirm by {time(u.vacancy.due)}. We’ll hide the unit 24 hours later if you haven’t
                  confirmed.
                </p>
              )}
              <button
                className="primary"
                onClick={() => change("confirm", "Availability confirmed for 7 days.")}
              >
                Confirm availability
              </button>
            </>
          ) : u.vacancyExpired ? (
            <p>We hid this unit when confirmation expired. Relist it if it’s still available.</p>
          ) : (
            <p>Once live, confirm availability every 7 days. We’ll remind you after 3 days.</p>
          )}
          <div className="v9-actions">
            {u.status === "DRAFT" && (
              <button className="primary" onClick={() => change("publish", "Listing published.")}>
                Publish unit
              </button>
            )}
            {live && <button onClick={() => change("pause", "Listing paused.")}>Pause listing</button>}
            {(live || u.status === "PAUSED") && (
              <button onClick={() => change("fill", "Unit marked filled.")}>Mark filled</button>
            )}
            {(u.status === "PAUSED" || u.status === "FILLED") && (
              <button className="primary" onClick={() => change("relist", "Unit relisted.")}>
                Relist unit
              </button>
            )}
          </div>
        </>
      )}
    </Disclosure>
  );
}

function Manager({ mine, save }: { mine: Mine; save: Save }) {
  const paused = mine.manager?.membershipStatus === "lapsed";
  if (mine.suspended) return (
    <>
      <p role="status">Your property manager access is suspended. You can still manage your personal posts.</p>
      <Link href="/contact" state={{fromDrawer:true}} className="v9-back">Contact Zaylist</Link>
    </>
  );
  if (!mine.approved)
    return (
      <>
        {mine.application && (
          <p role="status">
            {mine.application.company} · {workHeadline(mine.application.status)}
          </p>
        )}
        {mine.application?.status === "PENDING" ? (
          <p>The owner is reviewing your company. You’ll get a notification when that changes.</p>
        ) : (
          <form
            onSubmit={(e) =>
              save({ path: "/api/housing/pm-application", body: fields(e), success: "Application sent." })
            }
          >
            <p>
              Manage rentals for a company? Start with your business details. You can request individual
              buildings after approval.
            </p>
            <label>
              Company
              <input name="company" autoComplete="organization" required maxLength={160} />
            </label>
            <label>
              Rental website
              <input
                name="siteUrl"
                type="url"
                pattern="https://.+"
                placeholder="https://"
                required
                maxLength={300}
              />
            </label>
            <label>
              Business license (optional)
              <input name="businessLicense" maxLength={200} />
            </label>
            <label>
              Verification note (optional)
              <textarea name="note" maxLength={1000} />
            </label>
            <button className="primary">Request manager access</button>
          </form>
        )}
      </>
    );
  return (
    <>
      <p>
        {mine.manager?.company} · {paused ? "Publishing paused" : "Verified manager"}
      </p>
      {mine.observations.map((o) => (
        <Disclosure
          key={o.id}
          focus={"change-" + o.id}
          title={mine.units.find((u) => u.id === o.unitId)?.headline || "Unit update"}
          status="Review website change"
          expanded
        >
          <p>
            {o.sourceUrl} · {time(o.observedAt)}
          </p>
          <p>
            {o.field === "rent" ? "Rent" : "Deposit"} · {o.previous || "Not listed"} → {o.value}
          </p>
          <p>Publishing changes only this amount. Availability stays the same.</p>
          <div className="v9-actions">
            {["publish", "dismiss"].map((a) => (
              <button
                key={a}
                onClick={() =>
                  save({
                    path: pm + "/observations/" + o.id,
                    body: { version: o.version, action: a },
                    success: a === "publish" ? "Change published." : "Suggestion dismissed.",
                  })
                }
              >
                {a === "publish" ? "Publish change" : "Dismiss"}
              </button>
            ))}
          </div>
        </Disclosure>
      ))}
      {mine.grants.map((g) => (
        <Disclosure
          key={g.id + ":" + g.version}
          focus={"grant-" + g.id}
          title={g.building}
          status={workHeadline(g.status)}
          expanded={
            mine.grants.length === 1 ||
            mine.units.some((u) => u.grantId === g.id && window.history.state?.workFocus === "unit-" + u.id)
          }
        >
          {g.feedback && <p>{g.feedback}</p>}
          {g.status === "PROOF" && (
            <form
              onSubmit={(e) =>
                save({
                  path: pm + "/grants/" + g.id + "/proof",
                  body: { ...fields(e), version: g.version },
                  success: "New proof sent for review.",
                })
              }
            >
              <label>
                Updated proof
                <textarea name="proof" required maxLength={2000} />
              </label>
              <button className="primary">Send proof</button>
            </form>
          )}
          {g.status === "APPROVED" && (
            <>
              {g.sourceUrl && <p>Approved website · {g.sourceUrl}</p>}
              {mine.units
                .filter((u) => u.grantId === g.id)
                .map((u) => (
                  <UnitRow key={u.id + ":" + u.version} u={u} save={save} paused={paused} />
                ))}
              {!paused && (
                <details key={mine.units.length}>
                  <summary>Add a unit</summary>
                  <ListingForm grant={g} save={save} />
                </details>
              )}
            </>
          )}
        </Disclosure>
      ))}
      <details key={"add-" + mine.grants.length} open={!mine.grants.length || undefined}>
        <summary>Request building access</summary>
        <form
          onSubmit={(e) => save({ path: pm + "/grants", body: fields(e), success: "Building request sent." })}
        >
          <label>
            Building name
            <input required name="building" maxLength={120} />
          </label>
          <label>
            Proof of authority
            <textarea required name="proof" maxLength={2000} />
          </label>
          <p>Only the platform owner can review your proof. Leave out passwords and financial information.</p>
          <button className="primary">Request building access</button>
        </form>
      </details>
    </>
  );
}

export default function PropertyDesk({ section }: { section: string }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const owner = section === "applications" || section === "access";
  const path =
    section === "applications"
      ? admin + "/pm-applications"
      : section === "access"
        ? admin + "/grants"
        : pm + "/me";
  const q = useQuery<Data>({
    queryKey: [path, user?.id],
    enabled: !!user && (!owner || !!user.isPrimaryOwner),
    gcTime: 0,
    refetchOnMount: "always",
    staleTime: 0,
    retry: false,
    refetchInterval: 30_000,
    queryFn: async () => {
      const payload = await (await apiRequest("GET", path)).json();
      return owner ? payload : { mine: payload };
    },
  });
  const info = useRef<HTMLParagraphElement>(null);
  const save = useMutation({
    mutationFn: async (c: Command) => {
      await apiRequest(c.method || "POST", c.path, c.body);
      return c.success;
    },
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: [workPath] }),
        cache.invalidateQueries({ queryKey: ["/api/admin/feedback"] }),
        cache.invalidateQueries({ queryKey: ["/api/admin/pending-count"] }),
        cache.invalidateQueries({
          predicate: (q) => /^\/api\/(admin\/)?housing(\/|$)/.test(String(q.queryKey[0])),
        }),
      ]);
      info.current?.scrollIntoView({ block: "nearest" });
    },
  });
  if (q.isError)
    return (
      <p role="alert">
        Cannot open this workspace. <button onClick={() => void q.refetch()}>Retry</button>
      </p>
    );
  if (!q.data || !q.isFetchedAfterMount) return <p role="status">Loading records…</p>;
  return (
    <>
      <p ref={info} role={save.isError ? "alert" : "status"} aria-live="polite">
        {save.isPending
          ? "Saving…"
          : save.isError
            ? parseApiError(save.error, "Change not saved. Try again.")
            : save.data}
      </p>
      <fieldset disabled={save.isPending}>
        {q.data.mine && <Manager mine={q.data.mine} save={save.mutate} />}
        {q.data.applications && <OwnerApplications items={q.data.applications} save={save.mutate} />}
        {q.data.grants &&
          (q.data.grants.length ? (
            q.data.grants.map((g) => <OwnerAccess key={g.id + ":" + g.version} g={g} save={save.mutate} />)
          ) : (
            <p>No building requests yet.</p>
          ))}
      </fieldset>
    </>
  );
}
