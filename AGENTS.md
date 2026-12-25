# Agent rules - Zaylist

The global instructions in `/Users/tuckercasey/.codex/AGENTS.md` define Tucker's workflow,
shipping language, production identity, and approval boundaries. This file contains only
repository-specific facts and safeguards.

## Scope and authority

- Implement exactly the requested change. Do not expand it into design-system work,
  Foundation governance, cleanup, refactoring, or deployment without Tucker's approval.
- A request to **fix/change/build** normally authorizes local implementation, not a push,
  except for the explicit logo-replacement authorization below.
- Owner direction, 11 November 2026: an explicit request to replace an existing logo
  asset authorizes committing and pushing that named replacement and its necessary
  resolver, provenance, and cache-version metadata through the normal `master`
  production pipeline. Do not ask again merely because the request says "replace"
  rather than "push". An explicit local-only or mockup-only restriction still controls.
  This does not authorize unrelated changes or replacing other assets.
- A request to **push/ship/deploy/go live** authorizes the complete production pipeline;
  do not pause for a redundant second confirmation.
- Carry out authorized work without inventing additional review or approval gates.
  Honor actual platform restrictions and report them clearly if they block progress.
- Keep unrelated user and agent work unstaged and untouched.
- Merge only when required checks are green and Tucker already asked for the merge.
  No force and no admin bypass.
- For a task that includes **push/ship/deploy**, inspect the session's permitted
  write paths before implementation. Confirm there is an authorized way to advance
  `master` through terminal Git or the connected GitHub integration. If neither
  path is available, report the exact block immediately and preserve the work
  only if Tucker then asks for a local or branch-only change. Never equate a
  successful temporary-branch push with production shipment.

## All agents: do not revive historical work

Canonical rule: [Foundation Agent Continuity](https://github.com/maxmackpdx-pride/zaylist-foundation-library/blob/main/foundation/chapters/agent-continuity.md#historical-work-is-not-an-active-assignment).
This applies to Cursor, Claude, Codex, Grok, Muse and background agents alike.

- Inspect current `origin/master` and the current implementation; fetch safely
  without pruning when possible and report freshness limits. Never overwrite,
  reset, stash or discard unrelated dirty work to synchronize.
- Old branches, stashes, recovery folders, plans and handoffs are evidence, not
  assignments. Ahead/unmerged status or reopening an editor is not authorization.
- Compare specific changes against current behavior, patch/content equivalents,
  superseding work and intentional reverts. No merge, cherry-pick, stash apply,
  restoration or reimplementation without Tucker's explicit approval of those
  specific changes after comparison. Preserve current functionality and other work.
- No extra repositories or worktrees without Tucker's explicit request, except a
  higher-priority mandatory execution requirement disclosed before proceeding.
  This supersedes older automatic-worktree instructions. Cleanup does not authorize
  recovery, deletion or deployment beyond its stated scope.

## Repository and production

| Thing | Value |
|---|---|
| Checkout | `/Users/tuckercasey/Projects/Zaylist/pdx-pride-guide` |
| Repository | `maxmackpdx-pride/pdx-pride-guide` |
| Production branch | `master` |
| Railway project | `pdx-pride-guide` (`13064cbe-e2d7-41cd-a028-fa957d0c9167`) |
| Railway service | `pdx-pride-guide` (`c87eff12-aee2-4af2-8fd9-7f42b67c3ba3`) |
| Railway environment | `production` (`8ab787f3-f5ee-4713-9845-bd17dd30ad08`) |
| Production volume | `pdx-pride-guide-volume` (`d824af22-9a4b-4e1f-8f76-8be45f93886b`) at `/data` |
| Live site | `https://www.zaylist.com` |
| Health endpoint | `/api/health` |
| Identity helper | `npm run identity:live` |

The path `/Users/tuckercasey/pdx-pride-guide` is gone. Use
`/Users/tuckercasey/Projects/Zaylist/pdx-pride-guide`.

### Demo B / zaylist-2 is not this site

- `maxmackpdx-pride/zaylist-2` (Demo B / 2.0 sandbox) is **not** live on zaylist.com.
- Static sandbox preview only: `https://maxmackpdx-pride.github.io/zaylist-2/`.
- Commit subjects that say "Connect ZayList 2.0 …" do **not** mean Demo B is production.
- If the live UI looks mixed, say **partial Demo B copy overlaid on Pride Guide**, not
  "Demo B is live."

### Transfer rule (Tucker): copy Demo B in, wire production maps

1. **Copy** approved Demo B / 2.0 UI, shell, and behavior into this repo.
2. **Do not** "connect" production to the sandbox repo as a live dual runtime.
3. Demo B ships with **fake / stub maps**. Live maps must use **this product's map
   engine** already on zaylist.com: shared MapLibre stack under
   `client/public/map-foundation/`, Mapz surfaces, and the production map APIs.
4. When porting Demo B, **replace fake maps** by wiring the production map engine into
   the copied Demo B shell. Do not keep sandbox map stubs on production.

Probe identity any time an agent confuses the two:

```bash
npm run identity:live
```

Production deploys use GitHub `master` -> GitHub Actions -> Railway. Do not use
`railway up`, `railway sandbox`, create a replacement Railway project, or upload the
application tree from the CLI. Before shipping, synchronize safely with `origin/master`,
commit only the intended diff, then push the current commit with
`git push origin HEAD:master`. Claude and Grok project configs allow this exact
non-force command. Wait for Railway `SUCCESS` and probe the affected live path when
useful. Keep the `domain-redirects` and `domain-redirects-apex` services.

Claude Code cloud sessions must use the single-repository setup documented in
`CLAUDE.md`; multi-repository cloud sessions do not load the repo's permission rules.
For Claude Routines, enable **Allow unrestricted branch pushes** for this repository in
the Routine's own Permissions settings. Repo instructions cannot grant that account-side
branch permission.

Grok Build reads the committed `.grok/config.toml` rule. Grok Bot uses a different
cloud computer and permission system: connect its GitHub connector with write access to
this repository, then configure a narrow Auto-review rule for
`git push origin HEAD:master` in the repository checkout. Grok Bot's personal
Auto-review rules sync from the current desktop to its cloud computer; a matching
**Ask first** rule or a locked team rule still blocks the push. Do not assume the Grok
Build project file changes Grok Bot settings.

GitHub currently reports `master` as unprotected. Keep this direct push non-force and
run the Railway and live-site checks after each authorized shipment. If either provider
still refuses the exact push, identify the missing provider-side permission before
implementation. Never ship by force-pushing.

Use the connected GitHub integration to publish an approved release when terminal Git
authentication is unavailable. Create blobs for exactly the intended files (base64 for
binary assets), create a tree based on the current `origin/master` tree, verify its SHA
matches the local release tree, create a commit with the current remote head as parent,
then advance `master` without force. Fetch and align the local checkout with the remote
commit after publication. Preserve the same GitHub Actions, Railway, and live-site checks
as a terminal push. Do not treat a GitHub ref update alone as a production deployment.

Owner-authorized product deployments do not require a separate Foundation design
approval, proposal export, or publication attestation. Keep build, predeploy,
bundle, Railway SUCCESS, and live verification checks. Foundation approval tools
are optional and must not block product fixes or releases.

Staging environment `d10b5732-c324-46bc-b557-ac2cc626d4f0` was torn down on 2026-09-18.
Do not wake or recreate it, apply leftover Railway canvas creates, or attach the
production `/data` volume to any preview environment.

When explicitly requested, a Railway sandbox must have a public HTTPS URL, use no more than 2 GB, idle out after about
15 minutes, have no `/data` volume, and have no `zaylist.com` or `prideguidepdx.com`
DNS. Destroy it when Tucker says done. Sandbox VMs cost about $50/GB-month while they
exist, and workspace compute is already $45.12 of the $60 cap this cycle. Check current
spend before creating one, never leave one running, and stop to tell Tucker first if it
would risk the $60 cap. Keep Mapz color and shader work off `master`.

Current production uses about 0.71 GB RAM, although Railway still reports an 8 GB limit.
A 1.5 GB replica-cap attempt did not stick; do not keep retrying caps that do not apply.
Current env controls are `FLYER_LLM_DISABLED=1`, `QSEARCH_SCRUB_LLM=0`, and
`QSEARCH_SCRUB_FLYER_VISION=0`.

## Credit awareness (all agents)

Be conscious of credit and compute use. Before starting unusually credit-heavy work,
tell Tucker what is likely to be expensive and why. Give a rough estimate when one is
available, otherwise say the cost is uncertain, and offer a smaller approach when practical.
This heads-up does not add a new approval gate to already-authorized work.

## Cursor-only usage limits

The four usage limits below apply only to Cursor. Other agents follow their normal
workflows for authorized work, including follow-through, diagnosis, verification and
progress updates. Shared scope, safety, shipping approvals and verification rules still
apply to every agent. This does not change any platform's permissions.

- CI or Railway wait: `.claude/skills/deploy-wait/SKILL.md`. One read at the decision point. No polling and no pending status pings.
- After the asked result is reported: `.claude/skills/report-once/SKILL.md`. Stop. No second confirmation.
- A side comment during a task: `.claude/skills/stay-on-the-ask/SKILL.md`. Answer it. Do not recheck CI, Railway, or git.
- Job logs: `.claude/skills/failure-logs-only/SKILL.md`. Open logs only for a failed required check, or when Tucker asks why.

## V9 design review

For Zaylist V9 UI, mockups, flows and catalog work, assign one independent
`v9_design_qa` reviewer alongside the builders. Use
`.codex/agents/v9_design_qa.toml` for the brief. If named roles are unavailable,
give a helper the same brief. The reviewer should not spawn another reviewer.
Share each affected world, current decisions and representative states as work
progresses. The builder addresses confirmed drift within the authorized scope.
Have the reviewer recheck corrections and report what remains unverified with
that world's handoff. If helpers are unavailable, run the same review directly
and identify the limitation. This review grants no deployment or product authority.

## Verification

Verification must be proportional to the change:

- Run focused checks for the affected files and behavior.
- Use broader typecheck/build/smoke coverage when the change crosses systems or has
  meaningful production risk.
- For UI-affecting work, visually inspect the affected route and representative state
  when practical.
- For broad asset/code deletion, check static and plausible dynamic references, remove
  genuinely orphaned dependents, and run the relevant technical and visual checks.
- Minor deletion does not automatically require an exhaustive whole-product audit.
- If a meaningful verification step is unavailable, report the limitation and judge
  readiness based on the actual risk; do not fail closed by default.

## Required task closeout

Use the existing authorized checkout and keep each task's changes isolated from
unrelated work. Do not create a repository or worktree automatically. If the existing
checkout cannot safely support the task, explain the concrete collision and obtain
Tucker's direction. A higher-priority mandatory execution requirement must be disclosed
before creating a required workspace. The task owns closeout of its intended changes.

Before starting new work, run `npm run git:closeout`. If it reports existing changes,
do not add more work to the pile: identify and close out the existing owner/task first.
Run the same command again before the final response. A successful check is the evidence
that the checkout is clean, on `master`, aligned with `origin/master`, and not using the
tracked root database as runtime state.

Before ending any task that touched this repository, leave every file in one explicit
state:

- intended work is committed (and pushed only when Tucker authorized a push), or
- unfinished work is preserved in a clearly named stash or branch, or
- intentionally discarded work is restored and the checkout is clean.

Always run `git status --short --branch` as the final repository check. Never leave an
unexplained dirty checkout, mix unrelated work into a commit, or carry dirty files
through a pull/rebase. If pre-existing changes prevent a clean closeout, preserve them
without modification and report their paths and owner/status to Tucker.

Local development must use the ignored `.local/data.db` runtime database through the
repository scripts. The tracked root `data.db` is a production seed and must not be used
as a writable local runtime database.

For stale worktree maintenance, use `npm run git:worktree-prune`. It prunes only Git
metadata for already-missing worktree directories; it never deletes a live worktree.

## Product and design sources

- Primary navigation order lives in `client/src/lib/siteNav.ts` (`PRIMARY_NAV`). Do not
  restyle navigation unless Tucker asks.
- Product code implements the current design standard. The durable design/Foundation
  source is the private `maxmackpdx-pride/zaylist-foundation-library` repository and its
  published Cloudflare library.
- `docs/LIVE_DESIGN_STANDARD.md` is the repository's production trap list.
- Consult Foundation onboarding or durable decisions only when a task actually touches
  architecture, product scope, naming, permissions, privacy, safety, cross-product
  behavior, or a design-system rule. It is not a prerequisite for every first edit.
- A local product change does not automatically require a Foundation change. If the two
  would materially diverge, explain the discrepancy and ask Tucker before expanding
  scope.
- Never describe a Foundation update as published until its Cloudflare deployment and
  live release content are verified.

## Map rendering

Mapz uses the shared MapLibre renderer exclusively. Its retired Leaflet/2D fallback must not be restored, imported, initialized, or loaded. Handle Mapz startup failures with the existing MapLibre retry and recovery UI, not a second renderer. The former 15-second Leaflet-switch rule is obsolete; follow current boot-timeout behavior in `MapzCanvas.tsx`. Independent embedded CARTO/Leaflet maps elsewhere in Zaylist remain in scope and must not be removed as part of Mapz work.

Mapz and Outzide share `client/public/map-foundation/` for lifecycle, geographic style, camera, motion, source/layer/image registration and ordinary native pins. Portland and OutZide share the OpenFreeMap and Mapterhorn surface. Switching changes palette and objects only. Do not replace holograms, landmark models, building chrome, waypoint heads, waypoint height, or the zoom-out sparkle field with generic symbols or a new basemap. See `docs/MAP_RENDERING.md`.

This map engine is the one Demo B must use after copy-in. Sandbox `MapView` stubs and
fake map data from `zaylist-2` are not production maps. Port Demo B chrome here, then
wire `map-foundation` / Mapz — do not leave Demo B fake maps on zaylist.com.

## Current design traps

Do not reintroduce retired treatments unless Tucker explicitly requests a new direction:
default brutal-magenta CTAs, yellow-rim claim stickers, dead "Event details" on grid
cards, Mr. S red ads, MC seven-day-window-as-past behavior, the Z/Space Featured dropdown,
or the sitewide cyan bottom-nav pull handle. Maps use the debossed well without outer
bloom. Check `docs/LIVE_DESIGN_STANDARD.md` when the requested work touches these rules.

## Accurate completion language

- Local only: **"Fixed locally - ready to push."**
- Pushed while Railway runs: **"On GitHub; deploy in progress."**
- Railway `SUCCESS`: **"Production updated."**
- Failed or crashed: report the failure and relevant logs; never call it shipped.

## Signing your work (Tucker, Nov 15, 2026)

Every commit is made under Tucker's authority and usually shows his name.
That does not say which AI did the work, and Tucker needs to know.

- End every commit message with the trailer: `Made-by: <your name>`
  (Muse, Codex, ChatGPT, Cursor, or Grok — whichever you are).
- No exceptions for small commits. An unsigned commit is an unfinished commit.
- "Shipped" means live-verified, not pushed: a change is done only when the
  live surface serves it (for the site, /api/health gitSha equals your commit).

## Extras must be visible (Tucker, Nov 15, 2026)

- Initiative is fine; silent bundling is not. An unrequested addition may
  ride along only if it is labeled as your own addition, signed, and easy
  to remove without touching the work that was asked for.
- Anything structural or governing — a gate, a process, a rule, a
  restriction — needs Tucker's explicit yes BEFORE it lands. No exceptions.
