# Five Map Drawers — handoff for install

**What this PR is:** the Five Map Drawers (design of record: the
"Five Map Drawers" demo, live version v36) ported into production code
as a new, self-contained drawer system in
`client/src/components/map-drawers/`. It ships **behind a launch flag,
default OFF** — merging this PR changes nothing live. Installing =
review, flip the flag (below), verify, and lift the launch veils room by
room when Tucker says so.

**State:** built. Not installed, not deployed, not live-verified — those
are the installer's steps.

Made-by: Muse

---

## What the drawers are supposed to be (the intent, in Tucker's rulings)

- Drawers belong to **MAPS ONLY**, never on pages.
- There are **four drawer rooms**, not five. The demo's dead `eventz`
  references are not a fifth drawer — Eventz has no drawer of its own;
  events live inside the combined Events + Placez drawer.
  - **Placez** — the combined Events + Placez drawer (mode `mapz`).
  - **Outzide** — its own drawer (mode `outzide`).
  - **Afterz** — its own drawer (mode `afterz`), invitation-first.
  - **ZayDark** — its own drawer (mode `zaydark`), members-only room.
  - Mode `boardz` has no drawer in this system (returns null), same as
    production today.
- **Lips are the pager control.** Each drawer is a two-page pager: page 1
  is the room, page 2 is the bulletin board. Lip buttons (‹ ›) and a
  horizontal swipe move between pages; **vertical scroll happens only
  inside a page**. Categories are **tap-and-swap sub-pages** inside the
  drawer, never links away. Sub-pages close with Back or Escape.
- **The bulletin board** (Placez / Outzide / Afterz page 2): rows of
  **3 small posts or 1 wide post only**, overlapping paper-square posts
  with push pins, **people posts first**. Expired posts grey out.
  - Placez board carries **rides and people posts only — NO events**.
  - ZayDark has **NO board and NO page 0**.
- **What's-in-view is NEVER in a drawer.** Nothing here renders it.
- **ZayDark:** buttons are **ZAYDARK / ACTION / CHECK IN / NEEDZ** only.
  THE LIST DECIDES and NEARBY NOW are removed — do not resurrect them.
  The city chat is **text-only and always there**. The room is visible
  only once a profile exists. Check-in visibility: checked-in members in
  the room only, clearing at 6 AM.
- **Afterz is invitation-first** per its spec: the invitation leads,
  with three Yes decisions — **Remind me / I want to come / You're in**.
  The room runs **9 PM – 6 AM**. **No ride controls inside the room.**
- **COMING SOON veils (launch state, liftable):** the Afterz and ZayDark
  maps carry a COMING SOON veil over the **MAP STRIP ONLY** — the
  drawers below stay fully visible and interactive. This is a flag
  (`MAP_STRIP_VEIL` in `config.ts`), not a hard-coded cover. When the
  flag is on, the v2 ZayDark drawer replaces the current full-screen
  "CUMING SOON" overlay in `UnifiedMap.tsx`.
- **Cards:** existing card sizes only (Small 136×170, wide-short 108px).
  Fronts are front doors — art + the least copy; hearts are
  "I'm interested" (one per card, `/api/hearts`). A place shows a logo
  or photo **only where the real data carries one** — never a drawn or
  typeset stand-in.
- **Ridez** (inside Placez and Outzide): "the most easy, low effort, low
  communication, low texting system ever." Destination word pair:
  **Going / Departing**. Seats are counted. A ride request shares
  **first name + neighborhood only** — never an exact address, never
  live location. That contract is printed on the request step.
- Round 3 (v36) rulings carried in this port:
  - Afterz host **Pass** lands somewhere: the request row stays, in a
    passed state, with the exact line the requester sees:
    *"They see: not this time — the spot stays open."*
  - Outzide hearted items and Placez favorites carry **countdown chips**
    (Outzide favorites render from the hearts snapshot; the countdown
    join is implemented in the Placez favorites page — see gaps).
  - Placez welcome line, verbatim: *"New here? You're welcome — bars,
    stages and community spaces. ZayDark is the members-only room."*
  - Placez **TONIGHT** chip narrows the next-3-days rail to its first
    day; **ALL** restores it.

## How it is wired

- `client/src/pages/UnifiedMap.tsx` (only shared file touched, minimal):
  lazy-imports `MapDrawers`; when `MAP_DRAWERS_V2_ENABLED` is true it
  renders the new system instead of the legacy per-mode drawers
  (`AfterzMapDrawer`, `OutzideDrawer`, `PlacezMapDrawer`) and suppresses
  the full-screen ZayDark overlay. Flag off = byte-identical legacy
  behavior.
- Everything else is new files under `client/src/components/map-drawers/`.
  No existing component was modified. No new backend endpoints — the API
  hard rule holds; every data source below already exists in production.
- Styles: `map-drawers.css`, tokens only (`var(--*)`); the room accent
  arrives as `--md-accent` from the registry in `config.ts`.

## Install steps

1. Merge the PR.
2. In `client/src/components/map-drawers/config.ts`, set
   `MAP_DRAWERS_V2_ENABLED = true`.
3. Verify per room (checklist below) on a phone-width viewport, then
   deploy as usual (`npm run build` includes the token guard).
4. To launch a room fully, set its `MAP_STRIP_VEIL` entry to `false`
   in the same file. Afterz and ZayDark ship veiled (`true`); Placez and
   Outzide ship unveiled.
5. When a room is verified live, the legacy drawer for that mode can be
   retired in a follow-up — do not delete legacy drawers as part of
   flipping the flag.

## Components — each one

### Shell and shared

- **`config.ts`** — the launch surface. `MAP_DRAWERS_V2_ENABLED` (master
  switch, ships `false`), `MAP_STRIP_VEIL` per room, `MAP_DRAWER_ROOMS`
  registry (room → mode, accent token, board yes/no), `ROOM_BY_MODE`.
- **`MapDrawers.tsx`** — entry point mounted by UnifiedMap. Maps mode →
  room, renders the map-strip veil when the room's launch flag is on,
  renders the room. Returns null for `boardz`.
- **`MapDrawerShell.tsx`** — the drawer sheet every room renders inside.
  Header (room wordmark + current page name), the **lip pager** (prev
  disabled on the first page or while a sub-page is open; next disabled
  on the last page — ZayDark's single page disables both, per the demo),
  the two-page sliding viewport (pointer swipe, 56px threshold,
  horizontal-dominant), and the **sub-page layer** (Back bar, Escape to
  close). Also exports `MapStripVeil` (the 104px COMING SOON lockup over
  the map strip only, pointer-events pass-through).
- **`hooks.ts`** — the data layer; existing endpoints only. React Query,
  queryKey = endpoint path, matching codebase convention:
  `useDrawerEvents` (GET /api/events), `useDrawerPlans`
  (GET /api/events/mine/drawer-plans), `useDrawerDirectory`
  (GET /api/directory), `useOutzideCatalog`
  (GET /outzide-map/places.json), `useOutzideFeatured`
  (fetchOutzideFeatured from `@/lib/outzideDrawerApi`),
  `useRoomBoardPosts` (GET /api/outz/board, normalized to
  `RoomBoardPost`, people-first sort, expired flag from expiresAt;
  Placez filtered to people + ride posts; Afterz disabled — no feed),
  `useAfterzNights` (GET /api/afterz/nights), `useAfterzGatherings`
  (GET /api/afterz/gatherings), `useMyChats` (GET /api/chats/mine).
- **`cards.tsx`** — card primitives in production sizes:
  `CountdownChip` (the one countdown treatment, via `useDrawerClock` +
  `formatCardCountdown`), `MiniEventCard` (Small 136×170 poster front,
  gradient scrim, heart via `useHeart`, tap opens through
  `centerThenOpenFromDrawer`), `WideShortCard` (108px), `PlaceRow`
  (directory row; art only when the record carries it).
- **`DrawerBoard.tsx`** — the bulletin-board engine. Packs posts into
  alternating rows of 3 small / 1 wide, paper posts with seeded tilt and
  push pins (pin colors cycle the spectrum tokens), kind tags
  (PEOPLE / RIDE), expired posts greyed with an EXPIRED tag, MORE POSTS
  appends 8 rows at a time. Honest loading / error / empty states.

### Ridez (shared subsystem)

- **`RidezPages.tsx`** — renders inside the Placez RIDEZ sub-page and
  the Outzide RIDES sub-page. GOING panel (offered rides from the
  featured feed, `upcomingOutzidePlans`, kind `carpool`) and DEPARTING
  panel (offer form: destination from the real Outzide catalog, seat
  stepper 2–8, posts `CARPOOL_OFFER` via POST /api/outz/wall — the
  endpoint requires a known place, so offers are place-bound).
  Request flow: ride card → **verify step** printing the privacy
  contract (first name + neighborhood only) → POST /api/outz/wall
  `CARPOOL_REQUEST` against the offer's place (resolved by matching the
  offer's place name to the catalog; if it can't resolve, the step
  routes to the place page instead of faking a send). Accepted rides
  surface from drawer-plans as "ACCEPTED · IN". Safety rows render the
  system's rules (preset prompts only, arrival check 5–180 min to 1–3
  contacts, three-strikes private alert).

### Rooms

- **`PlacezRoom.tsx`** — page 1: lede + the verbatim welcome line; five
  tiles (FAVORITES / RIDEZ / RESTAURANTS / NEEDZ / SERVICES AND SHOPS)
  opening sub-pages; chips (TONIGHT / ALL / BARS / CLUBS / STAGES /
  COMMUNITY); next-3-days rail of `MiniEventCard`s; Your RSVPs as
  wide-shorts from drawer-plans. Sub-pages: Favorites (hearts stack;
  event hearts join /api/events for their countdown chip), Ridez
  (`RidezPages`), Restaurants / Needz / Services & Shops (directory
  filtered — see gaps on categorization). Page 2: `DrawerBoard` with
  Placez posts (people + rides only).
- **`OutzideRoom.tsx`** — page 1: What's Next box (next countdown item,
  or the no-plan line), tiles (FAVORITES / PEOPLE / RIDES — Buddy lives
  under People), Featured rail (buddies + carpools as wide-shorts),
  Places-to-go rail (catalog rows). Sub-pages: Favorites (outz/place
  hearts), People (people-kind board posts), Rides (`RidezPages`).
  Page 2: `DrawerBoard` with Outzide posts.
- **`AfterzRoom.tsx`** — invitation-first. Window status line (9 PM–6 AM
  Pacific). Invitation cards from /api/afterz/gatherings with the real
  action endpoints: "I want to come" → POST `/api/afterz/gatherings/:id/request`
  with the 18+ confirm production requires; accepted → "YOU'RE IN" +
  inside-room chat (GET/POST `/:id/chat`, 5s refetch, matching
  `AfterzInvitations`); host view → guest requests from the gathering
  details with Accept (POST `/guests/:userId {status:"accepted"}`) and
  Pass (`{status:"declined"}`, or `"revoked"` for an accepted guest)
  with the v36 landing line, plus the capacity form (POST `/capacity`).
  Host-an-Afterz form posts to POST /api/afterz/gatherings. Page 2: the
  board slot with an honest no-feed state (gap below).
- **`ZayDarkRoom.tsx`** — single page, no board, no pager movement.
  Profile gate: without a profile the room shows the finish-your-profile
  state. Buttons ZAYDARK / ACTION / CHECK IN / NEEDZ: NEEDZ opens the
  resources sub-page (directory, resource-filtered); ACTION and CHECK IN
  open sub-pages that state their production status plainly (gaps
  below). City chat: the member's real chats from /api/chats/mine,
  text-only rows, always present under the buttons.

## Verify after flipping the flag

- [ ] Each mode (`mapz`, `outzide`, `afterz`, `zaydark`) renders the new
      drawer; `boardz` unchanged.
- [ ] Lips and swipe move page 1 ↔ board; vertical scroll stays inside
      the page; sub-pages open/close (Back + Escape).
- [ ] Placez: TONIGHT narrows the rail; RSVPs match /api/events/mine/drawer-plans;
      board shows no events.
- [ ] Outzide: Featured matches the live feed; What's Next matches the
      soonest plan.
- [ ] Afterz: invitation actions round-trip (request → host accept →
      "You're in" + chat); a Pass shows the landing line.
- [ ] ZayDark: no board page exists; signed-out/no-profile state shows
      the gate, not the room.
- [ ] Veils cover the map strip only on Afterz/ZayDark; drawers below
      are fully interactive.
- [ ] `npm run build` passes (includes the token guard).

## Gaps — flagged, never faked

1. **ZayDark city-chat live stream.** The demo's always-on city room
   feed has no dedicated production endpoint (server-side room logic
   exists in `server/communityChat.ts` with no drawer-facing route
   found). The room renders the member's real chats from
   /api/chats/mine. Wiring the live city stream is install work.
2. **Afterz board feed.** No production endpoint serves Afterz board
   posts (/api/outz/board is Outzide's). Page 2 renders an honest empty
   state.
3. **Afterz "Remind me".** No reminder endpoint exists behind
   gatherings; the button records a local reminded state only. It is
   not persisted and does not claim to be.
4. **Ridez declined state.** Requests show sent/pending and accepted
   (via drawer-plans). No production source reports a declined ride
   request to the requester, so no declined state is rendered.
5. **ZayDark ACTION (put-me-on-the-map timer) and room CHECK IN.** No
   production endpoints back the timer or a room-wide check-in
   (check-ins exist per-event). Both sub-pages state this instead of
   running a fake timer/list.
6. **Directory categorization for Placez tiles** (Restaurants / Needz /
   Services & Shops) is a text heuristic over `type` + `description`
   from /api/directory — the directory has no category field for these
   buckets. Expect mis-shelved rows until the directory carries one.
7. **Placez chips BARS / CLUBS / STAGES / COMMUNITY** filter the rail by
   substring over the event payload's category/tags/venue fields when
   present; /api/events items without those fields only respond to
   TONIGHT / ALL.
8. **Outzide favorites countdowns.** Hearts snapshots carry no start
   time, so Outzide favorite rows render without a countdown chip
   (Placez favorites join the events feed for theirs). The v36 "hearted
   countdowns" behavior is therefore partial — flagged rather than
   approximated.
9. **Afterz host-create payload** is minimal (title + 18+ confirm +
   requestId). `AfterzInvitations` sends additional night options
   (capacity, occurrence, event link); the drawer's host form leaves
   those to the full surface.
10. **Demo-only behaviors not ported:** the demo's session-only photo
    album upload (ZayDark), seeded demo content and dates, and the
    demo's rail-of-columns presentation (a comparison layout — the
    production translation is one drawer per map mode).

## Deviations from the demo, named plainly

- The demo shows all four drawers side by side; production shows one
  drawer per map mode, as the live site already works.
- The demo's Afterz/ZayDark veil sat over a drawn map strip; in
  production the veil overlays the real map's top 104px.
- Legacy drawers are not deleted by this PR; they keep serving until
  the flag flips, and their retirement is a separate follow-up.
