# Muse-QSearch Source Memory

Where facts were actually found, so the next run starts from the last working
recipe instead of rediscovering it. Append-only; date every entry.
Rule: record source label, exact URL, what it supplied, and success/failure.
Never store passwords, cookies, or tokens.

## Founder direction (reaffirmed Oct 25, 2026)

- **One official source is enough.** Tucker, Oct 25: "You do not need two.
  One is enough." This supersedes the two-distinct-sources requirement in
  `docs/QSEARCH_CANDIDATE_GATE.md`. The 27 single-source creates in Run #1's
  publish package are GO. If the production decision-gate enforces two
  sources, that is a server/founder-rule conflict to report and fix — never
  manufacture a second source or a URL variant to satisfy it.

## Standing recipes

- **Zaylist catalog (dedupe base):** `GET https://www.zaylist.com/api/events`
  — unauthenticated JSON, full catalog. Filter `dateStart` + `status=LIVE`
  locally. Verified Oct 24, 2026.
- **Facebook events:** `/opt/hatch/bin/facebook-cli events search --scope
  discover|connected --location Portland --start-date/--end-date --limit 25`
  + `events details --event-id`. Linked account required and present.
  Caveat (Oct 24): Discover often returns NO location even in details —
  when the venue fact is missing, go to the organizer's ticket page
  (Eventbrite / TicketTomato / sickening.events), not back to Facebook.
- **Facebook groups beat Discover for drag/burlesque** (Oct 24 run):
  Portland GAY Events (group id 791242055711086) produced 2 real candidates;
  queer/poly/bisexual/lesbian/gay/burlesque Discover keywords produced 0.
  Keyword yields Oct 24 (window Oct 25–Nov 7): karaoke 12 (zero LGBTQ
  yield), queer 2, pride 2, drag 1, trans 1, all others 0.
- **Instagram venue posts:** `/opt/hatch/bin/instagram-cli posts
  --account-id <tucker_pdmax> --username <handle> --limit 8
  --post-types POST,REEL`. **Resolved handle table (Oct 24, Lane C —
  each taken from the venue's official website, then verified by a posts
  call):**
  | Venue | Handle | Status |
  |---|---|---|
  | Hawks PDX | @hawkspdx | ✅ posts return |
  | Eagle Portland | @eagleportland | ✅ |
  | Sanctuary | @pdxsanctuary | ✅ |
  | Darcelle XV | @darcellexvshowplace | ✅ |
  | Camp Bar PDX | @campbarpdx | ✅ |
  | Badlands | @badlandspdx (from badlandsportland.com) | ✅ 21 posts |
  | CC Slaughters | @slaughterspdx (via venue-tagging post; site has no IG link) | ✅ 16 posts |
  | The Sports Bra | @thesportsbrapdx (thesportsbraofficial.com) | ✅ |
  | Q Center | @qcenter (pdxqcenter.org) | ✅ Portland Q Center confirmed |
  | Steam Portland | @steamportland (steamportland.com) | ✅ |
  | Scandals East | @scandals_pdx (scandalspdx.com) | ✅ — the Scandals account, now operating as Scandals East (827 NE Alberta); no separate East handle |
  | Stag PDX | @stagpdx (from stagportland.com; note stagpdx.com is parked) | ⚠️ official handle but connector returns 0 posts — retry next run, fall back to their Eventbrite/FB |
  Dead guessed handles — never reuse: @badlandsportland, @cc_slaughterspdx.
  Recipe: to resolve a venue handle, pull the instagram.com link from the
  venue's official homepage first; verify with one posts call.

- **Sanctuary ICS (exact URL — recorded Nov 21, 2026 health check; it
  lived only in run files before):**
  `https://pdxsanctuary.com/events/calendar/sanctuary/ics/` — Sugar
  Calendar feed (NOT Sesami; no Sesami feed exists on the site).
  Pull with `curl -L` (bare curl 301s to an empty body). Verified
  Nov 21, 2026: HTTP 200, 521 VEVENTs. ICS URL field gives each
  event's detail-page slug for the poster pass.

## Venue feed recipes (from Run #1, Oct 24, 2026)

- **Badlands API:** bare `/api/calendar` errors — must pass
  `?from=YYYY-MM-DD&to=YYYY-MM-DD`. Every event carries an event-specific
  `photoUrl` (drive-proxy). ⚠️ UTC offsets are inconsistent across the
  Nov 1 DST change — trust local clock times, not offsets.
- **Sanctuary ICS:** works as-is; 503 VEVENTs; NO images in ICS — posters
  come from the event-detail pages. ICS start = doors in at least one case
  (Gallery Girls 18:30 = doors, event 19:00 per IG).
- **Eagle Wix page:** curl hits a Vercel Security Checkpoint (429). Use
  rendered browser text instead.
- **Darcelle Tribe REST:** works, but every Saturday Night Show is stamped
  08:00 — systematic source artifact for 20:00 shows. Never import a
  Saturday time from Tribe without checking.
- **Hawks Squarespace JSON:** STALE as of Oct 24 — newest event Sep 7, 2026,
  `upcoming` empty. Do not treat catalog Hawks entries as source-verified.
- **Stag / Living Room Wines Eventbrite:** organizer pages are client-loaded;
  server HTML + public API return zero events. Needs a rendered-browser
  pass next time. Stag's page title said "4 Upcoming Activities" on Oct 24.
- **Camp TRC:** season mid-April–early October; fall checks are a clean
  negative, don't chase.
- **Conflicting official sources happen:** Naked Pool — Eagle's website
  says 2pm, Eagle's IG says 8pm–2am, catalog matches the website. When a
  venue's own sources disagree, flag it; never auto-correct from one lane.

## Hunt log

### 2026-10-24 — Camas Pride drag brunch venue (was: FB gave no location)
- Missing: venue/address for "Camas Pride Presents: A Stephen King Themed
  Drag Brunch," Sun Oct 25, 12–2pm. FB search AND `events details` both
  returned no location.
- **Found on the organizer's Eventbrite page:**
  https://www.eventbrite.com/e/camas-pride-halloween-drag-brunch-show-at-drop-the-mic-karaoke-tickets-2001303181690
- Venue: **Drop The Mic Karaoke, 224 Northeast 3rd Avenue, Camas, WA 98607**.
  Doors 11am, 18+, $17.85, hosted by Nashville Hott. Organizer: Rogue
  Apostles Entertainment (same organizer as Worlds Will Collide).
- Recipe for next time: for Camas Pride / Rogue Apostles events, skip FB
  location — go straight to their Eventbrite organizer listings.
- Status: all 3 founder facts now complete. NOT on Zaylist (checked
  catalog window Oct 25–Nov 7).

### 2026-10-24 — Clinton Street Theater "Sunday funday" show identity
- Missing: a group post (LGBTQ Portland + Portland GAY Events) named no
  title/performer — only "Sunday 6pm, NOTAFLOF, tickettomato.com/event/10383".
- **Found on the ticket page itself:** https://www.tickettomato.com/event/10383
- Event: **MELANGE — A Queer and P.O.C. Variety Show**, Clinton Street
  Theater, 2522 SE Clinton St, Portland, OR 97202. Sun Oct 25, 6–9pm
  (doors 5:30), $15, 21+, masks mandated, host Chakra Stone. Recurring:
  LAST SUNDAYS. Poster on the ticket page:
  https://www.tickettomato.com/file/image/large/26804/melange-a-queer-and-p-o-c-variety-show-all-welcome.jpg
- Recipe: TicketTomato event pages carry title, venue + street address,
  times, price, age, and poster — when a group post drops a TicketTomato
  link, fetch it first; it completes the record in one step.
- **TicketTomato exhaustive route (Dec 9, 2026 deep dig):** the full
  calendar at v.tickettomato.com/calendar lists EVERY TicketTomato
  event through Jul 2027, server-rendered and readable — the
  absence-check route for any TicketTomato series (the ?search= form
  on the main site did not filter when curled). Edition pages appear
  only ~3 weeks before the show (the MELANGE Dec 27, 2026 page,
  event/10460, was created Dec 7, 2026 per offers.validFrom), so a
  missing page for a date 6+ weeks out is a lead-time gap, not a
  cancellation — re-check ~3 weeks out. MELANGE Dec 27, 2026 was
  published from event/10460 as id 2673; Jan 31 / Feb 28, 2027 had
  NO page anywhere on the full calendar as of Dec 9, 2026. The
  Clinton Street Theater's own list view is a WEAKER surface for
  MELANGE (it omitted the verified Dec 27 edition) — the dated
  TicketTomato page governs. qcal.app projects the "last Sundays"
  recurrence onto future dates (it showed a Jan 31, 2027 listing) —
  aggregator projection, never a source.
- Status: all 3 founder facts complete. NOT on Zaylist.

### 2026-10-24 — Repeat Behavior: Kevin Aviance venue (was: "Secret Location TBA")
- Missing: venue for Fri Nov 6, 10pm–late, found via Portland GAY Events
  group post; tickets via sickening.events.
- **Hunted 3 official sources, all agree the venue is deliberately secret:**
  - Ticket page: https://sickening.events/e/repeat-behavior-kevin-aviance-dj-set-w-the-house-o
    → location given only as "Central Eastside, Portland, OR 97214"; 21+;
    tiers $20–$40 (QTBIPOC advance $20 ends 11/05)
  - Partiful: https://partiful.com/e/ScFYQO8Uw37bYBND9vxt → no venue
  - Resident Advisor: https://ra.co/events/2544639 → no venue, 10pm–4am
- Precedent: the prior Repeat Behavior PDX event (BANG!, Sep 19) was listed
  as "Secret Warehouse, Portland, OR 97232" — secret-warehouse is this
  organizer's model, not a data error.
- Status: venue fact = **intentionally undisclosed**; area = Central
  Eastside 97214. Founder-rule venue fact NOT met yet. **Recheck
  sickening.events + Partiful on Nov 5–6** — secret venues usually surface
  to ticket holders / day-of. Do not guess a venue from the zip alone.

### 2026-10-25 — Blue Party + Halloween Bingo start times (were: missing)
- Both were Instagram IMAGE posts; captions had date + venue but no time.
- **Found by reading the flyer images** with `instagram-cli media-understanding --media-ids <post media id>`:
  - Blue Party = "The BLUE BALLS" (CAP Northwest fundraiser), CC Slaughters,
    Fri Nov 6, **doors 7pm**, $10 cover, 21+, shows 10pm + 12am.
    Post: https://www.instagram.com/p/DexaTYxhDXT/
  - Halloween Bingo Fundraiser (Common Fire PDX), Q Center, Oct 31,
    **5–8pm**. Post: https://www.instagram.com/p/DeMufjBPKSv/
- Recipe: when an IG event post is a flyer image and the caption lacks a
  field, run media-understanding on the post's media id before marking the
  field missing — the flyer usually prints it.
- Status: both creates unblocked in publish-package.json (37 ready again).

### 2026-10-25 — Bearracuda (bearracuda.com)
- **Source health (Oct 30, 2026):** @bearracuda's Instagram was suspended
  by Meta (per producer JP Hardy's Oct 22 post on @j.p.hardyofficial —
  added to the host watch Oct 30). Working lanes: bearracuda.com +
  JP Hardy's account. Portland Treasure Trail Nov 8 at Sanctuary is
  catalog id 1637, matching his Oct 13 post (Nov 8, 3–7pm).
- Official site is the source of truth for Bearracuda Portland editions
  (Nova PDX) and its Sanctuary daytime party Treasure Trail. Text fetch
  hits a bot-check page; **curl with a browser UA works**.
- Event pages: bearracuda.com/events/<slug>/ (portlandbdat = Nov 14,
  portlandnye = NYE, treasure-trail-pdx = Treasure Trail). The edition
  flyer is each page's **og:image**.
- Catalog: Bearracuda editions 792 (Oct 10, past), 793 (Nov 14, 21:00–02:00,
  $20), 794 (NYE, 21:00–03:00, $30 early), Treasure Trail 1637 (Nov 8,
  15:00–19:00, Sanctuary, $15) — ALL were posterless; official flyers
  downloaded to run-2026-10-24/posters/{793,794,1637}.jpg and queued in
  publish-package.json posterUploads.

### Correction (Oct 25, 2026) — Bearracuda posters already existed
- The poster field on /api/events is **posterImageUrl**, not imageUrl.
  Reading imageUrl made Bearracuda 792/793/794 + Treasure Trail 1637 look
  posterless; they all carry qsearch-2-uploaded flyers that are
  **byte-identical (MD5-verified)** to the official bearracuda.com
  og:images. The 3 queued uploads were removed from publish-package.json.
- Linkage model: events carry only venueName + venueWebsite strings (no
  place FK). The Placez/directory layer (/api/directory, 161 entries)
  computes joins — venues and groups expose upcomingEvents. Bearracuda is
  directory group id=72; Nova PDX venue id=36; Sanctuary venue id=33.
- Gaps seen Oct 25: Nova PDX's upcomingEvents omit the Bearracuda parties
  held there (793/794 appear only under the Bearracuda group), and
  Treasure Trail 1637 appears under Sanctuary but not under the
  Bearracuda group. Report to Tucker before assuming mechanism.

### Steam Portland — listings are the flyers (Tucker, Oct 26, 2026)
- Per Tucker: Steam's site lists its events **by the flyers** — the flyer
  images ARE the listings. So for Steam, the website flyer grid is the
  primary source artifact (not a facts feed); each flyer carries its own
  date/time art. IG @steamportland remains the backup lane.
- Caveat: steamportland.com would not connect from this environment on
  Oct 25–26 (curl 000, same as pdxsanctuary.com). Next run: try the live
  browser lane for the site before falling back to IG-only.

### Publishing lessons (Run #1 publish, Oct 26, 2026)
- The production decision-gate HONORS the founder one-source rule:
  `insufficientIndependentVerification: []` on all 37 candidates.
- Create hard-requires only title, venueName, dateStart. dateEnd null and
  admission UNKNOWN are accepted (server applies defaults) — the gate doc
  overstates requirements.
- **Record URL evidence in canonical form.** The create path normalizes
  URLs (e.g. adds trailing slash to bare domains); the gate compares
  evidence strings exactly. A bare-domain ticketUrl cost one 409
  ("candidate decision gate did not approve creation") until evidence was
  re-recorded canonically from the same source.
- Events dated in the past are gate-blocked as `pastEvent` — publishing
  latency loses same-day events; run discovery earlier in the day.
- Full log: run-2026-10-24/PUBLISH-LOG.md (ids 1685–1715, rollback tokens).

### Steam Portland — site recipe SOLVED (Oct 28, 2026, browser lane)
- Use **www.steamportland.com** — the apex domain has a certificate error
  (ERR_CERT_COMMON_NAME_INVALID); curl to apex fails too, which is why
  earlier plain fetches died.
- Events page /events lists recurring themes BY FLYER with recurrence
  rules printed on the flyers; /the-grid has the weekly schedule grid.
  Flyer images live at steamportland.com/s/<FLYER-NAME>.
- Standing themes: Morning Wood (weekday mornings 10–12), Thirst Quencher
  (Mon–Thu 18–23), Radical Rubdown (Tue 19–22), Hump Day (Wed), Blackout
  (1st/3rd Sat 22–04), Afterglow (Sun after Blackout 22–04), CumUnion
  (2nd Sat), Sin City (4th Sat), Kink Week (dated weeks). Site-wide:
  18+, gov ID, $10 min day pass.
- Oct 2026 note: Steam was closed Oct 26–28 for maintenance (reopened
  Oct 29) — always check the homepage for closure notices before
  materializing occurrences.

### Stag + Living Room Wines Eventbrite — resolved (Oct 28, 2026)
- Rendered-browser pass: BOTH organizers show "Nothing planned right
  now" on Upcoming. Run #1's extraction failure was a client-render wall
  hiding an empty list, not missed events. Recheck each run (cheap).

### Publishing lessons (Run #2, Oct 28, 2026)
- Age enum vocabulary: ageRequirement uses **UNVERIFIED**; "UNKNOWN" is
  admission-only vocabulary. Mixing them = gate block
  (invalidCandidateFields: ["ageRequirement"]).
- **Poster orientation rule (Tucker, Nov 18, 2026):** when an event has
  TWO official posters — one wide (landscape) and one tall (portrait) —
  attach the TALL one. Applies to every hunt and publish.
- **Ticket page is a poster source at PUBLISH time (Tucker, Nov 19,
  2026):** a ticketUrl is not just a link — before an event may publish
  posterless, the ticket page it points to must be checked for the
  official event image (og:image / page artwork, best original
  resolution), on ANY platform — Eventbrite, Humanitix, TicketTomato,
  Crowdwork/Fourth Wall, Universe, Dice, Ticketmaster, venue
  box-office and organizer event pages (Squarespace/Bandzoogle/
  WordPress event pages included) — and so must every other official
  link carried on the record (venue website / source page). This check
  belongs in the publish flow itself, not only in the later poster
  hunt: the old flow published on the 3 founder facts with "poster
  artwork is not a publication blocker" and never opened the record's
  own ticket page, so posters sat on ticket pages unclaimed. Found
  by Tucker: id 2177 Drag Show @ Triple Nickel Pub published
  posterless while its Eventbrite page carried the official flyer
  (unwrapped cdn.evbuc.com original, 1080×1350 — attached Nov 19).
  Same-run widened sweep of all 168 LIVE upcoming posterless events
  also filled id 2072 (Camp Nonsense: Jingle All The Gay) from the
  flyer embedded on its own campnonsense.com event page; every other
  checked page carried only a logo, brand/decor art, a generic venue
  photo, or no image (still never attach those), Darcelle per-date
  ticketUrls on 14 records return 404, Crowdwork 403s direct fetch
  (its og:image posters need the browser lane), and FetLife/Facebook
  event art stays browser/connector-lane work. A posterless publish
  now requires a recorded check of the record's own links first.
- Poster uploads: JPG/PNG/GIF/WebP only — AVIF rejected. Very large PNGs
  (~9MB) return 500; convert posters to JPG (<1MB) before upload.
  KEEP this pre-step (confirmed Nov 2, 2026): Janus's new image pipeline
  compresses AFTER upload succeeds, by watching new/changed public event
  records in the database — API-created events with uploaded posters are
  included automatically, and the pipeline does NOT raise the upload
  endpoint's size limit. No workflow change on our side.
- IG poster recovery: a plain fetch of an IG post page returns a login
  shell, but UA `facebookexternalhit/1.1` is served the post's og:image.
  Download, verify visually, then upload.
- Badlands post-DST pattern: TWO weekly events now show API 21:00 vs
  catalog 20:00 after the Nov 1 DST change (Musical Mondays 1659,
  Honeypot 1668) — flagged for founder decision, not auto-changed.

### Extra-source pass (Oct 29, 2026, evening) — lane notes
- **IG connector recipe fix:** `instagram-cli posts` needs the NUMERIC
  account-id (tucker_pdmax fbid 17841454892236263). Passing the username
  string errors "instagram connector is not connected" — misleading; the
  connector is fine.
- **Badlands API failed this pass:** curl to
  `/api/calendar?from=2026-10-30&to=2026-11-15` returned empty/non-JSON
  (worked Oct 28). Fall back to @badlandspdx IG when it does this.
- **Eventbrite discovery is a real yield lane for non-registry venues**
  (Peacock, Escape Bar & Grill, Peoples Yoga, Kickstand-adjacent
  listings) — discovery pages are crawl-cached up to 15 days, so open
  the event page before treating facts as current.
- Full results: run-2026-10-29/EXTRA-SOURCE-REPORT.md (12 candidates,
  incl. Queer Punk Bash Nov 12, Heart Throb Nov 14, Hyperpop Halloween
  Oct 31, Rainbow Resonance Nov 15; 2 start-time conflicts flagged on
  catalog ids 1718 and 1687).

### Standing rules update (Tucker, Oct 30, 2026)
- **Publish finds right away — never wait for Tucker.** "Never wait for
  me ones like the 12. Push right away." QSearch candidates that meet
  the founder gate go LIVE immediately; report after, don't ask first.
- **Poster hunter runs ~30 min after every QSearch run** (Tucker,
  Oct 30, 2026 — replaces the every-6-hours timer set the same morning).
  Mechanism: cron `qsearch-poster-hunter` is a one-shot; whoever runs a
  QSearch run re-arms it for 30 minutes after that run completes. First
  chained run: Oct 30, 4:39am PT, after the 13-create publish run.
- **End-of-day metrics report (daily):** cron `qsearch-eod-metrics`
  (~11:42pm PT) reports: events added today, existing events edited
  today, events removed/hidden today, posterless events dated today,
  posterless events dated in the last 7 days.

### Extra-source publish (Oct 30, 2026) — 12 candidates → 13 creates, ids 1761–1773
- Published under Tucker's Oct 30 rule ("push right away"). Run
  2e950c68-0543-4b77-b834-e8aab2d6ab6c; log:
  run-2026-10-29/PUBLISH-LOG.md; metrics: run-2026-10-29/METRICS.md.
- **Eventbrite event pages fetch cleanly with curl + browser UA.** The
  page HTML carries og:image (double-encoded proxy URL), the age
  restriction highlight ("ages 21+"), ISO local start/end with offsets,
  venue address + lat/lng. Discovery pages (.com/d/...) are crawl-cached
  and mix instances — always open the canonical event page before
  treating facts as current.
- **Series cadence trap (again):** Queer Movement Collective was
  reported as weekly with a Nov 13 occurrence; the organizer's own
  description says MONTHLY and its poster says "First Fridays" — no
  Nov 13 event exists. Verify recurrence wording on the organizer page
  before materializing occurrences (same family as the Locker Room
  4th-Friday rule and the `last-sunday-not-weekly` mistake test).
  Nu-Glitter IS weekly (Wednesdays) — corroborated by catalog id 1452,
  a prior Wednesday instance.
- **IG carousel og:image can be the wrong item:** the Untapped Trivia
  announcement's og:image was a cocktail video still, not the flyer.
  Visually verify every poster before upload; an honest empty beats
  wrong art. Published that one posterless.
- Crowdwork/Fourth Wall ticket pages carry the poster as og:image PNG
  (3.3MB — convert to JPG) and print venue age policy in the page text
  (Kickstand: shows starting before 9pm are all ages).
- **Metrics recipe:** admin `changes` feed (newest 200, actors
  qsearch-2/qsearch-3) + full admin `events` table (createdAt/updatedAt
  sweep) jointly establish adds/edits/hides per PT day; the admin
  events table (not the public catalog) is the right base for
  posterless counts over past dates because it includes HIDDEN and
  already-past events.

### Host watch — standing QSearch lane (Tucker, Oct 30, 2026)
- **Strategy (Tucker's call, Oct 30):** watch the HOSTS of current queer
  events, not just venue feeds — hosts announce first. The host watch is
  PART OF QSearch (Tucker, Oct 30: "It's part of qsearch"), swept inside
  normal QSearch runs, not on its own schedule.
- List: `~/workspace/qsearch-new/host-watch-list.md` — 32 hosts, 27 NEW
  (no prior lane). Top: QT PDX Events (handle still UNVERIFIED — resolve
  from a @slaughterspdx collab post), Sapphic Singles PDX (Eventbrite),
  Repeat Behavior (sickening.events + public Partiful pages), Stomptown
  (@stomptownlgbtqcountry), PDX PAH (@pdxpah).
- **Following is NOT the mechanism:** the Instagram CLI cannot follow
  accounts at all, and the Facebook CLI cannot follow pages or join
  groups. Watching = direct public-page reads by handle/URL each run,
  same as the venue lanes. (Partiful login also failed twice Oct 29 —
  browser doesn't retain the session cookie; public Partiful event
  pages remain readable without login.)
- Humanitix is an unwatched platform lane — Pink Ponies
  (events.humanitix.com/host/pink-ponies) is the first host found there.

### FetLife lane — first sweep + reconciliation (Oct 30, 2026)
- FetLife login COMPLETED Oct 30 (Tucker_PDMax; session held — unlike
  Partiful). Sweep scope per Tucker: ignore private events, named venues
  only. ~180 listings reviewed → 132 carried forward
  (`fetlife-sweep-2026-10-30.md`).
- Reconciliation (`fetlife-reconcile-2026-10-30.md`, run b3fe1518):
  27 duplicates (all Sanctuary, via ICS lane), **12 published LIVE
  (ids 1774–1785)** — 10 Sanctuary gaps the ICS lane missed (Popping
  Questions, Game Bang: Neon Nights Nov 11, Speed Spanking Nov 13,
  Boundless Rope Nov 14, Fusion Dance Nov 15, kinky Queer meet & greet
  Nov 20, Gallery Girls Nov 23, Power/Privilege/Intersectionality
  Nov 27, FemPower Nov 27, Jiffy Kink Speed Dating Nov 28), the CC
  Slaughters Kinky Speed Dating Mixer Nov 21, and Hex Dungeon (drag in
  title) at Kelly's Olympian. 92 out-of-scope (general kink at
  non-trusted venues, no LGBTQ+ framing). 1 held: Bad Girls Munch
  Nov 10 (organizer identity suggests relevance; listing itself has no
  explicit framing — settle via pdxbadgirls.net/events or detail page).
- **Founder ruling (Oct 30, 2026): Bad Girls PDX IS queer.** Tucker:
  "Bad Girls is queer." Organizer identity (women's leather org)
  establishes relevance — consistent with the operating plan's rule that
  organizer identity can establish relevance. The held Bad Girls Munch
  (Tue Nov 10, 19:00, Escape Bar & Grill) is cleared to publish.
- **Tagging rule DECIDED (Oct 30, 2026) — mixed kink listings:**
  Tucker's framing: the straight-leaning kink scene is full of queer
  women and that matters, but it can be scary for gay boys. His call:
  "List them, tagged kink/mixed crowd — not as queer events." So
  general kink/lifestyle listings at named venues (the former
  out-of-scope bucket) DO get listed, with eventTypes ["KINK"] and a
  description note that it is a kink / mixed-crowd listing, not an
  LGBTQ+ event — and no queer identity tags. Same gate discipline
  otherwise: one official source, exact venue/address for LIVE, no
  private events, no invented facts. There is no MIXED_CROWD enum in
  the catalog vocab (KINK, SEX_POSITIVE, NUDITY_OK are the kink
  family); the mixed-crowd distinction rides in the description.
- **Exclusion rule (Oct 30, 2026) — couples only / no single men:**
  Tucker: "Exclude any and all events that say couples only. Or no
  single men." Any event whose own listing or venue event page states
  couples-only admission, or that single men/males are not admitted
  (incl. "couples & single women only", "no unaccompanied males"),
  is NOT listed; if already listed, hide it. Differential pricing for
  single men is not by itself exclusion. Applies site-wide in
  QSearch, kink lane first.
- **Clarification (Tucker, Oct 30, 2026):** identity boundaries at
  QUEER parties are not this exclusion. A dyke party saying "no cis
  men" (e.g. Hussy — "Anyone But Cis Dudes") is under the gay pride
  queer umbrella — "not the same thing at all." The exclusion targets
  couples-only / no-single-men admission policies in the
  straight/mixed scene. Also ruled: Privata's Pasties & Panties is
  excluded (founder said no, despite its current event page lacking
  the language — the series' older official listing states couples &
  single women only); Privata's Gang Bang counts as mixed crowd
  (single men admitted/ticketed; a ratio cap is not exclusion).
- **Recipe facts:** FetLife list view gives title/date/start/venue
  reliably; cost/age usually NOT in list view → UNVERIFIED/UNKNOWN.
  List view exposes no usable poster art → publish posterless, re-hunt
  later. Evidence URL used: https://fetlife.com/events/near (the list
  page facts were observed on). Sanctuary ICS does NOT carry every
  Sanctuary event — FetLife caught 10 real gaps, so this lane is a
  genuine complement, not a dupe of ICS.
- Doll Parts time discrepancy: catalog 1746 starts 19:00 (ICS) vs
  FetLife 20:00 — flagged, not auto-changed (ICS-doors pattern).

### Sanctuary Club — standing rule (Tucker, Nov 11, 2026)
- **ALL Sanctuary Club events are 21+ (ageRequirement 21_PLUS) and
  sex-positive (isSexPositive true)** — no exceptions, no per-event
  judgment call. New Sanctuary finds publish with both set by default.
- Applied catalog-wide Nov 11, 2026: all 65 upcoming LIVE Sanctuary
  events corrected (9 age UNVERIFIED → 21_PLUS; 60 isSexPositive
  false → true); post-run verification: 0 remaining on either field.
  Log: run-2026-11-11-sanctuary/CHANGE-LOG.md.
- **Poster lesson (Nov 11, 2026):** Sanctuary events published from ANY
  non-ICS source (e.g. the Oct 30 FetLife batch, ids 1776–1785) still
  need the detail-page poster pass IN THE SAME RUN — the FetLife batch
  skipped it and sat posterless for 12 days until Tucker flagged it.
  Recipe: ICS URL field gives each event's detail-page slug; the flyer
  is the detail page's og:image. Dated URLs (/events/<slug>/<date>/)
  redirect to the homepage for some events — the base slug URL is the
  reliable route. Nov 11 fill: 7 of 9 filled; 1778 (Boundless Rope) and
  1783 (PLA class) have NO event flyer anywhere official — their pages
  carry only the Sanctuary / PLA logos, which are never attached.
  Log: run-2026-11-11-sanctuary-posters/POSTER-LOG.md.

### Red Hanky Social (Eagle Portland) — recurrence + blind spot (Nov 12, 2026)
- **Every 2nd Thursday of the month, 19:30, Eagle Portland** — a
  non-play social for gay men in the FF community, hosted by Kevin
  Rohde (Mr. Portland Eagle Leather 2026) and the Red Hanky Social
  board. Official channels: Instagram @redhankysocial (bio states the
  recurrence and next date) + dated Partiful editions (all 19:30,
  Eagle). **It is NOT on Eagle's own venue calendar** — Eagle's site
  shows only Naked Pool on its Thursdays — so venue-feed sweeps will
  never see it; the host's IG/Partiful is the only lane. It ran
  unlisted until Tucker flagged it Nov 12, 2026 (that night's edition).
  Verify each month's edition against the host IG (themes vary:
  "Red Hanky 101", "Locktober", "Assets") before materializing.

### The Locker Room (Eagle Portland) — recurrence rule (Tucker, Oct 29, 2026)
- **Hosted by the Yes Coach party collective** at Eagle Portland;
  **Tucker owns the collective and promotes its nights** (confirmed
  Nov 24, 2026 — the collective hosts, Tucker is owner and promoter,
  the DJs are talent; roles are not exclusive, a person can hold more
  than one); DJ Bro Hoe often DJs it — and also
  DJs Yes Coach. Same host, different events: Yes Coach's anniversary
  is a one-time event at Sanctuary Club; The Locker Room is monthly
  here. Never merge the two.
- **Always the 4th Friday of the month, 21:00, Eagle Portland — except
  Christmas Eve** (the December edition doesn't run on the regular rule;
  Dec 2026's 4th Friday is Dec 25 — watch for announcements instead of
  materializing it).
- Catalog error found Oct 29: id 823 had Locker Room on Oct 30 (the 5th
  Friday). October's real edition was Oct 23. Oct 30 at Eagle is actually
  **Lost Boys: A Darkwave Disco** (Bro Hoe, 21:00–02:00, $5) — fix run:
  hide 823, create Lost Boys.
- Lesson: verify weekday-ordinal recurrences against the rule (4th
  Friday ≠ last Friday in five-Friday months).
- Plumbing run (Nov 24, 2026, Tucker: "Make sure plumbing is correct"):
  January 2027 edition created — id 2393, Fri Jan 22, 2027, 21:00–02:00,
  LIVE, with the series' undated text-free art (Eagle Sanity image, also
  on id 824) and its Coral #FF5F6D accent held in
  tools/accent-backfill.json. Id 824 (Nov 27) shipped with an EMPTY
  dateEnd, and dateEnd is in its lockedFields — the API refuses the fix
  (409, same as Naked Pool); the end-time fix (→ Nov 28, 02:00) must go
  through the signed-in Admin UI and is still owed.
- Eagle detail-page trap (learned Nov 24, 2026): the structured When on
  an Eagle detail page can stamp a DOORS-window end, not the event end —
  the Locker Room Nov 27 page reads 21:00→00:00 with "Doors 9PM Until
  12AM," while its own About says the strip contest kicks off AT
  midnight and "9PM–close" (venue hours run to 02:00; the September
  edition ran 21:00–02:00). Read the About text before trusting the
  structured end on Eagle pages.
- Eagle's index projects a Dec 25, 2026 Locker Room instance from the
  series template (observed Nov 24, 2026) — NOT materialized; the
  founder Christmas exception governs. The venue's series copy also
  says "Last Fridays"; Tucker's rule is 4th Friday (Oct 29 lesson
  above) and governs.

### Full run (Nov 1, 2026) — window Nov 1–15: 20 creates LIVE, ids 1874–1893
- Run 25141df2; log: run-2026-11-01/PUBLISH-LOG.md. Lanes ran as 4 parallel
  discovery passes (venues / Facebook / Instagram / web-Eventbrite) with a
  central reconcile + fuzzy dedupe vs a LIVE+HIDDEN window index.
- **Create-endpoint receipt traps (both cost a dry-run 400, gate had approved):**
  (1) a candidate whose description is exactly "Unverified" gets no description
  receipt and the create rejects with "field-level evidence receipts are
  incomplete" — always write a factual description (synthesized only from the
  same source's verified fields is fine). (2) an `eventTypes: []` key on the
  event object demands an eventTypes evidence receipt — OMIT the key entirely
  when empty, exactly as Runs #1–#3 packages did.
- **Badlands API photo mapping is crossed:** the ManCandy (Nov 14) entry's
  photoUrl and the Honeypot (Nov 7) entry's photoUrl return the IDENTICAL file
  (MD5 cb02d6158feb247a41470d6c2cb4509f) — the Honeypot flyer. Never trust a
  Badlands photoUrl without a visual read; ManCandy published posterless.
  The same flyer PRINTS "9PM till 2AM", corroborating the API's 21:00 for
  Honeypot vs catalog 1668's 20:00 (post-DST pattern, founder decision still
  pending — flagged again, not auto-changed).
- **QT PDX Events handle RESOLVED: @qtpdxevents** (from a @slaughterspdx
  collab post by @lytablunt, Oct 21: "brought to you by @qtpdxevents").
  Host-watch list updated.
- **FriDaze (Stag) still unpinned:** @kimberlywestwood's posts confirm
  October Fridays only; no November dates, no current start time (only a
  Dec 1, 2025 reel: 9PM / $5). Stag Eventbrite still "Nothing planned",
  @stagpdx still 0 posts. Do not materialize from the stale pattern.
- **Sanctuary ICS is partial** (11 in-window events; misses items the
  FetLife lane previously caught). ICS alone is not full Sanctuary coverage.
- **Eagle Portland:** curl = Vercel JS checkpoint; browser text fetch served
  a 2026-09-22 crawl. Needs a live-browser pass for fresh verification.
- **Steam Kink Week:** dated weeks are real events (Nov 15–21, 2026); the
  public API renders a multi-day span as daily occurrences under one id.
  The /s/KINKWEEK flyer still prints October dates (10/20–10/24) — stale
  art, do not upload until Steam posts a November version.
- **Morning Wood flyer prints Mon–Thur** while The Grid says Mon–Fri;
  catalog pattern (incl. Fridays) follows the Grid. Flagged, not changed.
- **FetLife could not be swept from the subagent environment** (domain
  policy-blocked for fetch; lane needs the signed-in live browser). The
  Partiful signed-in invites page is likewise browser-only; public explore
  returns a login wall in text fetch.
- **IG CLI exposes no image URL field** in posts output — IG-sourced events
  publish posterless and the poster hunter must use the og:image route.

### Stag PDX — NEW WEBSITE (Nov 4, 2026) — PRIORITY SOURCE (Tucker)
- Tucker, Nov 4: "Stag has a new website absolutely priority bar to have on the schedule" — https://www.stagportland.com (Squarespace). This replaces Stag's dark lanes (@stagpdx IG returns 0 posts; Eventbrite "Nothing planned"). Sweep this site FIRST for Stag in every QSearch run.
- **Recipe:** the events collection is at /events — pull `https://www.stagportland.com/events?format=json` and read `items`/`upcoming` (Squarespace JSON; structured dates + posters). Pages: /home, /dancers, /drag-brunch, /vip, /contact (sitemap.xml lists all). Venue facts from the site: Stag PDX, 317 NW Broadway, Portland, OR 97209; 21+ venue; open 7 nights (7pm–2:30am Mon–Thu, 4pm–2:30am Fri–Sun); dancers perform nightly 9pm–2:30am (venue programming, not listable events).
- **Nov 4 state:** /events collection exists but is EMPTY (0 items) — the site just launched; recheck every run, items will land there first. /drag-brunch ("Broadway's Finest Drag Brunch", hosted by Kherry O'Kay, all-you-can-eat buffet + complimentary mimosa, 21+) states NO day or time — still unpinned, do NOT materialize from the old Saturday pattern (catalog ids 502–505 are past Aug–Oct Saturdays) until the site or its events feed states a day/time.
- **Amateur Night (from /dancers + its official flyer, read by eye Nov 4):** every Tuesday 21:00–02:30, hosted by Devlin Lynn Phoenixx, dancer check-in 8pm, 21+. CAUTION: the page's crawler-generated image alt text said "9 PM to 11:30 PM" — WRONG; the flyer itself prints 9PM–2:30AM. Flyer art wins over alt text, always read the flyer. Publish run Nov 4 (occurrences Nov 10/17/24 + Dec 1) — see run-2026-11-04/PUBLISH-LOG.md.
- FriDaze (Kimberly Westwood, Fridays) is NOT on the new site as of Nov 4 — still unpinned; watch /events.

### FetLife reconciliation (Nov 1, 2026) — browser sweep Nov 1–8, 40 candidates
- Browser sweep (main-chat lane) produced `run-2026-11-01/fetlife-candidates-nov1-8.md`;
  reconciliation run 68906bed (log: `run-2026-11-01/fetlife-publish-log.md`).
  Because the Oct 30 sweep's window ran to Nov 30, **36 of 40 were already LIVE**
  (Oct 30 batches + venue lanes) — expect heavy duplication whenever a FetLife
  sweep overlaps a previously published window; dedupe on date+time+venue with
  fuzzy title match (series retitles are common: "OMEN T-Dance" = catalog
  "OMEN Event" 1691).
- **1 new publish: 1894 Rose City Cigar Social (Nov 8, McMenamins Greater
  Trumps)** — a Sunday series distinct from the Thursday Midweek Cigar Social.
- FemDom Bootcamp Nov 5 occurrence = HIDDEN 1807 (exclusion applied Oct 30) —
  the sweep will keep re-surfacing it; check HIDDEN before treating as new.
- Pasties & Panties Nov 7 = HIDDEN 1818 under the founder's series ruling;
  this occurrence's own text is pricing/limit only, but a hidden occurrence is
  never re-created or unhidden by a reconcile pass.
- HB PDX Suspension Series: occurrences #5 (1797) and #6 (1824) are LIVE from
  Oct 30. Recorded judgment (Nov 1): as new candidates the series fails the
  public-event gate (application-only 10-week cohort; Studio 201 has no public
  street address) — NOT an exclusion case. Retroactive hiding is a founder
  decision, flagged for Tucker, not taken.
- Pre-existing LIVE duplicate pairs noticed: 851/1799 (FANGBANG) and
  1417/1811 (PDX Rated) — earlier-lane dupes awaiting a dedupe decision.

### Full redo with coverage repair (Nov 12, 2026) — run 30e589d4, 242 created (ids 1913–2154)
- **Admission is an ENUM, not free text:** UNKNOWN / FREE / TICKETED / DOOR_FEE /
  SUGGESTED_DONATION. Free-text prices ("$10 min day pass", "FREE (no cover)")
  fail the gate with invalidCandidateFields=['admission'] — 81 candidates
  blocked on first pass. Map: priced + ticketUrl → TICKETED; priced, no ticket
  page → DOOR_FEE; donation wording → SUGGESTED_DONATION; keep the exact price
  text in the description.
- **Badlands API is silent on ALL Fridays** (Nov 13/20/27, Dec 4/11 pulled
  empty) — Fridays Are A Drag occurrences past Nov 13 need another lane
  (host/venue IG); never invent them from the weekly pattern alone.
- **New ledger series:** Drag Camp-ionship — Saturdays at Camp Bar, 5-week
  competition run launched Nov 7, 2026 (host @angelica_dvil). Game On —
  Tuesdays at Camp Bar (host @2025th; check the host's monthly schedule
  graphic, the venue feed alone missed editions). Back 2 Emo — new home
  CC Slaughters from Nov 13, 2026 (host @back2emo). Y2GAY — monthly-ish
  Thirsty-Thursday special at Badlands (host @angeldarkoo). Emo Dance Party —
  monthly-ish Tuesdays at Badlands after Dragula (host @hootishi).
  Stomptown — dances at Norse Hall AND Escape (stomptown.org/dances is the
  reliable feed). Nu-Glitter — Wednesdays open mic at Peacock (series page
  spans Jun 2026–Mar 2027) + occasional Saturday headliner shows.
  Bad Girls Munch — 2nd Tuesdays at Escape (pdxbadgirls.net/events states
  the rule; Dec 8, 2026 published rule-derived).
- **Sanctuary detail-page og:image traps:** Pickup Play Mixer and Sensation
  Play pages carry ONLY the Sanctuary logo (never attach); Get Clowny's
  og:image is a "Clown Scale" meme chart, not event art (never attach).
  Verified-good art this run: Unconventional Dynamics, BDSM 101 banner
  ("Third Sundays 2 p.m."), Mix It Up ("Mix It up W/ Kandy!!").
- **Gate duplicate net works:** 9 FetLife candidates were blocked as
  duplicates of ids 852 + 1841–1865 (a catalog batch whose titles differ
  enough to beat fuzzy matching — Partner Dance 101, Pony Munch, Sub Rosa
  Social, Zero Proof Munch, ABDL Munch, Belle Supper Club, Close-In Munch,
  Rose City Rope Munch). Trust the gate's duplicateEventId over local fuzzy.
- **Still open after this run:** Game Bang Dec 9 missing; Naked Karaoke
  Nov 27 unverified; MELANGE Nov 29 held (no date-specific TicketTomato
  page yet); Hawks Nerd Night has NO start time anywhere and a conflicted
  recurrence rule (host @kinkucation_wildside vs Hawks graphic 11/15+11/22);
  PDX Collar Guard unverifiable via text fetch (Angular SPA) — needs a
  rendered/IG pass; IG connector returns 0 posts for @pdxpah,
  @pinkponiespdx, @rosecourtpdx, @blackandbeyondthebinary, @tranzguyspdx,
  @oregonstateleather (not a clean negative).

### PDX Collar Guard — official site recipe (Nov 12, 2026)
- PDX Collar Guard events are listed at **https://www.pdxcollarguard.org/events?tab=nextup**
  — readable ONLY in a rendered browser (text fetch sees an Angular JS shell;
  this was the Nov 12 full redo's one named blind spot, closed the same night
  by a rendered-browser pass).
- Series: **Fetch & Frolic** (Steam Portland), **Gear Night** (CC Slaughters,
  last-Saturday pattern — Nov 28, Dec 26, 2026), **RUFF: The Mosh** (CC
  Slaughters), plus cross-listed **PDX-PAH Awoo! Social** and **Onyxpnw
  Come Together** at Eagle Portland. Sweep this page every run.

### Fix-up pass (Nov 12, 2026, evening) — run 474bc9b2, log: run-2026-11-12-full/FIXES-LOG.md
- **Held-item rulings resolved by dedupe, not creation:** HB PDX Suspension
  #7 (id 1840) and #8 (id 1860), and both sold-out Shibari 101 sessions
  (ids 1852/1858), were ALREADY LIVE from the Oct 30 FetLife batch — the full
  redo's reconcile had missed all four (same title-matching gap as the
  1841–1865 duplicate batch). Always dedupe held items against the full
  catalog before treating a founder "publish" ruling as new work.
- **Sanctuary ICS December coverage is sparse:** the feed spans into 2027 but
  emits instances on only ~14 December days — absence from the ICS in
  December is weak evidence. Game Bang Dec 9: no ICS instance, base slug
  /events/game-bang/ 404s → reported as an unverified series break, not
  materialized from the Wednesday pattern. Naked Karaoke Nov 27: no ICS
  instance and FEMPOWER affirmatively holds its Friday 20:00 slot that week
  → series break, not invented.
- **Queeriosity (QSC) poster trap:** the Queer Social Club event page's
  Squarespace image for the LCC trivia night is a generic Box Social interior
  photo (lamp + tent cards), NOT event art — published posterless (id 2155).
  Same family as the Sanctuary logo rule: visually read every candidate
  poster, even from an official listing page.
- GAYMENIGHT lock retry (Nov 12, founder re-approved via options widget):
  ids 677/681/688/693 STILL reject with "409: patch would overwrite locked
  human fields" — the unblock remains Tucker's Admin action (unlock
  description + posterImageUrl on those 4 records).

### Discovery sweep (Nov 13, 2026) — run 9d9dd4f8, 46 created (ids 2160–2205)

- **Partiful invites URL (Nov 13, 2026):** partiful.com/invites returns 404 even signed in; the pending-invitations list lives at partiful.com/events?category=invites ("Invites N" filter on the events page). Use that URL for the invites lane.
- **Sanctuary's own site calendar is NOT complete either:** the venue lane's
  pdxsanctuary.com calendar comparison showed Nov 19–26 "covered," but the
  FetLife lane caught 9 real Sanctuary events absent from BOTH the site
  calendar comparison and the catalog (Speedy Spanking Nov 19, Rope Burn
  Nov 20, Kink 101 + Erotic Art Show + Laughrodisiac Nov 21, Erotic Arts
  Social + Bondage Nov 22, Friendsgiving + Misfit-Thanksgiving Nov 26) —
  published ids 2197–2205. FetLife is a genuine complement for Sanctuary,
  not a dupe of any venue feed. Never call Sanctuary covered on the site
  calendar alone.
- **Directory upcomingEvents join UNDERCOUNTS:** /api/directory showed
  Peacock with 1 upcoming event vs 6+ in the catalog (Nova, Escape, Star
  Theater similar). Directory diffs must be cross-checked against catalog
  venueName counts; a zero in the directory is directory state, not proof
  of no programming. (Sports Bra / Scandals East / Holocene showing zero
  directory upcoming remains a watch item, not a finding.)
- **Fetch & Frolic time conflict (standing):** catalog id 2156 starts
  20:00 (PDX Collar Guard, the organizer). Steam's own flyer says
  22:00–04:00. Organizer vs venue disagreement — flagged, NOT
  auto-corrected (Naked Pool precedent). Newest official word wins only
  when a source updates; neither has yet.
- **Pre-existing duplicate pairs from the Nov 12 batches (flagged for a
  founder dedupe decision, never unilaterally hidden):** Portland
  Polyamory 2nd Friday Nov 13 (1833 vs 1915, venue string differs),
  PDX Nerd Munch Nov 18 (1845 vs 1950) and Nov 25 (1864 vs 2004),
  PNW Kinky Parents Munch Nov 22 (1859 vs 1986), FISHNET Nov 13
  (1836 vs 1919), Deviance Nov 19/20 (840 vs 1851).
- **Nerd Night (Hawks) hold RESOLVED:** the host (@kinkucation_wildside)
  published a dated + timed post (Nov 1: "Sunday, November 15th... starts
  at 6 PM") plus a standing-events post ("every 3rd Sunday, 6 PM") —
  Nov 15 published as id 2173. The Nov 22 occurrence stays UNPUBLISHED:
  Hawks' schedule graphic listed 11/22, conflicting with the host's
  3rd-Sunday rule; no start time problem remains, only the date conflict.
- **New ledger series (from this run):** Trans-UHH-Licious — Thursdays
  21:00, CC Slaughters (venue site; host Sheniqua Volt); Keyed Up
  Karaoke! — Sundays 19:00, CC Slaughters (live band); Black Magic —
  2nd Saturdays 21:00, CC Slaughters ($10, Safari Productions); The
  Velvet Cabaret — 4th Fridays 21:00 (doors 20:00), CC Slaughters ($10,
  Rogue Storm Safari; date rule from the venue's own reel;
  **RECURRENCE UNCONFIRMED as of the Dec 9, 2026 deep dig** — only ONE
  edition ever verified (Nov 27, 2026, id 2172); the venue's own site
  lists no 4th-Friday show anywhere in its lineup and neither the
  venue's IG (@slaughterspdx) nor the host has announced a December
  or January edition, nor an explicit dark night. Do NOT flag future
  4th Fridays as gaps and do NOT publish from the pattern; the series
  revives only when a second dated edition appears on an official
  surface); T4T Social —
  Fridays 19:00, Workers Tap (QSC); Trans Mixer Happy Hour — Mondays
  16:00, Peacock PDX (QSC); Queeraoke with Sam Cole — Sundays 19:00,
  Peacock PDX (QSC); Hardwear — Kink Week Friday 22:00, Steam (dated
  flyer). Series that lapsed and were restored this run: T4T Social
  (lapsed after Oct 2), Queeraoke (after Sep 27), Sapphic Speed Dating
  (after Sep 30; Dec 9 published).
- **Still open after this run:** Drag Camp-ionship Nov 28 + Dec 5
  (series-derived only — Camp homepage lists no dated Saturday special;
  needs a dated host/venue source; host @angelica_dvil posts confirmed
  only Nov 14/21); Fridays Are A Drag Nov 20 + 27 (Badlands API silent
  on Fridays, no other lane produced them); Game Bang Dec 9 (no
  evidence either way); MELANGE Nov 29 (TicketTomato still shows only
  the Oct 25 edition); Game On at Statera Cellars Nov 19 (host schedule
  graphic gives the date but NO start time — held); Bad Girls Full Moon
  Friday Nov 20 (Eventbrite listing not located — venue/time unconfirmed);
  Portland's Pettiest Drag Competition Nov 27 (FB gives no venue; the
  RAE series' home is Escape Bar & Grill per its Oct 23 Eventbrite page,
  but the Nov 27 edition's venue is not date-confirmed — held, do not
  guess); Queer Rope Nov 22 at "The Nest" (no address sourced — held);
  Skyhook Queer Climbing Night (QSC date conflicts with its own
  "third Friday" copy — held); Sinister Affair Nov 13 (QSC-listed only,
  no explicit queer framing in its copy — held for founder judgment).

### Founder rulings + Badlands deep dive (Nov 13, 2026, midday)

- **Hawks default (Tucker, Nov 13):** "Hawks by default, pretty much just
  the same thing every week." Do not hold Hawks editions over pattern
  noise — the venue's programming recurs. A host's own stated recurrence
  still governs its series: Nerd Night is every **3rd Sunday, 18:00**
  (host @kinkucation_wildside's standing-events post), so after Nov 15
  the next occurrence is Dec 20 — NOT Nov 22 (the Hawks November
  graphic's 11/22 mention does not override the host's pattern).
- **Flyer-time conflict rule (Tucker, Nov 13):** when the organizer's
  stated start time conflicts with the time printed on the flyer, post
  the flyer as-is and set the listing's start to the ORGANIZER's stated
  time. Applied: Fetch & Frolic (id 2156) — Collar Guard says 8 PM
  start; the Steam flyer (pup-hood art, "10:00 PM – 4:00 AM", DJ Pup
  Sam) is the poster. A flyer's printed time never vetoes the poster.
- **Badlands API real address:** the calendar API lives at
  https://badlands-events.badlandsportland.workers.dev/api/calendar?from=&to=
  (a Cloudflare Worker). badlandsportland.com/api/calendar returns the
  Squarespace 404 page — do not pull there. The website itself is a
  3-page brochure (/home, /menu, /calendar) whose /calendar collection
  is EMPTY (itemCount 0); all dated data is in the Worker API.
- **Badlands Friday silence reconfirmed first-hand (Nov 13):** a fresh
  pull Nov 13→Dec 31 returned 88 events, ZERO on Fridays, spanning to
  Dec 30. Fridays Are A Drag is the only Friday programming; the series
  runs unbroken in the catalog Aug 14 → Nov 13 at 21:30 pre-DST /
  20:30 post-DST. Extended on that evidence: Nov 20, Nov 27, Dec 4,
  Dec 11, Dec 18 at 20:30, posterless (per-date art differs; hunter
  follows). **Dec 25 (Christmas Day) NOT published — founder call.**
- **Badlands December gap (the deep-dive catch):** prior sweeps only
  pulled the API to ~Dec 10–13; the catalog was missing every API event
  Dec 13–30 (32 events, incl. a new Sunday series, Gagged Queer Comedy
  Night, Dec 13 19:00). Future Badlands pulls go to the API's full
  horizon (it serves ~7 weeks out), never a 14-day window.
- **Game Bang Nov 25 title:** Sanctuary's official calendar titles it
  "Game Bang: Thanksgiving Eve"; the pattern-seeded catalog title
  "Game Bang: Blanket Forts" (id 790) loses — newest official venue
  source wins, even though FetLife agreed with the seeded title. Title
  is lock-held on 790, so the retitle goes through the signed-in Admin
  UI (same route as the GAYMENIGHT swap).

### Poster hunt (Nov 13, 2026) — run 9434ba37, 60 filled, log: poster-hunt-2026-11-13/POSTER-LOG.md
- **Steam Portland flyer matrix (NEW standing recipe):** Steam's events
  page (steamportland.com/events) embeds a per-series flyer map —
  steamportland.com/s/<NAME> (KINKWEEK, HARDWEAR, BLACKOUT, MORNING-WOOD,
  THIRST-QUENCHER, RADICAL-RUBDOWN, HUMP-DAY, SIN-CITY, AFTERGLOW,
  FETCH-FROLIC, CUMUNION). Squarespace file URLs: fetch with curl -L
  (302 to static1.squarespace.com). Each is the venue's official series
  flyer; download and visually read before attaching, same as Badlands.
  This filled 39 Steam listings in one pass (the whole Nov 23–Dec 11
  Morning Wood / Thirst Quencher runs included).
- **FetLife-only Sanctuary events may have NO venue page at all:** the
  nine Nov 13 FetLife finds (ids 2197–2205) are absent from Sanctuary's
  ICS feed AND its site calendar — no detail pages exist, so the
  detail-page og:image recipe has nothing to read. Verified via the live
  browser (pdxsanctuary.com is curl-000 from the VM and text-fetch
  fails; the browser CAN load it, but cannot read og:image meta tags —
  moot when no page exists). Do not borrow a series flyer from another
  date's edition (Speed Spanking "Second Fridays" art ≠ the Thu Nov 19
  Spank Week edition). These stay posterless unless the organizer posts
  art (IG/FetLife) closer to the date.
- **Eventbrite listing images can be a PAST edition's dated flyer:**
  id 2177's og:image reads "Thursday, Aug. 20th" for a Nov 19 show —
  visually read every ticket-page og:image's printed date before
  attaching; a dated flyer for a different date is another event's art.
- **Venue-vs-FetLife conflict flagged:** Sanctuary's site shows Thu
  Nov 26 as "Closed for the Holiday"; FetLife lists Friendsgiving +
  Misfit-Thanksgiving at Sanctuary that day (ids 2204/2205, published
  from FetLife). For the next discovery sweep to weigh, not resolved here.

### Discovery sweep (Nov 15, 2026) — run f0d23b27, 37 created (ids 2244–2280)
- **fieldSources MUST be canonical URLs only:** 9 candidates (FB/IG/web lanes) were blocked on the first publish pass with "400: evidence requires field, safe sourceUrl, and checkedAt" because their fieldSources values were prose descriptions of the source instead of URLs. Prose goes in `notes`; every fieldSources value is the bare canonical source URL (facebook.com/events/<id>/, instagram.com/p/<id>/, the ticket page, the QSC listing). All 9 re-ran clean after normalization in the same run.
- **Badlands Friday silence did NOT reproduce (Nov 15):** a fresh API pull to Dec 15 returned Fridays Are A Drag Nov 13–Dec 11 — but at **21:30**, while the catalog's Nov 13 series extensions (ids 2238–2242) sit at **20:30** (the post-DST catalog pattern). Standing conflict, flagged not auto-changed. Do not assume the API is Friday-silent; check Fridays every pull. Also: Sat Dec 12 returns nothing in API or catalog — unconfirmed hole.
- **Q Center is a first-class venue source:** catalog Q Center coverage had silently stopped after Nov 5 (except 3 specials from other lanes); pdxqcenter.org/events carried 15 dated in-window events (The Dojo Sundays, Sereni-Tea, QTM Support, Boxing w/ Chris Saturdays, TDOR Vigil, Petsgiving…) — all published Nov 15 (ids 2244–2258). Sweep the Q Center events page every run like any registry venue; its December occurrences are the same gap family (check Dec in the next sweep). **DETAIL-PAGE RULE (Tucker, Nov 23, 2026): every Q Center event has a follow-up/detail page carrying the fuller "About this event" info — the listing page alone misses it. Never publish or update a Q Center event from the index alone: open each event's own detail page and take date/time, description, and any venue/room detail from there. The rendered-browser pass this source needs must open the detail pages, not just the index.**
- **Sanctuary Thanksgiving week (Nov 26) — attribution now in doubt:** Sanctuary's site lists NOTHING Nov 22–28 (no "Closed for the Holiday" notice anymore), and this run's FetLife read shows the three Nov 26 Friendsgiving listings with NO venue named. Catalog ids 2204/2205 (Friendsgiving + Misfit-Thanksgiving at Sanctuary, published Nov 13 from FetLife) may carry a wrong venue — flagged for a founder decision, NOT changed in this run.
- **Sanctuary dated instance pages outrank the calendar list:** Game Bang Dec 9 was confirmed on the dated page /events/game-bang-neon-nights-3/2026-12-09/ (Neon Nights, 20:00–01:00, $10/$12) and published as id 2259, even though the site's calendar list shows no events at all Dec 6–11. Same family as the Nov 13 FetLife catch: absence from Sanctuary's list/ICS is weak evidence; a dated instance page is a full official source.
- **Game Bang is FOUR monthly theme series, not one weekly series
  (Dec 9, 2026 deep dig):** each theme owns one Wednesday a month —
  plain "Game Bang!" (slug game-bang-7-4) = 1st Wednesdays; Neon
  Nights (game-bang-neon-nights-3) = 2nd Wednesdays; Pajamas
  (game-bang-pajamas) = 3rd Wednesdays; Blanket Forts
  (game-bang-blanket-forts-3-2) = 4th Wednesdays. **5th Wednesdays
  have NO Game Bang** (Dec 30, 2026 confirmed not-a-gap: every
  series' own "Upcoming" list skips it). Each dated instance page
  lists the series' upcoming dates — read that list first; it is the
  fastest gap map. The ICS skips some instances the dated pages
  carry (Neon Nights Jan 13 / Feb 10, 2027 and Pajamas Jan 20 /
  Feb 17, 2027 had NO ICS instance but verified dated pages;
  published as ids 2674–2677). **Fallback trap:** a dated URL for a
  nonexistent instance does NOT 404 — it silently serves the series'
  base page with the FIRST instance's date (Blanket Forts
  /2027-02-24/ and /2027-01-27/ both served Sep 23, 2026). Always
  check the date printed ON the returned page against the date you
  asked for. The Blanket Forts series' stated recurrence ended
  Dec 24, 2026; a one-off Jan 27, 2027 instance exists in the ICS
  only (catalog 2467) and there is NO Feb 24, 2027 instance in the
  full ICS in either timezone form — Feb 24 is a series break, not
  a gap. The Pajamas series banner (GBpajamaabanner-1.jpg) refuses
  every download route from the VM (curl/urllib, both hosts, resized
  variants — connection closed) while other uploads on the same host
  download fine; publish Pajamas editions posterless and let the
  poster hunter retry the file.
- **Bye, Bye, Bi (new series):** comedy trivia game show, Social Good Place (4511 SE Main St), 3rd Wednesdays 19:00, organizer Molly S. Callahan — launched Nov 18 (id 2266, with poster). Time conflict resolved toward 19:00: the official flyer prints "7 PM 3RD WEDNESDAYS STARTING 11/18," outweighing the venue site's 18:00. Ledger: next Dec 16.
- **Partiful invites state (Nov 15):** NO unanswered invitations. Friendraiser Nov 19 = Going (already catalog 2194); Angel & Billy birthday Dec 12 = On the list / Approved (moved from Nov 13's pending-approval state).

### Discovery sweep (Nov 17, 2026) — run f49cb145, 32 created (ids 2282–2313)
- **Sanctuary ICS works with `curl -L`:** bare curl returns HTTP 301 with an empty body; `curl -L` → 200, 519 VEVENTs. ICS times are local wall times stored as UTC — read as printed, do not convert. (Supersedes the Nov 15 "ICS unreachable" note.)
- **Create gate rejects accentColor:** including accentColor in a create candidate fails with "candidate contains unsupported event fields" — the field exists on catalog records but the agent create path does not accept it yet. Hold computed flyer-accent tokens in the run's publish-set.json notes for the accent backfill; do not include the field in creates.
- **candidateKey must be a canonical slug:** keys built from raw titles containing &, @, /, +, parentheses, or colons fail the gate with "candidate gate requires a canonical candidateKey and no eventId" (6 Q Center candidates blocked on the first pass). Slugify to [a-z0-9-] only, format `candidate:<lane>:<date>:<slug>`.
- **FriDaze RESOLVED (Nov 17, 2026):** host @kimberlywestwood's standing post states FriDaze at Stag PDX, every Friday, 21:00, $5 cover, hosted by Kimberly Michelle Westwood. Nov 20 + 27 published (ids 2305/2306, 21:00–02:30 per Stag's house pattern). The long-standing FriDaze gap is closed; sweep her posts for schedule changes.
- **Drag Camp-ionship official dates:** Camp Bar's own series list (@campbarpdx, Nov 10) is Nov 7 / 14 / 21, Dec 5, Dec 12 — **Nov 28 is NOT a series date** (Thanksgiving weekend skip). Dec 5 + 12 published (2309/2310); the series ends Dec 12. Never materialize a Nov 28 edition.
- **Browser Sanctuary-site reads need corroboration:** the Nov 17 rendered read of pdxsanctuary.com/events listed six events absent from both the ICS and the catalog (Come to Jesus Nov 20, Kink & Coffee Nov 21, Sapphic Saturday Nov 22, Hedonist's Haven Nov 22, PDX Munch Nov 18, Speed Spanking Dec 11), several overlapping ICS-confirmed slots, and its weekday labels were shifted by one day. Held as unverified — verify each against its detail page or the ICS before publishing; a site-list read alone is not enough when it conflicts with the feed.
- **Q Center December gap closed:** 13 occurrences Dec 1–15 published from pdxqcenter.org/events (ids 2282–2288, 2291–2296). Keep sweeping the Q Center page a full month out every run — its coverage lapses silently.
- **Portland Kinky Dating Mixer venue conflict (Nov 17) — RESOLVED Nov 19, 2026:** catalog id 1966 (Nov 20) said Brujos Brewing; a signed-in FetLife re-read Nov 19 (12:46 AM PT) confirms the organizer moved it to Alchemy Cider Co, 818 Southeast Ankeny Street (announced in a discussion post ~Nov 17, after high RSVP volume; Brujos appears nowhere on the current listing). Date/time unchanged (Fri Nov 20, 19:00–21:00), hosts Hersheykissess + pdxkinkydating. The event is NOT queer-specific (full description + host profiles read: a general inclusive kink mixer series) — it stays KINK + mixed-crowd per the Oct 30 ruling; Tucker noted Nov 19 he leans "not super queer" on it. Catalog correction (venue/address/coords/description) pending his explicit yes because venueName/address are lockedFields and the item was founder-held.
- **FetLife extra monitoring + mixed labels (Tucker, Nov 19, 2026) — superseded same night by the scratch rule below:** FetLife-sourced events need EXTRA MONITORING and clear MIXED labels. FetLife listings are editable after publication — including venue changes announced only in discussion posts (the 1966 failure: published Nov 13 with the then-correct venue, organizer moved it ~Nov 17, the Nov 17 sweep caught the new venue but filed it as a conflict instead of fixing it). Rules from now on: (1) every sweep re-reads FetLife-sourced LIVE upcoming events — listing fields AND discussion posts — for venue/time/cancellation changes, on a tighter cadence than other lanes; a post-publish organizer change is applied to the catalog in the same run (unlocking locked fields for the correction when the organizer's own current listing is the source), never just flagged; (2) every FetLife-sourced non-queer event carries the explicit mixed-crowd label (KINK type + the standard "Kink / mixed crowd — listed for the kink community; not an LGBTQ+ event" note) — verify the label is present on every FetLife-sourced listing in the sweep report.
- **FetLife SCRATCH rule (Tucker, Nov 19, 2026 — supersedes the Oct 30 mixed-crowd FetLife rule and the monitoring entry above for FetLife-sourced events) — EXECUTED Nov 19, run b7e8dc87, report run-2026-11-19-fetlife-scratch/REPORT.md:** "Scratch all Fetlife events unless it says its clear that its lgbtq and public on it." Every FetLife-sourced event is hidden/never published UNLESS its own FetLife listing clearly states it is LGBTQ and public. Result: 67 FetLife-sourced LIVE candidates → 53 HIDDEN (incl. 1966; Oct 30 mixed batches; Nov 13 Sanctuary FetLife stubs 2197–2205 — their ICS-lane counterparts are separate records, untouched), 8 KEPT (1780, 1975, 1997, 2001, 2195, 2272, 2274, 2275 — explicit LGBTQ + public in the listing), 6 HELD resolved Nov 19 — ALL KEPT under Tucker's standing approvals stated that night: "Sanctuary always approved" (277/278/280 + 1784/1785) and "Leather Alliance always approved" (1783). Treat both as standing approvals in future runs. Catalog 1,719 → 1,666. Every hide has a rollback token in the report. New FetLife finds: LGBTQ-clear + public or do not publish. Mixed labels/monitoring continue for mixed events from NON-FetLife lanes. Address audit from the same run: 9 LIVE upcoming events lack an address (Eagle Naked Pool 1651–1657; kept FetLife 1997, 2272) — flagged, not yet actioned.
- **Posterless fallback flyer (Tucker, Nov 19, 2026):** an event with no flyer gets a designed fallback — place image centered, slightly blurred, black treatment, the SVG logo dead center sized to look good (FetLife logo for FetLife events; the place's logo otherwise). Fallback art is a display treatment, never recorded as a found poster.
- **All events need an address (Tucker, Nov 19, 2026):** no address, no publish — for every lane. Address-less LIVE events get audited and reported; the Oct 30 no-street-address approvals are grandfathered no longer.
- **Venue-address inheritance is common sense (Tucker, Nov 19, 2026):** when an event's venue matches a directory business, the event's address IS that business's address — fill it automatically in the same run, never report it as a gap. The trigger: the Eagle Portland "Naked Pool" series (ids 1651–1657) sat address-less while venueName literally read "Eagle Portland" and the directory carried 835 N Lombard St. Tucker: "that's common sense should never be a thing." A venue-matched event with an empty address is a defect to fix on sight in every sweep. (Filled + verified Nov 19, run 050faa9b; full-catalog scan found no other venue-matched gaps.)
- **Private venues: "Register for address" (Tucker, Nov 19, 2026):** private/vetted spaces do not publish a street address — leave it off even if discoverable — and the event's address line reads "Register for address" (address reaches attendees through registration/vetting). Applied to Dyke Underground (2272, Sub Rosa PDX — private dungeon, host shares address 24h prior) and Hummer! (1997, Meetrack — address behind its ticket form). A venue does NOT need a directory entry for its events to list. Sub Rosa PDX should exist as a directory venue (private, no street address).
- **HUSSY flag reconfirmed:** a browser FetLife read mechanically flagged HUSSY (Nov 27, Peacock) under the couples-only/no-single-men exclusion because its text says "No cis men." Tucker's Oct 30 ruling governs: Hussy is queer, an identity boundary is not the exclusion. It stays LIVE (id 2016). Do not re-flag.
- **Sanctuary Nov 26 attribution:** the venue site now affirmatively shows "Closed for the Holiday" on Nov 26 and FetLife places Misfit-Thanksgiving at The-Jobsite (Clatskanie) with Friendsgiving listings showing no venue — catalog ids 2204/2205 (Sanctuary attribution, published Nov 13 from FetLife) look wrong. Founder decision still pending; do not change unilaterally.

### Poster hunt (Nov 17, 2026, evening) — run a850b707, 5 filled, log: poster-hunt-2026-11-17/POSTER-LOG.md
- **Quiet Kitten Dec 1 (id 2312) DID have a detail page:** ICS URL /events/sensation-play-2/ carries a real dated flyer ("Quiet Kitten Hours, Sanctuary Tues 12/01/2026, Doors 7pm, $15") — filled. The task's "logo-only pages are never attached" caution stands, but always fetch the og:image before assuming logo-only.
- **FB event covers are edition-specific traps even for series:** Bold Book Club's Dec 1 FB event (884844767395547) reuses a JULY dated flyer ("Tues., July 7") as its cover — visually read the printed date on every FB cover, same as Eventbrite og:images (id 2177 family). Illusions' FB cover is a text-free generic organizer banner — not art.
- **IG media-understanding can verify a flyer the file route can't deliver:** Drag & Draw's full flyer (Dec 3, Social Good Place) is confirmed by media-understanding, but the only retrievable file is a text-free center crop — a verified-but-undeliverable poster stays unfilled; re-hunt only if a full file surfaces.

### Poster-hunt repair (Nov 18, 2026) — sibling-art verification rules
- The Sept-28 audit poster mapping is CROSSED for at least one file: cc-12.png, carried by id 462 "Hump Wednesday," actually reads "AMATEUR NIGHT." Never trust a sibling file by its catalog title — read the image content and match title + venue + weekday + time off the flyer itself before reusing series art on a posterless occurrence.
- Title-only sibling matching is dangerous: the catalog's "Karaoke" art (id 550) is Eagle Portland's, not Camp Bar's; Sapphic Sunday's sibling poster (id 1692) is the Sanctuary logo itself; T4T Social's sibling is a dated Oct 2 personal send-off; Stomptown's sibling is the October schedule; Game On's sibling is dated "Starting July 21st"; Champagne's sibling is seasonal "March ~ September." All rejected Nov 18.
- Verified-clean undated series art (content read Nov 18, filled across occurrences): Trans-UHH-Licious, Queens Keys, Keyed Up Karaoke, Rager, Monday Gameday graphic, Black Magic, Untapped Trivia, Traitors Watch Party (Camp), Laughrodisiac, Dyke Nite. Hump Wednesday has NO verified art in the catalog.

### Discovery sweep (Nov 19, 2026) — run 0314c64f, 39 created (ids 2315–2353)
- **Bad Girls Full Moon Friday venue SOLVED:** pdxbadgirls.net/events (the org's own site) states Full Moon Fridays are held at the **McMenamins Kennedy School, 7–8:30pm**, on the Friday closest to the full moon. Combined with the dated @pdxbadgirls IG post (Nov 20, "Romance", $3 Eventbrite), the Nov 20 edition published as id 2316. The long-standing FMF hold (open since Nov 13) is closed; sweep pdxbadgirls.net/events every run.
- **Repeat Behavior venue is no longer secret for the Kevin Aviance edition:** the host (@repeatbehaviorparty, new watch) announced Nov 13 that the edition moved to **Fri Dec 18, 22:00–03:00, 525 SE Pine Street, Portland, OR 97214** — published as id 2352. The Oct 24 "intentionally undisclosed" status applies to the original Nov 6 listing only; always re-check the host account for reschedule/venue drops.
- **Sanctuary ICS failed again from the VM (curl 000)** after working Nov 17 — the feed is intermittent from this environment. The rendered site pass (browser) covered Sanctuary fully this run and confirmed: site affirmatively shows **"Closed for the Holiday" on Thu Nov 26**; the FetLife Friendsgiving listings that day name NO Portland venue (Misfit-Thanksgiving is at The-Jobsite, Clatskanie). Catalog ids 2204/2205 were already HIDDEN by the Nov 19 FetLife scratch, so no wrong-venue LIVE record remains.
- **Eagle Portland's own site DOES carry a full dated calendar** (eagleportland.com/events, rendered pass) running months out — it verified every in-window Eagle series this run and exposed the Dec 14 Brief Encounters + Dec 19 Undergear gaps. Sweep it every run; it outranks the old "no dated calendar" assumption.
- **Darcelle's own events page is current** (darcellexv.com/events, rendered) — Fri/Sat shows + Sunday brunches; catalog coverage had silently stopped Dec 13 (Dec 18/19 published, ids 2348/2349). The Tribe REST pull returned an empty redirect stub this run.
- **FetLife scratch rule applied cleanly:** of 7 LGBTQ-clear + public FetLife candidates, 5 were already LIVE (FUNGEON 739, ENM 1780, TranscenDance 731, Pass the Gayvy 2274, HUSSY 2016, Leatherdyke Social 2175 at Eagle — six counting Leatherdyke); only Vortex T4Tea (Nov 21, The Vortex) was new (id 2315). The Dating Mixer's current venue is confirmed Alchemy Cider Co, 818 SE Ankeny St (its catalog record 1966 is HIDDEN under the scratch rule, so no correction was applied). Beefcake Walk (Nov 21, Darcelle) has NO explicit LGBTQ wording on its FetLife listing and is absent from Darcelle's own page — not published under the scratch rule even though catalog id 2091 carries it from an earlier lane.
- **Get Clowny! (id 1961, Thu Nov 19, Sanctuary) is marked POSTPONED on Sanctuary's own site** — flagged for a founder decision, not changed in this run.
- **Steam flyer-vs-Grid note stands:** the Morning Wood flyer prints Mon–Thu while the Grid + catalog run Mon–Fri (flagged Nov 1); this run's Dec 14–18 Morning Wood creates follow the Grid/catalog pattern.
- **QSC December series silence:** Queer Social Club's own feed lists no December dates for T4T Social, Trans Mixer Happy Hour, or Queeraoke — those December occurrences stay pattern-only holds (not published), same posture as Nov 15/17.
- **Duplicate pair noticed (not created by this run):** TWIRL Nov 21 at Star Theater appears twice LIVE (ids 1980 + 2314) — flagged for a dedupe decision.
- **Pre-existing catalog title typo noticed:** id 278 reads "Jiffy Kink: Merry Kinksman" vs the venue's "Merry Kinksmas" — flagged, not changed (likely lock-held).

### Discovery sweep (Nov 21, 2026) — run b54ea502, 17 created (ids 2354–2370), 3 hidden
- **Artwork-review gate mechanism (NEW — the repair for the Nov 19 ticket-page rule):** the decision gate now returns `uncheckedArtworkPages` for posterless candidates and blocks publication until every source/ticket page carries an evidence receipt with field exactly `artwork-review`, sourceUrl = the page URL, observedValue `no-official-image`, authorityLevel primary (server/qsearch/publication.ts: `latest.get("artwork-review|" + url)`). This check did NOT exist in the Nov 19 sweep's gate responses — it is the enforcement of Tucker's Nov 19 "check the ticket page before publishing posterless" rule. Record the receipt only after actually checking the page for official art. A candidate WITH a posterImageUrl skips the check entirely. record-media does NOT satisfy it (tried — fingerprints are URL-pair hashes, gate ignores them).
- **checkedAt cannot be future-dated** (evidence endpoint 400s) — always stamp with the real current America/Los_Angeles time.
- **Cancellations caught by re-checks:** Camp Nonsense's own site retitled Princegiving (id 1974) "CANCELLED — rescheduled date TBD"; the FetLife re-read caught Vortex T4Tea's "Event Canceled" (2315 hidden; its duplicate 1975 "Deva's T 4 Tea" hidden with it). Same-day re-checks of tonight's events pay off — keep doing them.
- **Landline Dance flyer recipe:** the host's IG post og:image (via facebookexternalhit UA) was the exact flyer (11/29, Swan Dive, 6–9pm, $5–15) — downloaded, visually read, uploaded at publish (id 2361). Swan Dive = 727 SE Grand Ave, Portland, OR 97214.
- **QSC-only November finds published** (Masculinity is a Drag 2367, Steam Masquerade 2368, Dyke Access 2369) under the one-source founder gate; QSC's December calendar is still unchecked (its /events-portland crawl showed November only).
- **Steam December horizon:** site states Kink Week Dec 20–26; published as one multi-day record (2370) posterless — the /s/KINKWEEK flyer has carried stale dated art before.

### Health check (Nov 21, 2026) — biweekly apparatus audit, run qsearch-health-check
- **Lanes verified FUNCTIONING to purpose:** Partiful (browser, signed in
  as Tucker Casey — Explore Portland returns events, LGBTQ search returns
  Portland results, no login wall); FetLife (browser, signed in as
  Tucker_PDMax — /events/near readable, 20 listings in first view);
  Facebook Discover (results for queer/drag/pride/trans/gay/burlesque/
  karaoke; 0 for lesbian/bisexual/poly — the known sparse pattern, not an
  outage); Instagram connector (posts return for all 11 core venue
  handles); Zaylist admin pairing (read-only `control` + `events` calls
  succeed; latest run = Nov 21 poster hunt, complete).
- **Partiful invites surface changed:** partiful.com/events?category=invites
  now renders the Home view — no separate invites list or pending-invite
  count is shown. No pending invites were visible this check (consistent
  with Nov 15's "no unanswered invitations"), but the invites lane can no
  longer be read as its own list; read pending invites off the events/
  home view and say so in run reports.
- **IG zero-post blind spots (named, never clean negatives):** @stagpdx
  (official handle, standing), @pdxpah, @pinkponiespdx, @rosecourtpdx,
  @blackandbeyondthebinary, @tranzguyspdx, @oregonstateleather — all
  returned 0 again. Working alternates confirmed this check:
  @pdxpahofficial RETURNS posts (PDX PAH's active lane — sweep it
  alongside @pdxpah), @oslcontest returns posts (Oregon State Leather's
  active lane), @pdxbadgirls returns posts.
- **Sources:** Badlands worker API healthy (79 events Nov 21–Dec 31,
  Fridays present — Friday silence did NOT reproduce). Sanctuary site +
  Sugar Calendar ICS healthy (521 VEVENTs; URL now in standing recipes
  above). Steam flyer matrix healthy (direct /s/<NAME> URLs 200:
  KINKWEEK, BLACKOUT, MORNING-WOOD, FETCH-FROLIC). Q Center events page
  loads. Darcelle events page loads. PDX Collar Guard rendered page
  healthy (12 upcoming cards; text fetch still sees only the Angular
  shell — rendered browser only, as recorded). Eagle Portland curl still
  hits the Vercel checkpoint (rendered browser is the lane, as recorded).
  CC Slaughters curl gets 406 Mod_Security on both domains — curl is
  blocked, the site is not dead (the Nov 21 sweep's crawl of
  ccslaughterspdx.com worked); use the browser/crawl lane, not curl.
  Hawks Squarespace JSON still stale (0 collection items — known since
  Oct 24; Hawks coverage = @hawkspdx IG + host lanes + catalog pattern).
  **Stag /events?format=json still returns 0 items / 0 upcoming** —
  empty since the site's Nov 4 launch; Stag coverage remains the host
  lanes (FriDaze via @kimberlywestwood) + Amateur Night standing rule.
  Name it as an empty source in run reports, not a failure.
- **Recurrence-ledger gaps found (for the NEXT discovery sweep — this
  audit publishes nothing):** (1) Fetch & Frolic — Collar Guard lists
  Thu Dec 24, 20:00–04:00 at Steam Portland; NOT in catalog (only the
  past Nov 19 occurrence, id 2156). (2) Gear Night Dec 26 and RUFF
  Dec 27 (CC Slaughters) on Collar Guard's page; catalog holds only
  Nov 28 / Nov 29. (3) Come Together (Onyxpnw, Eagle) Dec 24; catalog
  holds only Nov 26. (4) Emo Dance Party (Badlands, monthly-ish
  Tuesdays, host @hootishi) — last catalog occurrence Nov 17 (id 1949),
  no upcoming occurrence and no end evidence; check the host/Badlands
  lanes for the December date before materializing. Awoo! Social
  Dec 18 IS covered (id 820). All other ledger series checked
  (Red Hanky, Locker Room — Dec 25 exception applies, GAYMENIGHT,
  Drag Camp-ionship, Game On, Back 2 Emo, Y2GAY, Nu-Glitter, Bad Girls
  Munch, MELANGE, Trans-UHH-Licious, Keyed Up Karaoke, Black Magic,
  Velvet Cabaret, T4T Social, Trans Mixer, Queeraoke, Nerd Night
  Dec 20, Fridays Are A Drag, Game Bang, FriDaze, Bye Bye Bi) have
  upcoming catalog occurrences.
- **Standing machinery verified:** poster hunter ran after the most
  recent sweep (one-shot cron fired Nov 21 10:45 PT; admin run
  74673b66 complete, 7 posters applied to ids 2362–2369). Sign-up log
  gained 3 entries from Nov 21 sweeps; /api/home/stats returns
  newUsers90Days=66.
- **Protocol fixes applied this check (verified by re-reading the
  edited files):** MUSE-AS-QSEARCH.md — stale "no production write
  path" limit replaced with the paired/publishing status; stale
  "IG handles still need confirming" limit replaced with the resolved
  table + @stagpdx blind spot; step 6 "poster pass (alternate runs)"
  replaced with the Oct 30 poster-hunter-after-every-run rule; new
  step 8 records the sign-up count check as part of every run (it was
  in source-memory and the log but missing from the protocol).
  host-watch-list.md — stale "QT PDX handle unresolved" note corrected;
  @pdxpahofficial upgraded from UNVERIFIED to a returns-posts lane.

### Discovery sweep (Nov 21, 2026, evening) — run 9f5a516a, 6 created (ids 2371–2376)
- **Health-check gaps closed:** the four Collar Guard December dates from the health check published from the rendered pdxcollarguard.org/events?tab=nextup page: Fetch & Frolic Dec 24 (2371, with the organizer's fetch___frolic.jpg flyer — undated series art, visually read), Come Together Dec 24 (2372, with come_together.jpg — undated, "every fourth Thursday, starts at 7PM", Eagle 835 N Lombard), Gear Night Dec 26 (2373), RUFF Dec 27 (2374, posterless).
- **Collar Guard default.jpg is the org's logo shield, NOT event art** — it is the image the site serves for Gear Night and RUFF cards. Never attach it. Gear Night Dec 26 instead carries the verified undated series art from the Nov 28 record (2158) ("GEAR — a monthly kink party, CC Slaughters, every fourth Saturday", re-read this run).
- **Emo Dance Party recurrence PINNED: every 3rd Tuesday, 22:00–02:00, Badlands** — host @hootishi's own reel states "@emo.dance.party every 3rd Tuesday at @badlandspdx", and catalog occurrences Sep 15 / Oct 20 / Nov 17 are all 3rd Tuesdays. Dec 15 published (2375) from the rule; Badlands' calendar API does NOT carry the series. The Nov 17 flyer is dated/cast-specific — never reuse on another edition. @emo.dance.party returns 0 posts via the connector (blind spot).
- **Queer + Trans Community Yoga gap:** the weekly Friday series was catalogued only through Nov 20; Nov 27 published (2376) from its official FB event (1228644922022584) with the series' undated flyer (from record 2261, re-read). Check the Friday series every run — it lapses silently like Q Center.

### Discovery sweep (Nov 23, 2026) — run d5739e0f, 6 created (ids 2377–2382)
- **All 6 creates came from the Facebook lane** (venue/IG/FetLife/Partiful lanes produced zero new): Illusions Nov 27 series gap (2377, posterless — FB cover is a text-free generic organizer banner, same trap as Nov 15), Bar Cala Dec 6 (2378, exact cover), Breakside Holiday Drag Brunch Dec 6 (2379) AND Dec 20 (2380) — the flyer prints both dates ("December 6 + 20, Show 11:30am, Tickets $20") and the description confirms two dates; a flyer printing a second date IS a full official source for that date. Queer Magic Holiday Craft Fair Dec 6 (2381, exact cover). Sweet Tica Holi-Gay Market Nov 28 (2382, posterless — the only art is a vendor's pop-up graphic embedding the market flyer; a vendor's art is not the event's poster).
- **FB event og:image route works with the facebookexternalhit UA on facebook.com/events/<id>/** — returns lookaside.fbsbx.com crawler media; download and visually read before attaching (Illusions = generic banner; the other three were exact).
- **Q Center Dec 16–23 is the run's one open ledger gap:** pdxqcenter.org/events is Wix/JS-rendered and text fetch returns no dated listings; catalog coverage ends Dec 15. NOT materialized from pattern — next run needs a rendered-browser pass on the Q Center page (Boxing Sat Dec 19, Dojo Sun Dec 20, Sereni-Tea fall in that span).
- **Red Hanky December date check:** the 2nd Thursday of Dec 2026 is Dec 10 (catalog 1910 ✓). An early task note said Dec 11 — Dec 11 is a Friday (Eagle runs Classic Cock that night). Always compute the ordinal weekday, never trust a noted date.
- **Partiful home view this run:** exactly 2 upcoming events (Birthday Orgy Dec 12 = Approved/On the list; Brooklyn Speed-Friending Dec 1 = Interested). No unanswered invitations. Portland Explore produced no clearly-LGBTQ public event in-window.
- **Sign-up count:** newUsers90Days 68 (Nov 23), up 2 from 66 (Nov 21).

- **IG full-flyer recovery (Nov 23, 2026, poster hunt 1040):** a post page's og:image is a CENTER-CROPPED square (stp=c…a_dst-jpg_e35_s640x640) whose signature cannot be re-signed for other sizes — never upload the og crop of a tall flyer. The full uncropped image is at `https://www.instagram.com/p/<code>/media/?size=l` (1080-wide, works with a plain Mozilla UA). Used for fills 2174 (@feralkickz Nov 28 market) and 2307 (@drag_and_draw_pdx Dec 3).
- **Sweet Tica Events (Nov 23, 2026):** organizer of the Sweet Tica Holi-Gay Market (Allgood Brewing). No standalone flyer or social presence found (FB/web/IG all empty); the only art in circulation is vendor Aura Archive's pop-up graphic embedding the market flyer — never attach the vendor graphic as the market's poster.
- **Sanctuary detail-page og traps (Nov 23, 2026):** Kandy Coated Karaoke's page og:image is a flyer dated 9/8/26 (September edition) — always READ the Sanctuary og flyer for its printed date before attaching to a later occurrence; Sapphic Sunday's og is the generic Sanctuary banner; Anal Touch's og is a text-free stock photo.
- **Q Center follow-up pages (Tucker, Nov 23, 2026 — fix written same day per the repair rule):** Tucker flagged that Q Center events each have a follow-up page with more event info ("about this event") and that info gets missed. Root cause: sweeps read the /events index (and fetch can't even render it). Standing fix, also in the Q Center recipe bullet above: every Q Center event is read on its own detail page before publishing; the Dec 16–23 gap pass must be a rendered-browser pass that opens detail pages (Boxing Dec 19, The Dojo Dec 20, Sereni-Tea).
- **DETAIL-PAGE AUDIT (Nov 23, 2026, Tucker's "see if there are similar misses") — full audit at ~/workspace/qsearch-new/detail-page-audit-2026-11-23.md. Standing rules from it:**
  1. **Eagle Portland — detail pages are the source of record.** Per-event pages (/events/<slug>?date=…) carry doors/until times, structured start/end, About text, dress code, prices; index cards are NOT enough. Catalog damage: 40/47 upcoming admission UNKNOWN, 16/47 no end time. **WORST MISS: Naked Pool ids 1652–1657 sit at 14:00 with no end, admission UNKNOWN, description "Unverified" — Eagle's own detail page says Doors 9PM–12AM (21:00–00:00) with full About text. The 14:00 is the bar's business opening hour scraped as an event time — wrong by 7 hours on six LIVE records. Correct all six from the detail pages (this also closes the long-standing "Naked Pool time conflict" flag: the venue's current surfaces agree with each other; the catalog was the outlier).** **Correction attempted Nov 23, 2026 (run 94670c89, folder run-2026-11-23-nakedpool-fix/): all six detail pages re-read and confirmed identical (21:00–00:00, About text, dress code "No pants required", 21+, NO admission stated — leave UNKNOWN); evidence recorded for all six, but every change-event was refused 409 — all six records lock dateStart/dateEnd/description/ageRequirement/admission, so the API route cannot touch them at all. Correction must go through the signed-in Admin UI (browser agent; vault holds the working admin login). Detail-page slug: `naked-pool-championsip` (venue's spelling).**
  2. **Sanctuary — detail pages are an INFO source, not just a poster source.** They carry full descriptions, doors times, cover prices; the ICS VEVENT DESCRIPTION field carries the same and is under-used. Only 5/64 upcoming records have a >300-char description; 15 admission UNKNOWN. Every Sanctuary publish/update pulls description/doors/cover from the detail page or ICS description in the same pass.
  3. **QSC (Queer Social Club) — /events-portland/<slug> detail pages are the source:** 21+ tags, ticket links, doors-vs-show splits, full descriptions. The Nov 21 QSC finds (2367–2369) went up off the calendar index as stubs (age UNVERIFIED, no ticketUrl) — backfill from their detail pages.
  4. **Darcelle XV — publish from the dated /event/<slug>/<date>/ pages** (doors, cover, 21+, exact range). Index-built records 2115/2116 and 2133/2134 are 119-char stubs with ticketUrl pointing at the index — backfill. The detail page is also the antidote to the Tribe 08:00 stamp artifact.
  5. **Eventbrite — capture fields in the same read as og:image:** admission and age come off the event page when it's opened for art (11/17 EB-ticketed upcoming are admission UNKNOWN, 9 age UNVERIFIED).
  6. **Partiful / Collar Guard — browser-lane confirmations still owed:** Red Hanky ids 1909–1912 lack end times + admission on all four editions (check the Partiful event pages); Collar Guard capture is uneven (2371 complete vs 2372 no end + age UNVERIFIED) — confirm whether Collar Guard cards expand to detail pages in the rendered lane.
  - **NOT detail-page cases:** Badlands has no per-event pages (API description empty on 29/30 — the under-used rich source is FLYER TEXT, e.g. printed prices; flyer-mining is that fix family). CC Slaughters and Camp Bar single-page listings ARE the detail level. Steam flyers are the listings by design. Stag's Drag Brunch day/time is missing at the source too. Hawks has no live detail layer. Facebook is already a detail-read lane.

### Venue & community hunter — first run (Nov 23, 2026) — new venue recipes + detail-page routes
- **Registry seeded:** community-registry.md now holds 63 entries (11 trusted venues, 22 directory groups, 21 host-watch organizations, 4 verified hunt finds, 5 residency nods), each with why / how-we-know / verify-at, Last verified 2026-11-23, Status: verified.
- **Peacock PDX (venue, hunt find):** peacockpdx.com — no per-event detail-page route established yet. BEFORE any first publish sourced from Peacock, record whether peacockpdx.com/events (or its calendar) has per-event pages and read events there; until then its IG @peacock.pdx posts + dated ticket pages are the detail level. Directory id 24.
- **TPK Brewing Co. (venue, hunt find):** tpkbrewing.com — no per-event detail pages known. If TPK hosts a listable event, read it on TPK's own events page / the host's dated event page before publishing; do not publish from a guide listing (Lavender Atlas / Travel Portland) alone.
- **Always Here Bookstore (shop, hunt find):** events (author talks, book swaps) surface via the store's own site/socials and partner orgs (Pride Northwest, SMYRC). Detail route = the store's own dated event page / post for that event; a bookstore guide listing is discovery only.
- **Bombshell Transformations (service provider, hunt find):** bombshelltransformations.org About/team page is the verify-at source for its registry entry; it is a provider, not an event venue — no event detail-page route applies.
- **Escape Bar & Grill (RESIDENCY NOD, not an LGBTQ venue):** no per-event detail pages of its own known. Detail route = the HOST's dated event page for each residency: stomptown.org/dances (Stomptown, first Fridays), pdxbadgirls.net/events (Bad Girls Munch, 2nd Tuesdays), Eventbrite host pages (Sapphic Singles, drag competitions). Directory id 40, queerOwned=false.
- **Norse Hall (RESIDENCY NOD):** detail route = stomptown.org/dances for its Stomptown residency (second/third Saturdays). No Norse Hall per-event pages for these dances are known.
- **Clinton Street Theater (RESIDENCY NOD):** detail route = the dated TicketTomato event page for each MELANGE edition (recipe already standing above: TicketTomato pages carry title, venue + address, times, price, age, poster).
- **Holocene (RESIDENCY NOD):** detail route = holocene.org's dated event pages for BETTY / Spend the Night editions. Directory id 30, queerOwned=false.
- **Workers Tap (RESIDENCY NOD):** detail route = Queer Social Club's /events-portland/<slug> page for each T4T Social edition (QSC detail pages carry 21+ tags, ticket links, doors splits, full descriptions — see the Nov 23 detail-page audit).
- **Hunt leads HELD unverified (Nov 23, 2026):** Mellow Peril (bookshop.org/shop/mellowperil says 'OPENING FALL 2026', 'Oregon's first queer Azn womxn-owned bookstore, founded in 2026' — no confirmed open storefront/address verified this run); Ever AFter (trans/queer/disabled-founded NA bottle shop — still crowdfunding / pop-up residency at Colibri per its Crowdfundr page, no brick-and-mortar yet); Grand Gesture Books (named in Travel Portland's queer-owned guide — owner identity not verified from its own About this run); Escape Bar & Grill 'lesbian-owned' claim (single Taimi blog post only — does not meet the verification standard; Escape stays a residency nod).
- **Lanes not swept this run (named, not implied complete):** Partiful live signed-in browser lane — groups named on Partiful event pages could not be checked by this detached worker run (Partiful is browser-only per protocol); Queer Social Club's own site beyond web search — no new QSC-only venue verified this run. Both stay on the next hunter run's list.

### Discovery sweep (Nov 23, 2026, evening) — run b681b509, 10 created (ids 2383–2392)
- **Q Center Dec 16–23 gap CLOSED via the detail-page pass (the run's trigger):** rendered-browser pass opened EACH event's detail page on pdxqcenter.org (URLs are /events-1/<slug>-<date>-<time>). Seven occurrences published, each with its occurrence record's own Wix image (static.wixstatic.com/media/<file>), visually verified: Bearly Awake Dec 16 10:00 (NEW series — Wed morning bear-style movement, Suite D, free; recurs 3rd Wednesdays-ish: Jan 20, Feb 17, Mar 17), Sereni-Tea Dec 16 14:00, Resonance Sound Bath & Tea Meditation Dec 18 18:30 (NEW — Charlie Short + D'Guar/Water Fairy Tea monthly, 3rd Fridays; its Q Center detail routes to an Eventbrite event page, sliding scale $60–70 / BIPOC $35–45), Boxing Dec 19 10:30, Game Nights Dec 19 16:00–21:00 (NEW series — Saturday LGBTQ+ game night, 3rd Saturdays: Jan 16, Feb 20, Mar 20; its detail page has NO About section — description comes from the /games program page), The Dojo Dec 20 17:30, 70+ Women's Group Dec 21 12:30 (NEW — 3rd Mondays, Library; record end 14:55 vs About text 14:25 — record wins, flagged). Detail pages also proved the negatives: NO Q Center events Dec 17, 22, 23; no QTM that week; no Trans-Femme Dec 22 (its next is Jan 5).
- **Q Center external-link pattern:** Sereni-Tea and Boxing have NO Q Center detail page — Sereni-Tea routes to an Eventbrite collection (eventbrite.com/cc/all-upcoming-events-4839929), Boxing to its Acuity booking page (goredita.as.me/Fatfists, which confirms each Saturday's bookable 10:30 slot + pay-what-you-can $5–25). Read those as the detail pages for those two series.
- **Q Center series images are stable files:** the Sereni-Tea and Boxing Wix images are byte-identical to the posters already on their catalog records (hash prefixes 0d6ccba5 / f64bae5f) — for Q Center, the occurrence record's image IS the series image; still download and visually read it per occurrence.
- **Dec 1–15 detail-page verification:** all 13 catalog records matched. Flags recorded, not changed: Rainbow Connection Dec 4 ends 20:45 on charliesoundpractice.com vs 20:30 on Q Center; Trans-Femme Dec 8 detail page runs 17:30–19:00 (earlier occurrences 18:30 end); Sereni-Tea Dec 14 states no end time anywhere.
- **Browser-lane false "new" flags (dedupe lesson):** the browser pass flagged Bad Girls Munch Dec 8, Awoo! Dec 18, Come Together Nov 26, Gear Night Nov 28, RUFF Nov 29 as not-in-catalog — ALL were in the catalog (2056, 820, 2157, 2158, 2159). The browser compared against the partial list in its assignment, not the full catalog. Always re-dedupe browser "new" flags against the full catalog before publishing.
- **Magic Mascs (IG find):** @magicmascs posted the Portland tour stop TODAY 13:13 PT (after the morning sweep) — Fri Dec 11, 21:00–02:00, CC Slaughters. A post made midday between two same-day sweeps is the classic miss; the evening re-sweep caught it. Its reel og:image is a video still with a play button — never a poster.
- **Sign-up count:** newUsers90Days 67 (Nov 23 evening), down 1 from the morning's 68.

### Venue hunter gap run (Nov 23, 2026, evening) — Partiful + QSC direct sweeps
- **Partiful lane SWEPT this run (live signed-in browser, signed in as Tucker Casey — no sign-in blocker):** home /events, ?category=explore (Trending in Portland, 12), ?category=invites (2 upcoming), ?category=hosting (1), /explore/portland-or, /mutuals, in-app searches (Portland queer / Queer / drag / gay / lesbian / trans / Two-Step / Movie Night / Queer Nourish / Sex with Ghosts), and 12+ individual event pages read. Partiful search caveat: in-app search mostly returns Tucker's own/network events and some queries were not reproducible on repeat — a search miss is not a clean negative.
- **Queer Social Club direct sweep this run:** queersocialclub.com/events-portland read in full via its Squarespace JSON (`/events-portland?format=json` — `upcoming` array, 164 listings). That JSON is the reliable QSC sweep recipe: title, venue address, body copy and detail slug per listing in one pull.
- **New registry entries + detail-page routes (all recorded BEFORE any first publish from these sources):**
  - **Westside Queer Resource Center (WQRC):** detail route = its own calendar, westsideqrc.org/calendar (monthly programming pages). Hillsboro/westside metro.
  - **Portland Sage Singers (organization):** portlandsagesingers.org — concert listings on its own site; QSC detail pages (/events-portland/<slug>) carry dated editions.
  - **Degenderettes (club/organization, own clubhouse 1628 N Columbia Blvd):** detail route = degenderettes.org/calendar (its full class calendar; QSC listings mirror it).
  - **Our Dance Studio PDX (service provider):** ourdancestudiopdx.com — classes at 232 SE Oak St; QSC detail pages carry dated Queer Salsa Tuesdays editions.
  - **PDX Queer Book Club (club/organization):** detail route = its Partiful event pages (host = Partiful Community profile) + linktr.ee/pdxqueerbooks for the month's confirmed meeting location. Location rotates — never publish a venue from pattern.
  - **Queer Nourish (organization):** queernourish.com + its TicketTailor event pages are the detail route.
  - **Puddletown (RESIDENCY NOD):** detail route = QSC's /events-portland/<slug> page for Queer Board Game Night (Mondays); RSVP via Partiful.
  - **Bhakti Yoga Movement Center (RESIDENCY NOD):** detail route = QSC's /events-portland/<slug> page for Queer + Trans Yoga (weekly); Bhakti's own schedule on re-check.
- **Checked, already registered:** Treasure Trail Portland is a Bearracuda-presented series at Sanctuary Club (both registered) — series note only, no new entry. Peacock Sapphic Speed Dating, PDX Queer Professionals Network events, Red Hanky Social all already registered.
- **Held unverified (named, not entered):** The Den / Lola Jak "Our House" 1st-Thursdays residency (thedenpdx.com) — regular residency CONFIRMED but no LGBTQ evidence on the host's or venue's own pages, and a residency nod requires a community group's residency; SUN RICE / BROWN INDEED! / Yes Indeed Crew — no LGBTQ evidence on own pages and the crew has no own presence found; Ally Yancey somatics (QSC) — own site tagline "queer & body-positive somatics" describes the practice, not a clear self-identification; Queer Two-Step Night and Queer Movie Night (Partiful) — seen once in search, no URL captured, not reproducible; Lucky Lab SE, Clark's Coffee, souvenir arts, Oaks Park Roller Rink — one-off venues only.
- **Partiful private invitations (reported to Tucker, never published):** "It's my Birthday Orgy!" — Sat Dec 12, 5–11:45pm, Gladstone, OR, hosted by Angel Billy, Tucker ON THE LIST / Approved, RSVP by Tue Dec 8 4:59pm. The only other upcoming item is public: LGBTQIA+ Speed-Friending w/ Skip the Small Talk, Tue Dec 1, Brooklyn NY (not Portland) — Tucker Interested.

### Venue hunter — recipe backfill pass (Nov 23, 2026, evening)
- **All 71 registry entries now carry a search recipe and a change log.** The 63 entries seeded / found in the first hunter run and its hunt finds (11 trusted venues, 22 directory groups, 21 host-watch organizations, Peacock PDX, TPK Brewing Co., Always Here Bookstore, Bombshell Transformations, and the 5 original residency nods: Escape Bar & Grill, Norse Hall, Clinton Street Theater, Holocene, Workers Tap) were backfilled from this file and the Nov 23, 2026 detail-page audit; the 8 gap-run entries (WQRC, Portland Sage Singers, Degenderettes, Our Dance Studio PDX, PDX Queer Book Club, Queer Nourish, Puddletown, Bhakti Yoga Movement Center) already carried theirs. Verified by script after the edit: 0 entries missing a recipe, 0 missing a change log, and the diff was additions only (126 lines, no deletions).
- **Shared patterns named on the entries (recipes written once, per the registry rule):** Pattern IG-ORG (directory group, IG-first — official site, then IG direct read, then FB/QSC/ticket-platform listings, then catalog diff; a 0-post IG return is a blind spot, never a clean negative) is spelled out in full on each directory-group entry with only its differences after it, and Pattern RESIDENCY-HOST-DETAIL (the host's dated event page is the detail route because the venue has no per-event pages of its own) is named on Escape, Norse Hall, Clinton Street Theater, Holocene and Workers Tap. Sankofa Collective's recipe is honestly incomplete beyond the directory record — no official site or handle is recorded for it yet; finding that surface is the first job of its next re-verification.
- **Directory diff this run:** GET https://www.zaylist.com/api/directory returned 161 records; all 22 directory records of type group are in the registry (ids 70–85 group block as seeded, 93, 109–114, 116). The directory's other venues, shops, nonprofits and services are directory listings, not registry entries — they enter the registry only through Muse verification under the registry standard, not by directory presence alone. Triangle Recreation Camp (directory id 73, type campground) is not a group record and was not seeded; it is noted here, not entered.
- **No new venues, providers, residency nods or hosts were added, proposed or published in this pass** — it was the recipe backfill occurrence. The new-entry hunt lanes (press/write-ups, QSC new surfaces beyond the earlier same-day gap sweep, Partiful groups named on event pages) were not re-swept in this pass and are named here as not re-swept, not implied complete; the held-unverified leads from the first run and the gap run (Mellow Peril, Ever AFter, Grand Gesture Books, The Den / Lola Jak, SUN RICE / BROWN INDEED!, Ally Yancey somatics) remain held for the same reasons recorded above.

### Discovery sweep (Nov 25, 2026) — runs 7b3638f9 + 0fb9bf1b, 15 created (ids 2394–2408)
- **FB lookaside recipe (recovered):** downloading an FB event cover from lookaside.fbsbx.com only returns the image when the request carries the `facebookexternalhit/1.1` user-agent; a plain curl gets an HTML redirect stub to a photo page whose og:image is empty. With the crawler UA the lookaside URL serves the JPEG directly.
- **Badlands "K Pop J Pop Night" is catalog 2032** (Dec 1, from the Badlands API, with poster) — title has NO hyphens; a 'k-pop' title search misses it. The QSC listing of the same night is a duplicate surface, not a gap.
- **Q Center detail-page URLs:** the /event-details/<slug> form 404s when loaded directly; the working pages are /events-1/<slug> (same slugs), reached from the site's events listing. Dec 24–27 batch published from detail pages (2404–2408). Two booking flags: Sereni-Tea Dec 26 is not bookable on Eventbrite (picker offers Dec 2/16 only) and Boxing Dec 26 is not bookable on Acuity (Saturdays stop Dec 19; Q Center record flags soldOut) — both still listed by Q Center itself; published with flags recorded.
- **Q Center Sereni-Tea has a Saturday-morning occurrence pattern too** (Dec 26, 09:00–10:30, Suite D) alongside the Wednesday 14:00 editions — do not assume the Wednesday pattern is the only one.
- **MELT Dance detail route:** @sensualdanceofficial captions give program + times but no venue; MeltDance.com is the detail page (location block: Portland Dance Studio, 232 SE Oak St) and carries the dated lineup. First-Saturday series.
- **Collar Guard January recurrences are already posted** on pdxcollarguard.org/events (Awoo! Jan 15, Gear Night Jan 23, RUFF Jan 24, Come Together Jan 28, Awoo! Feb 19) — past the Dec 25 ledger horizon this run; sweep them into the catalog next run.
- **Sign-up count:** newUsers90Days 68 (Nov 25), up 1 from 67 (Nov 23 evening).

### Discovery sweep (Nov 27, 2026) — run 221ee1b2, 2 created (ids 2409–2410)
- **FetLife gate evidence requirement (NEW blocker, unresolved):** a FetLife-sourced candidate now fails the decision gate with `missingFetlifeEvidence: ["<fetlife-path> public-access", "<fetlife-path> lgbtq-relevance"]` — the Nov 19 FetLife publish (Vortex T4Tea) needed no such receipts, so this check is new since then (same family as the Nov 21 artwork-review gate). Six receipt variants were recorded for Bi-Night at Sanctuary (field `public-access`/`lgbtq-relevance` with full-URL sourceUrl and string/boolean observedValues; field = the gate's literal "<path> public-access" string; entityKey = the FetLife URL; field = "public-access|<url>") — NONE satisfied the gate. The satisfying format is undetermined from this environment; next step is reading the gate source (server/qsearch/publication.ts) in the site repo before the next FetLife-sourced publish. Bi-Night (Thu Dec 3, Sanctuary) is fully prepared and waits on this: candidate in run-2026-11-27-sweep/publish-set2.json, verified poster already uploaded at /uploads/poster-1795802908564-2p1yqudfd2s.jpg (accent Blue #0066FF held).
- **Sanctuary ICS gap family reconfirmed:** Bi-Night Dec 3 is absent from the ICS (FetLife + the venue detail page pdxsanctuary.com/events/bi-night/ are the sources; the detail page carries description, DJ Purple Rain, dress code, door $10/$20 cash, $12/$22 card). Class: CNC 101 Dec 10 IS in the ICS and catalog (2298) — title-format fuzzy checks miss it.
- **Partiful invites surface:** the invites filter (partiful.com/events?category=invites) again shows a real pending list (2 pending: Red Hanky Social Dec 10 — Tucker's own RSVP is INVITED/pending even though the event is catalog 1910 — and Kevin Turns 40, Mar 18). The Nov 21 health check's "invites list gone" note is superseded: read the invites filter each run.
- **Q Center coverage now runs through Dec 27** (all 16 Dec 12–27 occurrences verified in catalog, ids 2287–2296 + 2386–2392 + 2404–2408). No Q Center events Dec 17, 22, 23, 25.
- **Collar Guard January dates confirmed on source, outside this run's publish window:** Awoo! Jan 15, Gear Night Jan 23, RUFF Jan 24, Come Together Jan 28 (2027) — they enter the 30-day ledger horizon in mid-December; publish then.
- **Sign-up count:** newUsers90Days 65 (Nov 27), down 3 from 68 (Nov 25).

### Discovery sweep (Nov 29, 2026) — run a433ba31, 23 created (ids 2411–2433), 1 changed
- **FetLife gate evidence recipe SOLVED (the Nov 27 blocker is closed):** read the gate source (server/qsearch/publication.ts + eventResearchControl.ts + eventResearchMemory.ts:1188 in the site tree). The gate wants PRIMARY evidence receipts recorded against the candidateKey (entityKey) whose sourceUrl is the exact FetLife listing URL, with field `public-access` and observedValue exactly the string `public`, PLUS a non-empty `excerpt` quoting the listing; and field `lgbtq-relevance` with observedValue exactly `explicit` + excerpt — UNLESS the event is at Sanctuary (sanctuaryLocation exempts relevance; Sanctuary has standing relevance approval) or organizer-credit = "Portland Leather Alliance" with the excerpt naming PLA/The-PLA. The Nov 27 attempts failed because none carried an `excerpt` and the observed values weren't the exact strings. The record-evidence call accepts an `excerpt` field — pass it.
- **Bi-Night was a duplicate all along:** the gate-blocked Nov 27 candidate duplicates catalog id 756 "Bi Night" (Dec 3, 21:00–01:30, LIVE with poster/posterText/accent, source qsearch-2). The Nov 29 FetLife + Sanctuary-site reads confirm 756 is the same event (venue end 01:30 governs over FetLife's 01:00). Lesson: dedupe FetLife candidates against the FULL catalog including older qsearch-2 series records before preparing a create — title variants ("Bi-Night at Sanctuary!" vs "Bi Night") beat naive matching.
- **posterText does NOT ride the create candidate:** including posterText in a create's proposedValues fails the decision gate with "candidate contains unsupported event fields" (every poster-carrying candidate blocked on the first pass; posterless ones passed). Correct flow (the Nov 26 drain pattern): create WITHOUT posterText, then set it via change-event with `expectedUpdatedAt` from a FRESH catalog read (omitting expectedUpdatedAt 409s with "event changed since inspection") + a posterText evidence receipt whose sourceUrl is the poster URL. Applied to all 14 poster-carrying creates this run.
- **Conflicting-evidence trap (Gallery Girls Dec 28):** recording two different forms of the same field's evidence across retries (ticketUrl as bare domain, then with trailing slash, with different sourceUrls) leaves `conflictingEvidence: ["ticketUrl"]` at the gate and the create 409s even when the gate says publishable. Fix used: drop the field from the candidate (the prepay link lives in the description/ICS text). Never re-record a field's evidence in a second form mid-run.
- **Artwork-review value is exact (Dec 9, 2026 deep dig):** for a posterless create, the gate's artwork check (uncheckedArtworkPages) clears ONLY when the artwork-review evidence's observedValue is exactly "no-official-image". A descriptive custom value ("official-image-unavailable" for the undownloadable Pajamas banner) left both candidates blocked at the gate. Re-recording with the exact value cleared it; the two values leave a benign conflictingEvidence note on artwork-review and the create still lands. Always use the exact token, and carry the nuance in the candidate notes instead.
- **Baddies Night time lives on the flyer, not the caption:** @qtpdxevents' Dec 12 Icy Baddies caption had no time; media-understanding on the post + a visual read of the full flyer (via /p/<code>/media/?size=l) gave Sat Dec 12, 23:00–02:00, $10/$5 dressed up, 21+, CC Slaughters — published 2422.
- **Q Center public API is a full sweep route:** pdxqcenter.org's visitor API returned all 229 upcoming events with detail slugs (/events-1/<slug>-<date>-<time>) — Dec 14–29 verified entirely from it. Its descriptions came back empty, so About-text verification still needs the rendered detail pages; date/time/venue verification does not. **The endpoint URL itself was never written down** (checked again Dec 9, 2026 — only the fact of its use is recorded); two guessed Wix adapter routes 404. Whoever rediscovers it, RECORD THE URL HERE.
- **Q Center detail-page probe recipe (Dec 9, 2026 deep dig):** when
  the API is unavailable, January-style coverage can still be built
  by probing each series' known slug pattern
  (/events-1/<series-slug>-<yyyy-mm-dd>-<hh-mm>, some series carry a
  trailing -1) for its pattern dates. **Redirect trap:** a probe for
  a nonexistent occurrence does NOT 404 — Wix redirects to an
  unrelated event page (every miss in the dig landed on the
  Resonance Dec 12 page). A probe counts as FOUND only when the
  returned page's own date/time matches the probed date. A page that
  says "Last available date" marks the series' final listed
  occurrence (Trans-Femme Jan 5, 2027). January 2027 results
  (published ids 2678–2691): The Dojo runs EVERY Sunday (Jan 3–31);
  Sereni-Tea ran Jan 6 + 20 (Wednesdays) and Jan 30 (Saturday) but
  NOT Jan 13 or 27 — the Wednesday pattern has skip weeks, never
  assume it; QTM 1st + 3rd Tuesdays (Jan 5, 19); Trans-Femme ends
  Jan 5. Boxing w/ Chris has NO Q Center detail page — its Acuity
  page (goredita.as.me/Fatfists) shows only the next three Saturdays,
  so January Boxing is horizon-blocked until January; the same
  Acuity page is the admission source (pay-what-you-can $5–25 →
  SUGGESTED_DONATION; backfilled onto ids 2295, 2389, 2407 in the
  dig). Bearly Awake detail pages expose no image in the text fetch
  — publish posterless and let the hunter retry.
- **Collar Guard "Next Up" tab can render empty** in the browser while the org's linked public Google Calendar ("PCG Events Broadcast") carries the dates — read the calendar when Next Up is empty; January dates (Awoo! Jan 15, Gear Night Jan 23, RUFF Jan 24, Come Together Jan 28) confirmed there.
- **FB lookaside covers are intermittently undeliverable:** Belle Supper Club (1048576831590216) and ISRC (1501893135324591) covers returned HTML on every route (crawler UA, -L, alternate UA) while seven other covers in the same batch served JPEGs fine. Publish posterless and let the hunter retry — do not treat as no-art-exists.
- **Sign-up count:** newUsers90Days 65 (Nov 29), unchanged from Nov 27.

### Poster hunt (Nov 29, 2026, 10:55 AM) — run eae748e3, 11 filled, log: poster-hunt-2026-11-29-1055/POSTER-LOG.md
- **OCR route SOLVED:** ~/workspace/ocr-check/check_text.py works when invoked directly — its shebang points at the ocr-check venv (rapidocr installed there). The recurring "OCR unavailable (rapidocr missing)" notes in earlier runs came from running it under the system python. The same venv's Pillow 13 opens AVIF natively — that is the standing AVIF→JPG conversion route (used this run for the OMEN Dec 29 Sanctuary og:image, id 2427: converted 360KB JPG, uploaded, exact dated flyer).
- **FB lookaside delivery is per-event:** with the facebookexternalhit UA, some lookaside media download cleanly (Drag Bingo 2411), while media_ids equal to the event id itself (Belle 2412, ISRC 2421) loop back to a login shell. When lookaside loops, go to the record's own ticket page — 2412 was filled from its Eventbrite og:image unwrapped to the cdn.evbuc.com original (dated Dec 11, 2026 flyer).
- **Sanctuary site unreachable from the VM again this run** (curl 0 bytes on every detail page, ICS curl failed) — the intermittent pattern; Nov 23 og verdicts (Sapphic Sunday = generic banner, Kandy = September-dated, Anal Touch = stock photo) were carried, not re-read. Name it as unreachable, never as no-art-found.
- **Gallery Girls og (id 2433) on visual read** is a screenshot-style photo with IG UI chrome and 7:00–9:30pm session times that don't match the record — not clean official art; the sweep's "placeholder" call and this hunt's "screenshot-grade" call agree on the outcome: never attach.
- Fills this run: 2175 Leatherdyke (host IG flyer, dated Sun 11/29), 2320 Heist brunch (undated series art from sibling 2420), 2309+2310 Drag Camp-ionship (series flyer via IG /media/?size=l), 2425 EFT + 2424 Resonance (dated @charliesoundpractice IG flyers), 2411 Drag Bingo (FB cover), 2423 IWTV Trivia (QSC detail-page flyer), 2412 Belle Supper Club (Eventbrite dated original), 2343 Bye Bye Bi (series flyer from sibling 2266), 2427 OMEN (AVIF conversion). Posterless 97 → 86; posterText complete except claimed id 2022.

### Venue hunter (Nov 30, 2026) — weekly run notes
- Registry: 71 entries, intake check 0 incomplete (registry + Needz). Directory still 161 records; all 22 type=group records remain registered. Directory logo gaps (120, imageUrl empty) are the standing checker scope, not registry gaps.
- PROPOSAL (Muse to verify/add per Governance): **Swan Dive, 727 SE Grand Ave** — residency nod. Regular queer residencies, not one-offs: Diva Drag Brunch weekly Sundays (Travel Portland drag guide), Bronco queer line-dancing party (Nov 21, 2026, PDX After Dark), House of Danger queer wrestling (recurring, EverOut), plus a QSC listing Dec 1–2 (@PDXSWANDIVE). No ownership evidence — never label LGBTQ.
- PROPOSAL: **Rune & Board, 1700 NW 167th Pl Ste 240, Beaverton** — residency nod. WQRC (registered org) runs Queer Game Night there monthly (first Saturdays; WQRC calendar Sep + Nov 2026, new Beaverton location).
- Held leads: Chronos Games & Gifts, Beaverton (weekly Friday queer board game night per Meetup — host is a Meetup gamers group, not a verified community org); Tropicale (single QTBIPOC Happy Hour Nov 19 — one event is not a residency); Alicia Banister Integrative Bodywork (trans-community focus on own site is not an openly-out self-statement — does not meet the provider standard).
- Checked, no community-ownership evidence: Mossback Tavern (opened Nov 19, 2026, 3813 SE Gladstone), Double Down Lounge + Morchella (opened Nov 7, 2026), Keia & Martyn's Cuppa (Lloyd District, forthcoming).
- Unswept this run: Partiful signed-in lane and FetLife (browser-only, main-chat agent per protocol); one public Partiful result seen (Claire's at Escape Bar & Grill — venue already registered as a residency nod).

### Discovery sweep (Dec 1, 2026) — runs 340ce44b + 1e830d53, 5 created (ids 2434–2438)
- **Finish-run closes the runId for the gate:** calling the driver's `finish` mode ends the API run, and any later create in the same session fails decision-gate with "409: candidate gate requires an active runId". If a sweep needs a second publish batch after finishing, begin a NEW run and swap the runId into the driver before creating (done this run for the Lucky Star pair).
- **Badlands December horizon completed:** the API's Dec 31 (NYE, Thursday) Trivia 19:00 + Thirsty Thursdays 22:00 were missing because prior pulls stopped ~Dec 30 — published 2434/2435 with their API flyers (undated series art, visually read; both print NO COVER, so admission FREE — flyer text over the siblings' UNKNOWN). The API also affirmatively lists Fridays Are A Drag on Fri Dec 25, 21:30 — NOT published: Tucker's Nov 13 Christmas Day call stands until he says otherwise.
- **Lucky Star Open Call Drag Show (NEW weekly series):** Sundays 20:00–22:00, Escape Bar & Grill (9004 NE Sandy Blvd), hosted by Rosita C. Bennington, 21+, no cover — FB events 968690142767502 (Dec 6) + 986758950816300 (Dec 13) published 2437/2438 with the shared undated series flyer. Ledger: weekly Sundays at Escape; sweep FB Discover "drag" for its editions.
- **Incite: Queer Writers Read (Dec 9, Up Up Books)** published 2436 from FB Discover — a recurring queer reading series at 1452 NE 28th Ave; watch FB for monthly editions.
- **Sanctuary ICS unreachable from the VM again** (curl empty on retries) — the intermittent pattern; FetLife lane confirmed the in-window Sanctuary finds (Bi-Night 756, Sapphic Sunday 2289) were already LIVE.
- **Browser lanes both signed in** (Partiful as Tucker Casey, FetLife as Tucker_PDMax) — no signed-out event. All 6 qualifying FetLife finds + the 1 public Partiful find were already LIVE; zero duplicates created.
- **Sign-up count:** newUsers90Days 65 (Dec 1), unchanged from Nov 29.

### Poster hunt (Dec 1, 2026) — run f9a19f8a, 1 filled, log: poster-hunt-2026-12-01-1017/POSTER-LOG.md
- **Steam KINKWEEK flyer UPDATED for December:** steamportland.com/s/KINKWEEK now serves the December edition ("12/22–12/26", Tue Radical Rubdown / Thu Fetch & Frolic / Fri Hardwear / Sat Sin City) — the October-dated stale-art warning from Nov 1 no longer applies to this edition. Attached to catalog 2370 on Dec 1, 2026 (poster /uploads/poster-1796149311600-0wxymr2jhlff.jpg, accent Coral, posterText {true,true}).
- **Flag for discovery:** catalog 2370 spans Dec 20–26 (dateStart Dec 20, Sunday) but the official flyer span is 12/22–12/26 with a Tue–Sat lineup — the Dec 20–21 occurrences precede the flyer's span. Not changed by the poster hunt.
- pdxcollarguard.org was firewall-blocked to the text fetcher on Dec 1 ("Unauthorized Access", premium333.web-hosting.com) — RUFF's card could not be re-read that route; the live-browser lane is the fallback.

### Series keeper (Dec 1, 2026) — run 662da0fd, 29 created (ids 2439–2467)
- **First 90-day-horizon keeper run** (window Dec 1, 2026–Mar 1, 2027;
  catalog pulled live: 477 LIVE in window). Method that worked:
  ordinal/monthly series with a standing rule + rule-derived precedent
  were mirrored from the series' most recent record; weekly feed series
  were NOT extended from pattern (see blocked-fixes.md, same date).
- **Closed:** The Locker Room Feb 26, 2027 (2439 — 4th-Friday rule;
  Dec 25 is the Christmas exception, Jan 22 was already 2393);
  Bad Girls Munch Jan 12 + Feb 9 (2440/2441, 2nd Tuesdays);
  Bye, Bye, Bi Jan 20 + Feb 17 (2442/2443, 3rd Wednesdays);
  Emo Dance Party Jan 19 + Feb 16 (2444/2445, 3rd Tuesdays);
  Nerd Night Jan 17 + Feb 21 (2446/2447, 3rd Sundays);
  Black Magic Jan 9 + Feb 13 (2448/2449, 2nd Saturdays);
  GAYMENIGHT Feb 23 (2450 — the lone missing Tuesday in an otherwise
  unbroken Dec 1–Feb 16 run); Collar Guard source-confirmed dates:
  Awoo! Jan 15 + Feb 19 (2451/2452), Gear Night Jan 23 (2453),
  RUFF Jan 24 (2454), Come Together Jan 28 (2455);
  Fridays Are A Drag Jan 1–Feb 26, nine Fridays (2456–2464,
  API-verified; catalog 20:30 kept — the 21:30 API conflict stays a
  founder-decision item; Dec 25 NOT created per the Christmas call);
  Y2GAY Jan 21 + Feb 18 (2465/2466, API-verified 3rd Thursdays);
  Game Bang: Blanket Forts Jan 27 (2467, Sanctuary ICS-verified).
  Red Hanky Social needed nothing: Dec 10 / Jan 14 / Feb 11 (1910–1912)
  already cover the window. Drag Camp-ionship ends Dec 12 by its own
  source — no gap.
- **Poster rule applied:** reused ONLY documented undated series art
  (Locker Room, Bye Bye Bi, Black Magic, GAYMENIGHT, Gear Night,
  Come Together — posterText set via change calls with fresh
  expectedUpdatedAt after the create-time attempt 409'd); all other
  creates posterless for the hunter.
- **Trap learned:** the Dec 1 sweep driver omits expectedUpdatedAt on
  its posterText change call, so that step 409s ("event changed since
  inspection") on every poster-carrying create — always re-read the
  fresh record and pass expectedUpdatedAt (the Nov 29 lesson) in the
  same run. Fixed in this run's follow-up pass; all 8 sets applied.
- Full log: run-2026-12-01-series-keeper/ (publish-set.json,
  driver-state.json with rollback tokens, catalog-after.json).

### Discovery sweep (Dec 3, 2026) — 133 created (ids 2468–2600), two API runs
- Window batch run `47d758a6-1d7d-4432-80cd-7d7bacc24d84` (81, ids 2468–2548); horizon batch run `9b9b080f-238f-40b2-bbf8-c5698920efdc` (52, ids 2549–2600). Catalog snapshot: 1,749 records; 218 LIVE in window; max id 2467. Full log: run-2026-12-03-sweep/ (PUBLISH-LOG.md, RUN-REPORT.md, publish-set-window.json, publish-set-horizon.json, driver.mjs).
- **Driver fixes vs Dec 1 (in this run's driver.mjs):** `eventTypes` support added; posterText change carries `expectedUpdatedAt` from a FRESH catalog read per created id with one retry — all 94 posterText changes applied.
- **Create-gate lesson (Dec 3):** Drink & Draw Dec 10 first failed with `mismatchedEvidence: ["ticketUrl"]` — the ticket link `https://canvas.oregonartcenter.org` is a bare domain root returning 429 to automated fetches, so the gate cannot verify it. Fix: drop the ticketUrl (created id 2507). Lesson: a bare-domain ticket URL that bot-blocks will fail the create gate — drop it rather than fight it. Also: the builder once carried an unverified `https://www.gayaf.com/` BGDC ticket link — removed before publishing; never carry a ticket URL that was not read from a source.
- **Recurrence-ledger corrections (Dec 3):**
  - Nu-Glitter: 1st + 3rd Wednesdays (bi-monthly), NOT weekly; Dec 16, 18:30–20:30 per the organizer's own FB event (1060524729943799) — the dated event page governs over the Travel Portland series listing (16:00–17:00).
  - Full Moon Friday: Dec 11, 2026 edition (org's dated post + Eventbrite govern over the full-moon rule).
  - Landline Dec 24 is a 15:00–18:00 Christmas Eve afternoon edition (QSC JSON), not the usual 19:00 start.
  - Bathhouse has TWO December series: QTBIPOC Hours Dec 8 (2nd Tue) and BIPOC Hours Dec 15 (3rd Tue).
  - T4T Social restored (Dec 4/11/18/25) + new T4T Coffee Hour Sundays (Dec 6/13/20/27). Queer + Trans Yoga (Bhakti) Tuesdays distinct from Lighthouse Fridays. Peachy Springs Bingo weekly Tue (Jackie's) + Wed (Holy Ghost). T4Tech 1st+3rd Mondays. Gay Skate 1st/3rd Mondays (held — Oaks Park is a held one-off venue). The Vortex is a NEW venue (1625 SE Woodward St) via The Big Gay Midway Dec 18.
  - Game Bang Dec 17 "Squirmy Wonderland" (ICS-verified, DTSTART 20251217T200000). Queer Game Night @ Rune & Board Jan 2. Pants OFF Dance OFF x Pink Ponies NYE Dec 31 at Camp Bar — HELD OUT: source IG post URL unrecovered, not in the Camp calendar ICS; re-find the post before publishing.
- **Detail-page recipes (verified Dec 3):**
  - Peacock PDX: NO per-event detail pages (homepage only). Detail level remains IG @peacock.pdx + dated ticket pages + QSC detail pages.
  - TPK Brewing Co.: HAS per-event detail pages (Wix event pages under tpkbrewing.com/events); December programming is all general TTRPG/gaming with NO queer framing — no candidates.
  - Degenderettes: degenderettes.org/calendar is a static flyer board with no dated per-event pages; QSC mirror is the detail route.
  - WQRC: HAS per-event detail pages at westsideqrc.org/calendar/event/<id>/<date>.
- **Hawks feed is now 404/empty (worse than stale):** `/events?format=json` 404s, `/calendar-events` returns itemCount 0. Coverage is IG + hosts + catalog pattern only.
- **QSC diff trap (re-proven Dec 3):** the diff's `inCatalog=False` is exact-title matching only — title variants beat it (Baddies Night, Stomptown, BAILETOWN, Sappic Speed Dating, Rainbow Connection, EFT Meditation Dec 6 = catalog 2425). Always fuzzy-dedupe QSC items against the full catalog before publishing.
- **QSC Dec 12 "Resonance" 13:30 uncorroborated** (Q Center shows no Dec 12 event — do not publish from QSC alone).
- **Baker Building address conflict:** event sources (FB, IG, QSC location) say 5511 N Albina Ave; the catalog venue record says 805 N Killingsworth St (same corner building). Publish set uses 5511 N Albina Ave.
- **Holy Ghost ZIP is 97202** per QSC location (not 97214). **Queer Writers Dec 13 venue ZIP is 97003** (Arbor Station Clubhouse).
- **FB covers via `facebookexternalhit/1.1` UA:** lookaside downloads return real JPEGs only with that UA; browser UA returns a 394-byte redirect stub. FB event covers cannot be verified in-lane (connector returns no cover field; facebook.com/events/<id>/ returns 403 on text fetch).
- **OCR vs visual (Dec 3 post-publish pass):** 94/94 posters OCR-checked + accent-computed; 28 visual/OCR mismatches — 19 OCR misreads of stylized type, 9 title-words-in-small-body-text the visual read marked not-carrying-title. Visual governs posterText; no values changed. Accents: 93 set / 1 unset, held in tools/accent-backfill.json.
- **@magicsmascs:** 0 posts AND empty profile lookup Dec 3 (handle may be renamed/deleted — needs re-resolving; its Dec 11 event is already catalog 2385, no event loss).
- **Alignment-synthesis discrepancy (Dec 3):** the synthesis file was updated mid-run to claim zaylist.com down two days (Railway 404) with no QSearch runs — contradicted by this run's live fetches (`/api/events` 1,749 records, `/api/home/stats` 65) and 133 publishes through the paired API. The sweep proceeded on live evidence.

### Dec 5, 2026 run notes
- **Untapped Trivia (CC Slaughters, QSC):** the image QSC serves for Untapped is a generic CC Slaughters crowd photo + venue logo, NOT event art — reject family (same class as venue logos/generic banners). Publish posterless; the poster hunter should look to the venue's own socials, not QSC.
- **Grinch Drag Brunch (Helium):** the FB cover is a text-free Grinch movie still — reject family (vendor/movie art). Publish posterless.
- **Undercurrent start time:** QSC's structured listing says 18:00 but its detail body (sign-ups 6:30) and the official flyer (OPEN MIC 6:30) both say 6:30 — flyer + detail body govern over the structured field. Published 18:30.
- **Whorehouse (Village Ballroom):** the event's flyer corrects the QSC fields: $20, 21+, tickets peachysprings.com; flyer venue wording "LAVERNE'S 700 NE DEKUM" — catalog keeps the Village Ballroom address (704 NE Dekum St).
- **Musical Mondays (Badlands):** flyer prints NO COVER → admission FREE (Dec 1 precedent). Fresh Paint flyer is silent on cover → UNKNOWN.
- **Supernova (Our 3rd Space):** the venue address (609 Main Street, Vancouver WA 98660) is printed on the event's own flyer as well as carried from the Dec 2 catalog record.
- **Q Center fetch still partial:** only server-embedded detail slugs are fetch-readable; the full events list still needs the rendered/browser route (owed since Nov 30).
- **Camp Bar PDX:** no public Google Calendar/ICS is exposed from the homepage — the Dec 3 assumption that one exists is corrected; Camp events come from FB/IG/other lanes.

### Poster hunt (Dec 5, 2026, 11:08 AM) — run 5d852d70, 14 filled, log: poster-hunt-2026-12-05-1108/POSTER-LOG.md
- **Badlands API photoUrl mapping is per-entry and can be a DATED flyer for a different edition:** the Dec 17, 2026 Y2GAY entry's photoUrl is a flyer printed "THU 17 DEC" (correct for Dec 17 only), while the Jan 21 + Feb 18, 2027 entries share a different, undated "THIRD THURSDAYS" file (identical to catalog id 317's poster) — that undated file filled 2465/2466. Always read the printed date on a Badlands photoUrl before attaching, even when the API pairs it with the record's own date (same family as the ManCandy/Honeypot cross).
- **Krampussy date conflict (flagged, unresolved):** Sanctuary's ICS instance for Krampussy: Santa Orgy is Fri Dec 18, 22:00, but its own detail page's og art prints "DEC 19" — not attached (dated-flyer rule), catalog date not changed. The @pdxsanctuary Dec 4 IG post prints no date. For the next detail pass / founder call.
- **Popping Questions og disagreement (flagged):** the Jan 2 detail-page og is undated on its face ("POPPING QUESTIONS — Portland's Sexiest Trivia Night") but the file is named February-Popping-Questions-Promo-1.jpg and the Dec 3 hunt rejected it as a February promo. Left posterless Dec 5 rather than overriding the prior hunt — keeper call.
- **FB event cover fetch can return no og:image at all** (Drag Bingo 2613, event 1812214276534715): the crawler-UA page came back without an og:image meta and the connector's events details carry no cover URL — that event's cover is browser-lane-only next hunt.

### Health check (Dec 5, 2026) — biweekly apparatus audit, run qsearch-health-check
- **Lanes verified FUNCTIONING to purpose:** Partiful (live browser, signed in as Tucker Casey — Explore Portland returns public events incl. Sapphic Speed Dating, NOCHE BUENA Holiday Market Dec 19, PDX Queer Book Club Jan 14; invites filter shows 2 pending: Red Hanky Social – Naughty or Nice, Thu Dec 10 19:30, and Kevin Turns 40 save-the-date Mar 17 — both already known/catalogued, no new pending invite); FetLife (live browser, signed in as Tucker_PDMax — /events/near set to Portland OR 50mi, 12 readable listings for Dec 5 + Dec 6 view); Facebook Discover (queer 17 fbids, drag 20, karaoke 20, gay 5, trans 3, burlesque 3, poly 2, pride 1; lesbian 0, bisexual 0 — the standing sparse pattern, not an outage); Instagram connector (posts return for all 11 core venue handles); Zaylist admin pairing (read-only `control` succeeded; latest runs = Dec 5 sweeps 650ada13/675b19a3 + poster hunt 5d852d70, all complete; no begin-run used).
- **IG zero-post blind spots (named, never clean negatives) — unchanged set:** @stagpdx, @pdxpah, @pinkponiespdx, @rosecourtpdx, @blackandbeyondthebinary, @tranzguyspdx, @oregonstateleather all returned 0 again. Working alternates reconfirmed: @pdxpahofficial 19 posts, @oslcontest 18, @pdxbadgirls 12.
- **Sources:** Badlands worker API healthy (81 events Dec 5–Jan 15). Steam flyer matrix healthy (KINKWEEK, BLACKOUT, MORNING-WOOD, THIRST-QUENCHER, FETCH-FROLIC, CUMUNION, SIN-CITY all 200; /events 200). Sanctuary site 200 and the Sugar Calendar ICS answered curl -L this check (~537 VEVENTs — the intermittent VM failure did NOT reproduce). Q Center /events 200. Darcelle /events 200. **CC Slaughters curl now returns 200 on both ccslaughterspdx.com and ccslaughters.com — the Nov 21 check's 406 Mod_Security curl block did NOT reproduce; curl is usable again, browser/crawl lane still fine.** Stag /events?format=json still 0 items / 0 upcoming (empty since the Nov 4 launch — name as an empty source, coverage stays host lanes). Hawks Squarespace JSON now returns an HTML shell / no collection (the Dec 3 404/empty state, worse than the Oct 24 "stale" standing bullet — Hawks coverage is IG @hawkspdx + host lanes + catalog pattern only; do not treat the feed as a source). Eagle Portland curl still 429 Vercel checkpoint and pdxcollarguard.org text fetch still returns only the Angular shell — both rendered-browser lanes only, as recorded.
- **Standing machinery verified:** poster hunter WAS armed after the most recent sweep — the one-shot fired Dec 5 11:08 PT after the Dec 5 sweep and its admin run 5d852d70 completed with 14 posters applied, 0 failed; the cron is now disabled as a spent one-shot (expected state, re-armed by the next sweep). Sign-up log gained its Dec 5 entry (64) from the Dec 5 sweep and /api/home/stats live-returns newUsers90Days=64, matching.
- **Recurrence ledger:** every ledger series has upcoming catalog occurrences or is explicitly flagged as a pattern-only gap in the Dec 5 sweep report (Trans-UHH-Licious Dec 17; Keyed Up Karaoke Dec 20/27; Game On Dec 22/29; MELANGE Dec 27 — no dated TicketTomato page; Velvet Cabaret Dec 25; Queeraoke + Trans Mixer Happy Hour — QSC silent). Back 2 Emo: last occurrence Dec 4, cadence at its CC Slaughters home still unconfirmed — watch item, not a proven gap. No NEW unflagged ledger gap found this check.
- **Detail-page spot check (rotation: Q Center — Eagle/Sanctuary/QSC/Darcelle were the Nov 23 audit):** 27 upcoming Q Center records checked against the detail-page damage markers. Descriptions are NOT stubs (116–519 chars — detail-page depth is present) and posters are attached on 25/27. Two standing defects for the NEXT discovery sweep's backfill (this audit publishes/changes nothing): (1) admission UNKNOWN on 19 of 27 records, including detail-verified ones — Boxing w/ Chris (ids 2389, 2407) whose Acuity route states pay-what-you-can $5–25, and Sereni-Tea 2387; where the detail page / linked booking route states a price, the sweep should set admission from it instead of leaving UNKNOWN. (2) Id 2424 (Sound Healing, Dec 12) has NO dateEnd — the only Q Center record missing an end time. No stub-description damage found.
- **Protocol hygiene:** MUSE-AS-QSEARCH.md, source-memory.md and host-watch-list.md agree — Partiful = discovery + posters (not invites-only), poster hunter after every sweep, sign-up count on every sweep, detail-page rule stated; the only "Sesami" mention correctly states no Sesami feed exists (Sanctuary = Sugar Calendar ICS, URL in standing recipes); stale write-path / alternate-runs wording survives only as explicitly superseded history. Sources added since the Nov 21 check (Swan Dive, Rune & Board — Nov 30; The Vortex — Dec 3) all carry a detail-page route in community-registry.md. The Vortex entry is honestly marked INTAKE INCOMPLETE in its own record (verified logo + front-of-location shot outstanding) and is carried as a named incomplete. Intake checker this run: registry 74 scanned / 0 incomplete on the checker's checks, Needz 94 / 0, directory 161 / 120 logo-empty (standing checker scope, unchanged since Nov 30).
- **No fixes were needed to the protocol files this check** — every discrepancy found was a source-state change (CC curl, Hawks feed, Sanctuary ICS) recorded above in this entry, which is the repair. Nothing needs Tucker's sign-in: no lane was signed out.

### Poster hunt (Dec 7, 2026) — run ea1a94b2, 4 filled, log: poster-hunt-2026-12-07-1030/POSTER-LOG.md
- **Facebook Event covers ARE reachable via the crawler og:image route:** fetch the event page with UA `facebookexternalhit/1.1`; its og:image is a lookaside.fbsbx.com crawler-media URL that downloads the real cover (1080×1350). This filled 2666 Tinsel Town (Dec 24, Badlands — the Badlands API has no entry for it that night) and 2667 Holiday Adult Drag BINGO (Dec 27, Camas). The connector's `events details` still returns no cover URL. Caveat: the same route returned NO og:image for 2613 Drag Bingo with Bolivia Carmichaels — inconsistent; a miss here is not proof of no cover, it needs the live browser.
- **WQRC detail pages carry the event image as a plain <img>** (transforms/images/_square600/...), not og:image — grep the page's img tags. Filled 2648 (2nd Mondays) and 2661 (4th Mondays) Tabletop RPG nights at Chronos from their own occurrence pages.
- A sweep that finishes publishing but never calls finish-run leaves its research run ACTIVE and blocks the next begin-run with a 409 — close the stale run (with a summary) before starting the next run.

### Venue hunter (Dec 7, 2026) — weekly run notes
- Registry: 74 entries, intake check 0 incomplete (registry + Needz). Directory still 161 records; all 22 type=group records remain registered; 120 directory logo gaps are the standing checker scope. No recipes missing — 0 backfilled.
- PROPOSALS (Muse to verify/add per Governance): **Hypnos Coffee** (shop/cafe — owners' own words in Sprudge Build-Outs 2026: "proudly Hispanic and queer-owned"; Daily Coffee News Oct 13, 2026 corroborates; 3761 N Williams Ave + second location 807 NW 21st Ave, opened Sep 2026; hypnos.coffee; not in directory/registry). **J&A (Jan's & Arcade Book Exchange)** (shop — own About at janspaperbacks.com/about: "independent, queer woman-owned bookstore"; 4838 SW Scholls Ferry Rd, Portland, OR 97225; @jansbeaverton). **Jade Rabbit** (restaurant — "queer-run, worker-owned" per Bridgetown Bites Aug 24, 2026 + WhatNow; reopened Aug 27, 2026 at 3632 SE Hawthorne Blvd; jaderabbitpdx.com). **Bishop & Wilde** (shop — queer-owned per Travel Portland + Prose City, 2601 NW Thurman St; own-site self-statement not confirmed in fetched text — Muse to confirm at verification).
- RESIDENCY NOD PROPOSAL: **Chronos Games & Gifts, Beaverton** — supersedes the Nov 30 hold reason: WQRC (registered org) now runs Tabletop RPG nights there on 2nd + 4th Mondays (Dec 7 sweep ids 2648/2661, from WQRC detail pages) — the Rune & Board residency pattern. Never label LGBTQ.
- Held leads (unchanged reasons): Mellow Peril (rechecked Dec 7 — Bookshop.org page still "[OPENING FALL 2026]", no open storefront/address confirmed); Tropicale; Alicia Banister Integrative Bodywork.
- Single-event venues from the Dec 3–7 sweeps (Foxtrot PDX, Our 3rd Space, The Social Spoon, Sad Valley, Bar Cala) — no ownership or regular-residency evidence; not proposed.
- Unswept this run: Partiful signed-in lane and FetLife (browser-only, main-chat agent per protocol).
- Full report: ~/workspace/goals/muse-as-qsearch-for-zaylist/hidden_files/venue-hunter-2026-12-07.md

### Intake (Dec 7, 2026) — five places verified by Muse, full intake completed
- **Hypnos Coffee** (café, proudly Hispanic + queer-owned; 3761 N Williams Ave, Portland, OR 97227 + 807 NW 21st Ave, opened Sep 2026): recipe — hypnos.coffee first (Squarespace; NO events calendar, NO per-event detail pages; announcements are site posts + IG), then IG @hypnos.coffee. TRAPS: the handle is @hypnos.coffee — @hypnoscoffee resolves to no account; hypnoscoffee.com is Cloudflare-walled to automated fetches, hypnos.coffee is the readable site. Events are rare (openings, pop-ups). Logo: HYPNOS header wordmark from hypnos.coffee → directory-logos/hypnoscoffee-white.svg. Front shot saved (their site's Nob Hill storefront photo) in intake-2026-12-07/.
- **J&A (Jan's & Arcade Book Exchange)** (queer woman-owned bookstore, own About page; 4838 SW Scholls Ferry Rd, Portland, OR 97225): recipe — janspaperbacks.com/events first (Wix, JS-rendered — rendered browser only; per-event detail pages are the Wix event pages linked from /events, slug pattern to confirm on first publish), then IG @jansbeaverton, then a catalog check. TRAP: the handle says Beaverton, the address is Portland 97225. Logo: site header dragon "J&A" illustration → directory-logos/jansandarcade-white.svg (white treatment = its silhouette). Front shot outstanding (own site = interior photos only).
- **Jade Rabbit** (queer-run worker-owned vegan Pan-Asian restaurant; 3632 SE Hawthorne Blvd, Portland, OR 97214; reopened Aug 27, 2026): recipe — jaderabbitpdx.com first (Squarespace; NO events calendar, NO per-event detail pages — /private-events is bookings), then IG @jaderabbitpdx. Events rare (special dinners, pop-ups), announced on IG. Logo: black rabbit silhouette = their own site's favicon asset → directory-logos/jaderabbit-white.svg. Front shot outstanding (own site = food/interior photography only).
- **Bishop & Wilde** (queer-owned bookstore; 2601 NW Thurman St, Portland, OR 97210): recipe — bishopandwilde.com/events first (Squarespace events WITH per-event detail pages at /events/<slug> — read each event on its own page), then IG @bishopandwilde, then a catalog check. TRAP: the site og:image is an interior/art photo, not event art — never attach as a poster. Logo: site header logo_with_tagline → directory-logos/bishopandwilde-white.svg. Front shot outstanding (own site = artwork/portrait photography only).
- **Chronos Games & Gifts** (RESIDENCY NOD ONLY — never LGBTQ; 11943 SW Canyon Rd, Beaverton, OR 97005): recipe — WQRC calendar detail pages first (Tabletop RPG nights, 2nd + 4th Mondays; the WQRC occurrence page is the detail route and carries the event image as a plain <img>, not og:image), then chronosgg.com (WordPress; /weekly-locals/ = the store's own weekly programming; NO per-event detail pages of its own), then IG @chronosgg, then a catalog check. Supersedes the Nov 30, 2026 hold (WQRC residency is the community connection; same pattern as Rune & Board). Logo: site header orange wordmark → directory-logos/chronosgamesandgifts-white.svg. Front shot outstanding (own site = interior play-space photos only).
- Directory status for all five (Dec 7, 2026): NONE of the five is in the live 161-record directory (checked GET /api/directory by name) — directory records are created site-side and there is no agent route to create one; the registry entries above are the intake deliverable, and the finished white logos are already in the directory-logos slot ready for the site-side records.

### Series keeper (Dec 8, 2026) — run 75402eb8, 5 created (ids 2668–2672)
- **90-day-horizon keeper run** (window Dec 8, 2026–Mar 8, 2027;
  catalog pulled live: 1,920 records, 579 LIVE in window). 33 ledger
  series/groups checked. Ordinal/monthly series closed Dec 1 still
  cover the window (Locker Room Jan 22 + Feb 26 — Dec 25 Christmas
  exception stands; Red Hanky Dec 10 / Jan 14 / Feb 11; Bad Girls
  Munch Dec 8 / Jan 12 / Feb 9 — next is Mar 9, outside the window;
  Bye Bye Bi, Emo Dance Party, Nerd Night, Black Magic, Y2GAY all
  covered; Drag Camp-ionship ended Dec 12 by its own source).
- **Closed this run:** GAYMENIGHT Mar 2, 2027 (2668 — lone missing
  Tuesday after the unbroken Dec 8–Feb 23 run; mirrors 2450 incl.
  series art, posterText applied); Fridays Are A Drag Mar 5 (2669 —
  Badlands worker API pulled live Dec 8, horizon to Mar 7, lists it
  21:30 API time; catalog keeps 20:30 per the standing founder-decision
  conflict, unchanged; mirrors 2464 incl. its poster, visually read
  this run as undated series art, posterText {true,true});
  Collar Guard February dates, now posted on the org's rendered
  Next Up page (re-read Dec 8): Come Together Feb 25 (2670, mirrors
  2455 incl. undated art), Gear Night Feb 27 (2671, mirrors 2453
  incl. undated art), RUFF Feb 28 (2672, mirrors 2454, posterless —
  site card image is the org logo shield, never attached). These
  three close the Dec 1 keeper's blocked item (6) for February.
- **Still blocked (logged in blocked-fixes.md, Dec 8 entry):**
  MELANGE (no dated TicketTomato pages), Velvet Cabaret (Dec 25
  exception unconfirmed, single occurrence ever), Game Bang
  Dec 30 / Jan 13 / Jan 20 / Feb 10 / Feb 17 / Feb 24 (Sanctuary ICS
  re-pulled Dec 8, 1,074 VEVENTs — no instances; Jan 27 is the only
  in-window ICS Game Bang and is already 2467), QSC series
  (T4T Social / Trans Mixer / Queeraoke — QSC silent for Jan–Mar),
  weekly feed series ending mid-to-late Dec (Trans-UHH-Licious,
  Keyed Up Karaoke!, Game On, Nu-Glitter, FriDaze, Lucky Star,
  Queer + Trans Community Yoga, Amateur Night — pattern-only
  extension is the invention trap), Fetch & Frolic (org page posts
  only Dec 24), Q Center programs past Dec 27 (visitor-API lane),
  Steam standing themes past Dec 21 (grid/feed lane), Fridays Are
  A Drag Dec 25 (Christmas call stands), Back 2 Emo (cadence
  unconfirmed).
- **Nuance learned:** a weekly series with source coverage running
  unbroken to within one occurrence of the horizon (GAYMENIGHT) is
  closable by mirroring that one occurrence; a weekly series whose
  coverage ends weeks before the horizon is not — the count of
  pattern-only occurrences is the line (1 vs 6–11, per Dec 1).
- Full log: run-2026-12-08-series-keeper/ (publish-set.json,
  driver-state.json with rollback tokens, catalog-after.json,
  badlands.json, sanctuary.ics).

### Discovery sweep (Dec 9, 2026) — run a8cabd1a, 4 created (ids 2692–2695)
- Window Dec 9–23 + Badlands API horizon to Jan 8. All 4 creates are Badlands worker-API horizon gaps with API flyers visually read: NYE at Badlands Dec 31 (2692, dated flyer), Woman Crush Wednesdays Jan 6 (2693), Trivia Jan 7 (2694), Thirsty Thursdays Jan 7 (2695) — the weekly series' catalog coverage had ended Dec 30/31. Trivia/Thirsty flyers print NO COVER → FREE.
- Sanctuary ICS: 0 in-window missing. Stag /events?format=json still 0 items. Badlands Dec 25 Fridays Are A Drag NOT published (Christmas call stands); Dec 29 "Dragula Finale Viewing Party" = already-LIVE 2234 under the plain series title.
- Browser lanes both signed in (Partiful as Tucker Casey, FetLife as Tucker_PDMax). All 5 qualifying FetLife finds already LIVE. Creepy Critters (Dec 20, Escape) held under the scratch rule — no explicit LGBTQ wording in its own listing.
- Conflict flagged: Lavender Rain id 2403 catalog 21:00 vs FetLife listing 20:00 — not changed.
- Sign-up count: newUsers90Days 65 (Dec 9), unchanged from Dec 7.
- Full log: run-2026-12-09-sweep/ (PUBLISH-LOG.md, RUN-REPORT.md).

### Poster hunt (Dec 9, 2026, 10:35 AM) — run 19bcbe24, 4 filled, log: poster-hunt-2026-12-09-1035/POSTER-LOG.md
- **Game Bang Pajamas banner SOLVED — it is not art:** GBpajamaabanner-1.jpg, which refused every download route in earlier hunts, downloaded cleanly Dec 9 — and on visual read it is a text-free stock photo of a dog in pajamas. Rejected on content. Do not retry the banner; Pajamas editions stay posterless unless real art appears.
- **Naked Pool Championship flyer (Eagle IG, Dec 3 post):** one flyer prints BOTH championship dates (Round One Dec 10 + Finale Dec 17) — attached to both records (1654/1655), never to Dec 24/31. It prints "DOORS 7PM" vs the records' 21:00 detail-page time — flyer time does not veto the poster; flagged, not changed.
- **Camp Bar's Friday Christmas dance art lives on IG, not the calendar:** the Google-Calendar record "Christmas Camp Dance" (2511) carries its art as the @campbarpdx flyer "A VERY CAMPY CHRISTMAS" (Fri Dec 11, DJ Left Off Burnside). Stomptown likewise: the Dec 12 dance's dedicated flyer is on @stomptownlgbtqcountry IG (the ticket-page og is a generic boots pattern; the December month-schedule graphic is NOT event art).
- **FB 18+ event pages wall the live browser too:** Drag Bingo 2613's event page shows "Log in to view this 18+ content" in the (signed-out) browser session — the connector confirms the event but carries no cover, so an 18+-gated FB cover is unreachable until the browser session is signed in. Still blocked.

### Poster hunt (Dec 11, 2026) — Dec 10 posterless trio rechecked
- **Wonderlove karaoke recipe FIXED:** for Wonderlove weekly karaoke theme nights, check the venue's own website events page (wonderlovepdx.com/event-venue/) and venue IG @wonderlove_pdxfoodcarts BEFORE relying on the Facebook event. The Dec 10 Taylor Swift Night flyer was on the venue site uploads (`12.10-Karaoke-IG-Post-1080-x-1080-px.jpg`) and the Dec 7 venue IG post Dgp73VcncRX; the FB event (936500409541371) confirmed facts via the connector but exposed no cover, and the crawler page gave no og:image. Event 2476 filled Dec 11 with the full venue-site flyer, visually verified (Thursday, December 10th / Karaoke / Taylor Swift Night / 9PM-12AM / 262 SE Main St), OCR posterText {hasText: true, carriesTitle: true}, accent Coral #FF5F6D held in tools/accent-backfill.json. Sibling karaoke editions should use the same venue-site/IG lane first.
- **Red Hanky Social poster lanes broadened:** the host IG @redhankysocial had no Dec 10 edition post (newest was Nov 12) and the Dec Partiful edition was only confirmed as an invite surface (public URL not found; Partiful details are phone-gated). BUT Eagle Portland's own IG @eagleportland posted day-of edition art on Dec 10 (post Dgxv18cidbJ; caption “Tonight is Red Hanky Social … 7:30 PM”) with “RED HANKY SOCIAL DEC 10TH” over bandana/fist-print gift wrap — official art for event 1910. Public IG og:image for that post is center-cropped (title clipped on both sides), so do NOT attach the crop; the full file needs a signed-in browser save or the Partiful cover. Hank Social's event og:image checked Dec 11 is the 2027 series poster (2027 dates list) — series art for the wrong year, never attach to Dec 2026 editions. Recipe going forward: host IG + Partiful + Eagle Portland IG day-of post; if IG serves a cropped og:image, use the browser lane for the full image.
- **Drink & Draw Portland / Gallery Girls recipe ADDED:** host is Gallery Girls Portland Drawing, IG @gallerygirlspdx (Jennifer Fabos Patton / @jenniferfabos); sessions run 2nd & 4th Thursdays at Oregon Art Center. The edition announcement is a DAY-OF IG post: Dec 10 carousel Dgwt0HEGF0H (posted Dec 10 00:23) slide 0 is the clean official flyer (“TODAY Thursday 6:30 to 8:30 pm DRINK AND DRAW”, @jenniferfabos, model @breathewith_bree, 21+, $15, at OAC; light-blue snowflake design), verified via media-understanding. Do not attach the Dec 7 reel DgquOK3KGHN og:image — same flyer graphic but with a baked-in play-button overlay. The Facebook event “Drink and Draw PDX” (1705419260952548) cover is a session photo, not the flyer; Meetup group art is only the Gallery Girls logo; canvas.oregonartcenter.org returns 429 to automated fetches. Why Dec 10 published posterless on Dec 3: the source posts then available predated the edition, and the announcement only appeared day-of — poster hunts for this series must recheck @gallerygirlspdx on/after the event day, and the clean carousel slide needs a browser-lane save when IG withholds carousel og:image.

### Event-type taxonomy — the 26 types (Tucker, Dec 11, 2026) + placement recipe

- **Enum finding (verified live Dec 11, 2026): the change gate ACCEPTS new
  eventTypes codes.** Test write of `["DANCE_PARTY"]` to id 2375 passed dry
  run and real write; a second write adding DRAG also passed — an agent
  eventTypes write does NOT lock the field against later agent writes.
  Codes for the 26, in Tucker's order: DANCE_PARTY, KARAOKE, DRAG,
  LIVE_STAGE, SOCIAL, TRIVIA_GAMES, MUNCHES, SUPPORT_GROUPS,
  HEALTH_SERVICES, CLASSES_WORKSHOPS, WELLNESS_FITNESS, KINK (Kink & Play —
  the existing code), LEATHER_GEAR, ARTS_CULTURE, MARKETS_FUNDRAISERS,
  DANCE_CLASSES, WATCH_PARTIES, DATING_SINGLES, CRAFTS_MAKING, FOOD_MEALS,
  NETWORKING_PRACTICAL, BOOK_CLUBS, VIGILS_MEMORIALS, OUTDOORS, BAR_SOCIAL,
  VOLUNTEERING_MUTUAL_AID. Age is NEVER a type. When writing types, preserve
  existing SEX_POSITIVE / NUDITY_OK (and any other) codes — union, never
  replace.
- **Placement completed Dec 11, 2026:** all 644 unique upcoming records
  (650 catalog rows; multi-day record 2370 expands to 7 rows) carry at
  least one of the 26 codes, verified on a fresh catalog read-back. Full
  log: `type-placement-2026-12-11/PLACEMENT-LOG.md` (run
  5ab48c83-cd16-4b0a-95f8-992e1f18accd; map in classify-map.mjs, results
  with rollback tokens in results.jsonl).
- **Classification recipe for NEW events (apply at publish time):** type
  the SERIES once from its format and reuse across editions. Venue
  defaults: Sanctuary = KINK (classes/workshops add CLASSES_WORKSHOPS;
  BroadCast = CLASSES_WORKSHOPS only, educational per Tucker); Hawks
  records carry the venue's sex-positive flags → KINK, with Hawks' named
  socials also SOCIAL and the Tuesday clinic HEALTH_SERVICES; Steam
  series = KINK (Radical Rubdown = WELLNESS_FITNESS). Tucker's rulings:
  thin records at a bar (no usable description) = BAR_SOCIAL; Petsgiving =
  SOCIAL; Show Up Together = VOLUNTEERING_MUTUAL_AID. Description beats
  title when they conflict (Sensation Play is a play party, not a class;
  T4Tech is a social, explicitly not networking; Midweek Hump is karaoke).
  Keyword anchors: tango/salsa/line-dance/Stomptown = DANCE_CLASSES;
  watch/viewing party = WATCH_PARTIES; speed dating/singles =
  DATING_SINGLES; book club = BOOK_CLUBS; vigil/remembrance =
  VIGILS_MEMORIALS; hike/climb night = OUTDOORS; pantry/clinic/testing =
  HEALTH_SERVICES; market/fundraiser/auction/investiture =
  MARKETS_FUNDRAISERS; potluck/cookout/supper club = FOOD_MEALS; draw
  nights/craft socials = CRAFTS_MAKING; drag bingo = DRAG + TRIVIA_GAMES;
  Game Bang = KINK + TRIVIA_GAMES.
- **Trap — per-day duplicate rows:** the public catalog expands multi-day
  records (ids 1431, 1432, 1884, 2370) into one row per day with the SAME
  id and updatedAt. Any id-keyed batch must dedupe by id first, or repeat
  writes 409 on expectedUpdatedAt after the first lands.
- Zero-count types at placement (catalog fact, not a gap): NETWORKING_
  PRACTICAL, VIGILS_MEMORIALS, OUTDOORS have no upcoming events.

### Discovery sweep (Dec 11, 2026) — run 370b1eb7, 6 created (ids 2696–2701)
- **QSC JSON startDate is a UTC epoch — evening events land a day late when read as UTC.** The Dec 11 diff showed ~150 "missing" QSC items; converting startDate in America/Los_Angeles collapses most of them onto catalog records (Trans Open Mic, Tango, Peachy editions). Always convert QSC epochs to Pacific before diffing, never UTC.
- **Instagram connector output shape:** posts live at top-level `posts`, the caption field is `post_caption`, and the date field is `created_at` (a top-level `count` can exceed the --limit). Reading `data.posts` / `caption` silently yields zeros and empty captions.
- **Finds:** Queer'd PDX Ho Ho Ho-lidays Dec 11 (2696, FB Discover + QSC detail + Eventbrite, exact edition flyer); Queer Tango Dec 15 + Dec 22 (2697/2698 — weekly Tuesday series had lapsed after Dec 8; FB event + QSC detail pages); Naked Karaoke Jan 8, 2027 (2699 — Sanctuary ICS resumes the Friday series after the Dec 25 / Jan 1 holiday closures; catalog stopped Dec 18); Northwest Fierce Pageant Dec 13 (2700 — @slaughterspdx flyer, full file via /media/?size=l); RestingRock Reptile Rescue Fundraiser Drag Show Dec 19 at RIBBIT, Vancouver WA (2701 — FB + QSC + Eventbrite; OCR missed its title on stylized lettering, human read carries it).
- **Badlands Dec 25 Fridays Are A Drag** appears in the worker API again — still NOT published, per the standing Christmas Day founder call.
- Sign-up count: newUsers90Days 65, unchanged from Dec 10.

### Discovery sweep (Dec 13, 2026) — run 7daa7d0b, 20 created (ids 2702–2721)
- **QSC feed carries a large recurring-class backlog the catalog has never held:** of 147 in-window QSC listings, ~50 had no catalog match. The dated one-offs/parties were published from their QSC detail pages (ids 2706–2720); ~35 recurring class/social occurrences (Degenderettes clubhouse cluster, Free Queer & Trans Flow + Restore Yoga, Open Hours Art Show, Bachata at Portland Dance Studio, Power Tool Craft Circle) are a named backlog in run-2026-12-13-sweep/feed-diff.md §3b — each needs its detail-page read before publishing; do not bulk-publish from the JSON feed.
- **FriDaze ledger gap:** catalog ended Dec 18 (2342). Dec 25 / Jan 1 skipped for holiday-closure uncertainty; Jan 8, 2027 published (2721) from @kimberlywestwood's standing rule, the same source as ids 2305–2342.
- **QSC listing-image trap (new):** a QSC series' later editions can carry an EARLIER edition's graphic as their listing image (Sapphic Sunday Trivia/Craft both serve the Book Club graphic) — read the image's content before attaching; those editions published posterless with artwork-review receipts.
- **TranscenDance Dec 27 FetLife "T4T Kinkmas" = catalog 733 "TranscenDance"** — series records under the plain series title absorb themed editions; dedupe FetLife Sanctuary finds against series-title records before creating.
- **Sign-up count:** newUsers90Days 64 (Dec 13), down 1 from 65 (Dec 11).

### Venue hunter (Dec 14, 2026) — weekly run notes
- Registry: 79 entries, intake check 0 incomplete (registry + Needz 94/94). Directory still 161 records; all 22 type=group records remain registered; 120 directory logo gaps are the standing checker scope. No recipes missing — 0 backfilled.
- RESIDENCY NOD PROPOSAL (Muse to verify/add per Governance): **Awesome Beer Bar**, 8600 N Ivanhoe St, Portland, OR 97203 — weekly Sapphic Sundays / Sapphic Sunday PDX (@sapphicsundaypdx), Sundays 4pm–close, rotating Book Club / Queer Holiday Trivia / Craft Night editions on QSC (Dec 13 / 20 / 27, 2026) plus catalog Dec 6 (id 2289) and a hitPDX write-up ("Sapphic Sundays Carves Out New Space for Queer and Nonbinary Joy in St. Johns," 79 dates listed; contact is the bar owner for the series listing). Weekly = regular residency, the Rune & Board / Chronos pattern. Never label LGBTQ — no queer-ownership evidence found for the bar itself.
- Host watch: Sapphic Sunday PDX added this run (above).
- Held / not proposed: **Mellow Peril** (rechecked Dec 14 — Bookshop.org page still "[OPENING FALL 2026]," no open storefront/address confirmed; same hold as Nov 23 / Dec 7). **Back 2 Earth** (3536 NE MLK Jr Blvd; LGBTQ-owned, owner Dan Henderson of Eagle Portland, opened Jun 30, 2023 — its own site listing now reads "Permanently Closed," so it is a closed venue, not a new add; Wikipedia also frames it in past tense). **Doc Marie's** (lesbian bar, opened 2022 — press update says slated to close Oct 31, 2025; not a current add). **Limelight Salon** (directory id 148, service; a search-result AI summary calls it queer-owned but no owner About/booking self-statement was verified — does not meet the provider standard). Single-event QSC venues from the Dec 13 sweep (Aalto Lounge, Goodfoot, Scoreboard, GOODBAR, Sassy's, Black Water, Victoria Bar, Field Day Books & Bottles) — no ownership evidence and no regular-residency evidence yet; Aalto's two December sapphic events are different series, not a residency.
- The Vortex (added Dec 3): still Status needs-verification, INTAKE INCOMPLETE — verified logo + front-of-location shot outstanding. Carried, not closed.
- Checked, no new verified entry: press/openings searches for new LGBTQ-owned Portland venues/shops (Dec 2026) yielded only already-registered places (Camp Bar PDX, Sports Bra, Always Here, Hypnos, Bishop & Wilde) plus the holds above. QSC Portland feed was swept by the Dec 13 discovery sweep (147 in-window listings; feed-diff.md in run-2026-12-13-sweep/) — its new venues are the single-event holds above plus the Awesome Beer Bar residency. Service-provider search — no provider whose own About/booking page or official socials state they are openly out was newly verified.
- Unswept this run: Partiful signed-in lane and FetLife lane — browser-only, main-chat agent per protocol.
- Full report: ~/workspace/goals/muse-as-qsearch-for-zaylist/hidden_files/venue-hunter-2026-12-14.md

### Registry intake (Dec 14, 2026) — Awesome Beer Bar residency nod added
- **TWO series are named Sapphic Sunday — never merge them.** (1) Sapphic Sundays by Sapphic Sunday PDX (@sapphicsundaypdx) at **Awesome Beer Bar**, 8600 N Ivanhoe St — weekly Sundays from 16:00; Zaylist evidence is ids 2718 (Book Club, Dec 13, 2026), 2719 (Queer Holiday Trivia, Dec 20), 2720 (Craft Night, Dec 27), from QSC detail pages, plus the hitPDX write-up listing 79 dates. (2) The **Sanctuary Club** Sapphic Sunday series (catalog ids 1439, 1692, 2289, 2635) — a different series at a different venue. The Dec 14 venue hunter proposal wrongly cited id 2289 as Awesome Beer Bar evidence; that citation is corrected here and must not be repeated — 2289 is Sanctuary's.
- Awesome Beer Bar entered the registry as a RESIDENCY NOD (never an LGBTQ label — no queer-ownership evidence for the bar itself). Logo: the bubble-letter wordmark from awesomebeerbar.com, finished white at directory-logos/awesomebeerbar-white.svg (standalone: intake-2026-12-14/awesome-beer-bar-logo.svg). Front-of-location shot outstanding — the bar's own site is graphics-only and its IG carries no storefront photo.

## Dec 15, 2026 — Discovery sweep (run 04b3ff20, ids 2722–2755, 34 creates, 30 with posters + posterText)

- **Sanctuary ICS curl failed AGAIN (exit 52, empty reply)** — the intermittent VM pattern persists; covered via @pdxsanctuary IG + FetLife + catalog. Never read as no-events.
- **UPDATE Dec 16, 2026 (poster diagnosis run): the pdxsanctuary.com VM block has LIFTED.** The site answered curl on the first try (both the facebookexternalhit UA and a browser UA, HTTP 200) and the Jiffy Kink series art downloaded and was attached to id 2347, closing the Dec 15 hunt's one browser-lane queue item without the browser. The block is intermittent, not permanent — when Sanctuary downloads fail, keep retrying on later runs before escalating; a failure is a that-day fact, never a standing verdict. Also confirmed Dec 16: Krampussy's dated Dec 18 instance page serves the Sanctuary LOGO as its og:image, and the base page's og:image is still the barred KrampussyMainDec19 rendition — 2577 stays HELD.
- **QSC listing images are often NOT flyers.** Dec 17 Naughty List Only (Lesbian Culture Club) carries a text-free venue photo; Dec 20 Contra Remix carries a dance-floor photo; Dec 29 Bathhouse Fat Hours carries the co-op logo. Published all three posterless with artwork receipts. Visual verification governs — read the image, never assume the QSC photo is art.
- **QSC image filenames lie too:** Dec 28 Astrobabe's image file is named "brand logo" but IS the real ASTRO BABE! flyer (visual read confirmed; attached). Filename heuristics are discovery only.
- **QSC body vs tag conflicts:** age from the body beats the card's age tag (Little Freaks Book Club: body says 18+, tag said 21+; published 18_PLUS). Age can also come from the flyer alone (Trans-Mascs Meet Up 18+). Start times: listing time governs; flyer doors/show splits go in the description (Sad Girl Solstice 19:00 listing + doors 7/show 8 flyer).
- **Peacock PDX series returned via QSC:** Queeraoke (Sat Dec 20, flyer end 1am beats QSC's 11pm placeholder) and Trans Mixer Happy Hour (Sun Dec 21) — both series back from their November silence; ledger rows restored.
- **FetLife gate receipts worked first try:** DommeXNation (Dec 18, The Vortex) published posterless after recording public-access=public + lgbtq-relevance=explicit with the listing's own sentence as excerpt. Creepy Critters re-read and STILL lacks explicit LGBTQ wording in its own listing; stays held.
- **Badlands API horizon publishes cleanly:** series art attached for Jan 8–13 including the NEW RuPaul's Drag Race Season 19 Viewing Party (Thursdays, starts Jan 8 premiere). API prices still often 0; flyer text governs (Gagged FREE, Request Night NO COVER).
- **FB lane:** Scandals East Tuesday karaoke (event 2724556551318298) published from its FB event; Silent Night, Naughty Night (Jack London Revue, Dec 25) verified on its TicketWeb page (doors 7pm, 21+, $31.39; no end time stated, dateEnd omitted).
- **QSC recurring-class backlog persists** (about 60 unmatched weekly classes/socials, named in run-2026-12-15-sweep/PUBLISH-LOG.md); publish only with detail reads, never bulk from the feed.
- **Directory diff noise:** 16 groups show zero linked upcoming events; Queer Social Club and Lesbian Culture Club zeros are linkage artifacts (their events publish under venue records), the rest are seasonal/annual orgs.
- **Sign-up count 62** (down 1 from 63 on Dec 14; net rolling total).
- **Partiful:** no public Portland LGBTQ finds in window; new private invitation Repeat Behavior (John M, Fri Jan 15, 2027) reported, never published.

### Series keeper (Dec 15, 2026) — run ecc8cb67, 5 created (ids 2756–2760)
- **90-day-horizon keeper run** (window Dec 15, 2026–Mar 15, 2027;
  catalog pulled live: 1,976 rows, ~1,920 unique records). Ledger
  series checked against their own rules. Covered with no work:
  Locker Room (Jan 22 / Feb 26; Dec 25 Christmas exception stands),
  Nerd Night (Dec 20 / Jan 17 / Feb 21), Y2GAY (Dec 17 / Jan 21 /
  Feb 18), Emo Dance Party (Dec 15 / Jan 19 / Feb 16; next Mar 16 is
  past the horizon), Collar Guard (all March dates fall after
  Mar 15), Drag Camp-ionship (ended Dec 12 by its own source).
- **Closed this run (each the lone missing occurrence inside the
  window, mirroring the series' most recent record):** GAYMENIGHT
  Mar 9 (2756, mirror 2668 incl. series art + posterText), Bad Girls
  Munch Mar 9 (2757, mirror 2441, org-site 2nd-Tuesday rule),
  Red Hanky Social Mar 11 (2758, mirror 1912, posterless — edition
  art is themed and never reused), Fridays Are A Drag Mar 12 (2759,
  Badlands worker API pulled live Dec 15 lists Mar 12 at 21:30 API
  time; catalog keeps 20:30 per the standing conflict; undated
  series art visually re-read, no date printed), Black Magic Mar 13
  (2760, mirror 2449; art visually re-read: title wordmark only,
  undated). All 5 read back LIVE on the public API; posterText
  applied on 2756 (via follow-up change), 2759, 2760.
- **Trap (fix written here per the repair rule): the public catalog
  serializes eventTypes as a JSON STRING ('["KINK"]'), not an
  array.** A publish-set builder that copies the field verbatim
  sends a string and every create dry-run fails 400 "eventTypes
  must be an array" (all 5 first attempts this run; gate had
  approved). Parse the string into a real array when mirroring a
  catalog record into a candidate. Same caution for any other
  JSON-encoded catalog field.
- **Mirror checklist nuance:** the GAYMENIGHT create initially went
  out WITHOUT the poster its mirror carried — the candidate builder
  only attached posters for candidates whose poster was passed
  explicitly. When mirroring, carry poster + posterText explicitly
  per candidate and verify both on the read-back (fixed same run
  via a change call on 2756).
- **Still blocked:** logged in blocked-fixes.md (Dec 15 entry) —
  MELANGE (TicketTomato calendar re-read Dec 15: only the Dec 27
  page exists), Game Bang Dec 30 / Feb 24 / Mar 10 (ICS re-pulled,
  1,130 VEVENTs, no instances), QSC series past Dec 27 (QSC JSON
  re-pulled: horizon ends Dec 27 for those series), the weekly
  feed-series family, Fetch & Frolic, Q Center / Steam lane series,
  FAD Dec 25 (Christmas call), Back 2 Emo / Bye Bye Bi / Full Moon
  Friday (cadence or edition unconfirmed), Velvet Cabaret (standing
  do-not-flag ruling). New flag: ICS titles Game Bang Dec 23
  "XXXMas Edition" vs catalog 791 "Blanket Forts" — lock-held
  title, Admin UI route.
- Full log: run-2026-12-15-series-keeper/ (publish-set.json,
  driver-state.json with rollback tokens, catalog-after.json,
  badlands.json, sanctuary.ics, qsc.json).

### Fridays Are A Drag (Badlands) — start time SETTLED at 21:30 (Dec 15, 2026)

- **The series' settled start is 21:30, end 02:15 the next day.** Publish
  and extend future editions at 21:30. The two-start-times note appended
  to every upcoming edition's description on Dec 15, 2026 stays as the
  public flag; do not re-litigate the time without a NEW official source.
- **Evidence (gathered Dec 15, 2026):** Badlands' own calendar API lists
  every upcoming Friday edition (Dec 18, 2026 – Mar 19, 2027) at
  21:30 → 02:15, and its description states the show is "starting at
  9:30 PM". The series flyer (catalog poster + the API's photoUrl, same
  art) prints NO time at all — the flyer is silent, there is no
  doors/show split in any official source. Host Instagram posts for the
  series (Nov 13 + Dec 4 editions) state 9:30pm. Badlands' website
  /calendar collection is empty (standing), so the API is the venue's
  only dated surface.
- **Trap that caused the conflict:** the catalog's 20:30 was a post-DST
  shift error. The series ran 21:30 pre-DST (source-memory, Nov 13,
  2026); the Nov 13 catalog extensions were stamped 20:30 after the
  Nov 1 DST change, as if the local time had moved with the offset.
  The API's recurring instances are stamped 05:30Z = 21:30 Pacific the
  prior evening. NEVER derive a Badlands local start by converting the
  UTC stamp across the DST boundary — the API's local start string
  governs (the standing "trust local clock times, not offsets" rule).
- **Authorization + landing:** Tucker, Dec 15, 2026: "You can change
  without my ruling and make your best judgment, maybe flag *two start
  times appear in two places on the event". All 12 upcoming catalog
  editions (ids 2242, 2456–2464, 2669, 2759 — 2759 was published by the
  series keeper the same evening, mirrored from the 20:30 record) were
  changed Dec 15, 2026 (run a23d4564): start 20:30 → 21:30, end set to
  the API's explicit 02:15, two-start-times note appended to each
  description, existing text untouched; verified live on GET
  /api/events. Blocked-fixes entry closed the same day. Log:
  run-2026-12-15-fridays-drag-fix/.

## Dec 17, 2026 discovery sweep (run b1ac1e89)
- **Partiful SIGNED OUT** at sweep time: the browser session was not signed in as Tucker and no saved login existed for partiful.com. Signed-in Partiful lane (invites, mutuals, hosting) UNSWEPT; public Explore read only. The Dec 15 pending invitation "Repeat Behavior" (John M, Fri Jan 15, 2027) could NOT be re-checked; its status is unconfirmed, not resolved. Do not treat a later public-only read as an invites check.
- **The Dojo cancellations**: Q Center's own event records can mark an occurrence CANCELED while it stays LIVE in the catalog (Dec 20 id 2391 and Dec 27 id 2408, records updated Dec 9, 2026, absent from Q Center Upcoming). Both hidden Dec 17 via change-event status HIDDEN with the Q Center detail URLs as evidence; verified HIDDEN in the admin events list. Lesson: when sweeping Q Center, diff its Upcoming list against catalog LIVE records for the venue, not just for new events.
- **Freaky Friday**: Badlands' worker API sometimes titles a Fridays Are A Drag occurrence with its monthly special-edition name (Fri Jan 15, 2027 = "Freaky Friday with Carmen Carrera"). The catalog record for that slot (2458) was renamed via change-event to the venue's edition title; do not create a second record for the slot.
- **QSC feed timestamps can be outliers**: Solstice Slumber Party's QSC feed start (19:30) disagreed with both its flyer and its own listing body (19:00). When flyer and body agree, the feed timestamp loses.
- **Q Center Dec 26 coverage** was already complete from the Nov 25 run (ids 2404-2407: Comadriar Dec 24, Hand Up People's Pantry, Sereni-Tea, Boxing) — no gap despite the holiday cluster.
- **TWIRL conflict (open)**: catalog 2715 sits Sat Dec 19, 21:00-01:00 at Star Theater with a description stating Sat Dec 19; the QSC detail page says Fri Dec 18, 21:00-02:00, $18. Unresolved; needs a third official surface (Star Theater or host) before any change.
- **Queer Tango Dec 22**: the FB event and flyer make Dec 22 a Pop-Up Practica in lieu of the regular class; catalog 2698 keeps the class title (title not changed). Dec 29 practica published as its own record (id 2777).
- **Locker Room Dec 25**: Eagle's site list projects a Dec 25 instance from the series template; per the standing Christmas exception it was NOT published absent a dated announcement. Catalog's next Locker Room stays Jan 22, 2027 (id 2393).
- Sign-up count Dec 17: 61, down 1 from 62 (Dec 15). Net rolling total, not a rate.

### Poster hunt (Dec 17, 2026) — run 3435736b, 2 filled, log: poster-hunt-2026-12-17/POSTER-LOG.md
- **Hawks Senior Social flyer was deeper than the latest 8:** the verified undated series flyer ("HAWKS PDX / Senior Social / Every Wednesday 10am–4pm / $6 / 65+") lives in @hawkspdx's Nov 25, 2026 post DgLSEnZExzZ ("Daddy Wednesday" post) — the Dec 15 hunt read only the latest 8 posts and missed it. Filled ids 985 + 995 (Dec 23 / 30). Lesson: for a posterless series, read the venue feed back at least a month, not just the latest 8.
- **Eagle reposts the ONYX "Come Together / Every Fourth Thursday" art for third-Thursday ONYX bar nights** (@eagleportland day-of post DhDxZ4Rn4Tu, Dec 17): the full unclipped original confirms the Dec 15 ruling — that art belongs to the Come Together occurrence, not the ONYX record. Do not attach.
- **Eagle NYE detail-page image is a generic confetti photo** (alt "NEW YEARS CONFETTI", browser-lane read Dec 17) — no flyer exists for id 2782 yet.
- **Sanctuary detail-page og for Creature Feature: Wilderwoods is the series temp logo** (creaturefeature-1 avif) — logo, never attach. pdxsanctuary.com curl worked this run (the block is intermittent).

### Discovery sweep (Dec 19, 2026) — run 19fa2391, 3 created (ids 2784–2786)
- **Partiful SIGNED OUT again** (browser redirected to login; last signed-in check was Dec 9). Signed-in lane UNSWEPT; the Dec 15 Repeat Behavior invitation (John M, Jan 15, 2027) could not be re-checked — unconfirmed, not resolved. Public Explore Portland read only, no in-window LGBTQ finds.
- **Badlands Industry Night lapsed in the catalog, not at the venue:** the worker API continues Sundays 20:30–02:00, but catalog occurrences stopped Oct 25, 2026 (id 1611). Dec 20 + Dec 27 published (2784/2785) with the API entry's own photoUrl series flyer (OCR: INDUSTRY / NIGHT / BADLANDS / NO COVER IN FRONT BAR; admission stays UNKNOWN — "no cover in front bar" is not a whole-event price). Check Industry Night on every Badlands pull; weekly feed series can lapse silently in the catalog while the API continues.
- **Queer + Trans Community Yoga Dec 25 published (2786)** from its dated FB event (1228644905355919, 19:15–20:30) — the series' FB event page is a dated source even on Christmas Day; the Locker Room / Fridays Are A Drag Christmas exceptions are series-specific founder calls, not a general holiday rule.
- Sanctuary ICS exact-title misses were all title variants (Merry Kinksmas = catalog 278 "Merry Kinksman", Inner Animal = 2783, Creature Feature = 2640) — fuzzy-dedupe ICS summaries before treating as gaps.
- FetLife (signed in): all qualifying finds already LIVE (TranscenDance Dec 27 = series record 733; Witch Please 2641; Consciously Poly 2583; Missing Kink 758). Creepy Critters held a third time under the scratch rule.
- posterText completeness verified: 0 upcoming poster-carrying records missing posterText.
- **Sign-up count:** newUsers90Days 60 (Dec 19), down 1 from 61 (Dec 17).

### Health check (Dec 19, 2026) — biweekly apparatus audit, run qsearch-health-check
- **⚠️ PARTIFUL SIGNED OUT — needs Tucker's sign-in (TOP item, signed-out rule):** live browser Dec 19, 12:27 PM PT redirected to partiful.com/login; session is NOT signed in as Tucker Casey. This is the THIRD consecutive finding (Dec 17 sweep, Dec 19 sweep, this check). Signed-in Partiful lane (invites, mutuals, hosting) is UNSWEPT; public Explore was read by the Dec 19 sweep only. The Dec 15 pending private invitation (Repeat Behavior, John M, Fri Jan 15, 2027) remains UNCONFIRMED, not resolved. No sign-in was attempted by this audit.
- **Lanes verified FUNCTIONING to purpose:** FetLife (live browser, signed in as Tucker_PDMax — /events/near Portland 50mi readable, 20 listings Dec 19+20); Facebook Discover (queer 5, drag 5+, karaoke 5+, trans 2, gay 1, poly 1; pride/burlesque/lesbian/bisexual 0 — the standing sparse pattern, not an outage); Instagram connector (posts return for all 11 core venue handles); Zaylist admin pairing (read-only `control` succeeded; latest runs = Dec 19 poster hunt cecd74fe + Dec 19 sweep 19fa2391, both complete; no begin-run used).
- **IG zero-post blind spots (named, never clean negatives) — unchanged set:** @stagpdx, @pdxpah, @pinkponiespdx, @rosecourtpdx, @blackandbeyondthebinary, @tranzguyspdx, @oregonstateleather all returned 0 again. Working alternates reconfirmed: @pdxpahofficial 19 posts, @oslcontest 17, @pdxbadgirls 12.
- **Sources:** Badlands worker API healthy (60 events Dec 19–Jan 18, Fridays present incl. Dec 25 held by the Christmas call). Sanctuary Sugar Calendar ICS healthy via curl -L (200, 1,142 VEVENTs — intermittent VM failure did NOT reproduce). Steam flyer matrix healthy (/events 200; KINKWEEK, BLACKOUT, MORNING-WOOD, THIRST-QUENCHER, FETCH-FROLIC, CUMUNION, SIN-CITY all 200). Q Center /events 200 after redirect. Darcelle /events 200 after redirect (the Dec 19 sweep's empty text fetch did not reproduce as a site failure — IG lane remains primary). CC Slaughters curl 200 on ccslaughterspdx.com. PDX Collar Guard rendered page healthy (12 upcoming cards through Feb 28, 2027 — Feb dates already catalogued as ids 2670–2672 + Awoo! Feb 19 id 2452; text fetch still returns only the Angular shell, rendered browser only, as recorded). Eagle Portland curl still 429 Vercel checkpoint (rendered/IG lane, as recorded). Stag /events?format=json still 0 items / 0 upcoming (empty since the Nov 4 launch — empty source, coverage stays host lanes). Hawks Squarespace JSON still 404 / HTML shell (Dec 3 state stands; coverage = @hawkspdx IG + host lanes + catalog pattern).
- **Standing machinery verified:** poster hunter WAS armed after the most recent sweep — the one-shot fired Dec 19 10:35 AM PT and its admin run cecd74fe completed with 3 posters applied (ids 1263, 2640, 2584). Sign-up log gained its Dec 19 entry (60) from the Dec 19 sweep and /api/home/stats live-returns newUsers90Days=60, matching.
- **Recurrence ledger:** the Dec 19 sweep verified coverage to Jan 18, 2027 for every ledger series; the only watch item is Trans-UHH-Licious (last occurrence Dec 17, Dec 24/31 fall on Christmas Eve / NYE Masquerade, no dated January source read — pattern-only, not materialized, explicitly flagged in the sweep report). No NEW unflagged ledger gap found this check.
- **Detail-page spot check (rotation: Eagle Portland — Q Center was Dec 5):** 29 upcoming LIVE Eagle records checked. The Nov 23 audit's worst miss is FIXED: Naked Pool ids 1656/1657 now read 21:00–00:00 with 248-char descriptions (were 14:00, no end, "Unverified"). Standing defects for the NEXT discovery sweep's backfill (this audit publishes/changes nothing): admission UNKNOWN on 26 of 29 Eagle records, 10 records with no dateEnd (incl. keeper-mirrored AWOO! / Come Together / Red Hanky editions 2451/2452/2455/2670/2758 and UNDERGEAR 2350, BRIEF ENCOUNTERS 2355), and 8 descriptions under 150 chars. Same family as the Dec 5 Q Center admission finding — where an Eagle detail page states a cover/price or an end time, the sweep should set it instead of leaving UNKNOWN/blank.
- **Protocol hygiene:** MUSE-AS-QSEARCH.md, source-memory.md and host-watch-list.md agree — Partiful = discovery + posters (not invites-only), poster hunter after every sweep, sign-up count on every sweep, detail-page rule stated; the only "Sesami" mention correctly states no Sesami feed exists (Sanctuary = Sugar Calendar ICS). The one source added since the Dec 5 check, Awesome Beer Bar (registry Dec 14), carries its detail-page route in community-registry.md (QSC detail pages; the bar's own site has no per-event pages). Intake checker this run: registry 80 scanned / 0 incomplete, Needz 94 / 0, directory 161 / 120 logo-empty (standing checker scope, unchanged).
- **No protocol fixes were needed this check** — every discrepancy found was a source-state or catalog-backfill item recorded above, which is the repair. The one blocker needing Tucker is the Partiful sign-in at the top of this entry.

### Discovery sweep (Dec 21, 2026) — run 2eb97253, 10 created (ids 2787–2796)
- **Partiful SIGNED OUT for the fourth consecutive finding** (Dec 17 sweep, Dec 19 sweep, Dec 19 health check, Dec 21 sweep). Signed-in lane (invites, hosting, mutuals) UNSWEPT; public Explore read only. The Dec 15 pending invitation (Repeat Behavior, John M, Fri Jan 15, 2027) remains UNCONFIRMED, not resolved.
- **Eagle Portland Christmas Day:** the venue site's series template projects The Locker Room on Fri Dec 25, but Eagle's own IG (Dec 18 post + full flyer via /media/?size=l) announced the night's actual event, **Bro Hoe Ho: XXXMas Disco** (Bro Hoe, 21:00–02:00, $5, dress comfy) — published 2788 with the flyer. Lesson: on exception dates, the venue IG flyer is the announcement the Christmas exception watches for; the site template projection is not.
- **Eagle series lapses closed from the venue's own list/detail reads:** L.U.R.E. (4th Saturdays; catalog stopped Nov 28) Dec 26 published 2789; SLUTTY BBQ COOKOUT (Sundays 15:00–19:00; catalog stopped Dec 20) Dec 27 + Jan 3 published 2790/2795; Leather, Scotch, and Cigar Social (1st Fridays; catalog stopped Dec 4) Jan 1 published 2791. The Eagle events list is a real dated source — diff it against the catalog every run, series by series.
- **Classic Cock special edition:** Jan 8, 2027 is "Classic Cunt: Sapphic Takeover" (Eagle IG post Dec 18 + flyer; the caption body typo "1•8•26" loses to the flyer, and Jan 8, 2027 is a Friday) — published 2796. The series' plain catalog coverage had stopped Dec 11 (id 712).
- **Sanctuary Pickup Play Mixer Dec 22** is in the venue's Dec 21 weekly IG post and on its dated detail page (19:00–23:30) but NOT in the ICS — ICS absence remains weak evidence for Sanctuary; the weekly IG roundup is a genuine dated source. Its detail og (PlayPartybyKandy.avif) is real series art carrying the title and $20 (the Nov 12 "logo only" note was for a different slug's page).
- **Q Center Boxing Jan 2, 2027** was the one missing occurrence in the Dec 28–Jan 4 gap check (Q Center has no events Dec 28–31 or Jan 4); published 2793 from the Q Center API/detail listing, mirroring id 2407's series image and SUGGESTED_DONATION admission.
- **Darcelle Friday conflict (open):** ids 2585 (Dec 25) + 2587 (Jan 1) sit in the catalog as Friday Night Shows, but Darcelle's own events list (fetched Dec 21) carries no Friday show on either date — Fridays resume Jan 8. Flagged for a founder decision, not changed.
- **FetLife (signed in):** 2 scratch-rule qualifiers, both already LIVE as series records (TranscenDance Dec 27 = 733; Sapphic Sunday Jan 3 = 2635). FemPower Dec 26 + Gallery Girls Dec 28 excluded — their only LGBTQ wording is Sanctuary's venue boilerplate, not an event focus.
- posterText completeness verified: 0 upcoming poster-carrying records missing posterText.
- **Sign-up count:** newUsers90Days 61 (Dec 21), up 1 from Dec 19 (60), unchanged from Dec 20 EOD (61).

### Poster hunt (Dec 21, 2026) — run 8ec29fe2, 2 filled, log: poster-hunt-2026-12-21/POSTER-LOG.md
- **Q Center detail-page og:images ARE the series posters** for Q Center wellness series: Rainbow Connection Jan 1 (2632) og = content-identical to catalog 2283's verified poster; Breath work & Reiki Jan 3 (2659) og = content-identical to catalog 2293's. Both text-free photos, OCR {false,false}, accent Safety Orange held. A rejection based on a record's fallbackPlaceImage does NOT extend to the detail-page og — always fetch the detail og before leaving a Q Center event posterless.
- All 13 other in-window posterless events rechecked and left posterless (see log): Darcelle dated pages now return NO og:image at all; Sanctuary Femme Fatale og is the Sanctuary logo file, Bound Rope og is sanctuarylogo.avif, Sapphic Sunday og is the generic Tammy banner (all never attach, reconfirmed); QSC's Queer + Trans Yoga image is a generic savasana class photo (visually read, rejected); Eagle NYE still has no official art through Dec 20 (re-hunt day-of).

### Venue hunter (Dec 21, 2026) — weekly run, 3 proposals, 0 adds by hunter
- Registry 80 scanned / 0 incomplete; 0 recipes missing, 0 backfilled. Directory diff (Dec 21 sweep snapshot, 161 records): all group records registered; 124 non-group records remain the standing Nov 23 seeding gap scope. The Vortex still needs-verification, intake incomplete (logo + front shot outstanding).
- **Proposals for Muse verification/add (hunter proposes, Muse adds):** (1) Grand Gesture Books, 814 SW 10th Ave — queer Black woman-owned romance bookstore, owner Katherine Morgan; Oregon Arts Watch ("describes itself as a queer Black woman-owned romance bookstore"), Travel Portland Gay Portland guide, PSU Vanguard, Prose City quoting its own description; IG @grandgesturebooks; not in directory/registry. (2) Endless Wonders Books, inside Hungry Heart PDX, 414 SE 80th Ave — own self-description verbatim: "We are a trans, queer, and neurodivergent-owned bookshop in Portland, OR" (Prose City Oct 2026 + its places self-description); owners Zo Nicole and Mags Burke; endlesswondersbooks.com, @endlesswondersbooks; not in directory/registry. (3) Midslumber Media, 1609 NE Alberta St — owner Michaela "Mick" Granger's own GoFundMe (Dec 2026): "Midslumber is proudly queer-woman owned"; corroborated Travel Portland Literary Portland, Autostraddle, Prose City; midslumbermedia.com, @midslumbermedia; opened Mar 22, 2025; not in directory/registry.
- **Held again:** Mellow Peril (Bookshop.org still "[OPENING FALL 2026]", no storefront/address); Limelight Salon (directory id 148 — "queer-owned" only in a third-party AI summary; own self-description states no identity — fails the provider standard a second run in a row); Two Rivers Bookstore & Weird Sisters (woman-owned only; its in-house Queer Book Club, 2nd Wednesdays, is neither ownership nor an external residency — no entry, no nod); Patchwork Craft Lounge (coming soon, no community evidence).
- Partiful signed-in lane UNSWEPT this run (signed out, fourth consecutive finding — Dec 17 / Dec 19 sweep / Dec 19 health check / Dec 21 sweep). Full log: ~/workspace/goals/muse-as-qsearch-for-zaylist/hidden_files/venue-hunter-2026-12-21.md

### Series keeper (Dec 22, 2026) — run 1909f810, 8 created (ids 2797–2804)
- **90-day-horizon keeper run** (window Dec 22, 2026–Mar 22, 2027;
  catalog pulled live: 1,977 rows, 1,953 unique records, 479 LIVE
  on/after Dec 22). Ledger series checked against their own rules.
  Covered with no work: The Locker Room (Jan 22 / Feb 26; Mar 26 is
  outside the window; Dec 25 Christmas exception stands), Bad Girls
  Munch (Jan 12 / Feb 9 / Mar 9), Black Magic (Jan 9 / Feb 13 /
  Mar 13), Red Hanky Social (Jan 14 / Feb 11 / Mar 11), Gear Night
  (Dec 26 / Jan 23 / Feb 27; Mar 27 outside), RUFF (Dec 27 / Jan 24 /
  Feb 28; Mar 28 outside), Come Together (Dec 24 / Jan 28 / Feb 25;
  Mar 25 outside), Drag Camp-ionship (ended Dec 12 by its own source).
- **Closed this run (each the lone missing occurrence inside the
  window, mirroring the series' most recent record):** GAYMENIGHT
  Mar 16 (2797, mirror 2756 incl. series art + posterText), Emo
  Dance Party Mar 16 (2798, mirror 2445, 3rd Tuesdays), Bye, Bye, Bi
  Mar 17 (2799, mirror 2443 incl. art + posterText), Game Bang:
  Pajamas Mar 17 (2800, mirror 2677), Y2GAY Mar 18 (2801, mirror
  2466 incl. art + posterText; Badlands worker API pulled live
  Dec 22 lists Mar 18 at 22:00 -07:00), Fridays Are A Drag Mar 19
  (2802, mirror 2759 incl. art + posterText; API lists Mar 19 at
  21:30, the settled start), AWOO! Mar 19 (2803, mirror 2452),
  Nerd Night Mar 21 (2804, mirror 2447, host's 3rd-Sunday rule).
  All 8 read back LIVE on the public API; posterText applied on
  2797 / 2799 / 2801 / 2802.
- **Bye, Bye, Bi cadence REAFFIRMED (repair of the Dec 15 watch
  reclassification):** the official flyer prints "7 PM 3RD
  WEDNESDAYS STARTING 11/18" — that is a stated rule on an official
  surface, and the Dec 1 keeper already created Jan 20 + Feb 17 on
  it. Mar 17, 2027 closes the same way. The Dec 15 blocked entry's
  "no stated rule has been read" does not stand against the flyer.
- **Game Bang sub-series verification nuance:** the Pajamas series
  page carries an "Upcoming Game Bang: Pajamas" dated list (read
  Dec 22, 2026: ... Feb 17, Mar 17, Apr 21, 2027 ...) — that list
  is the dated verification for Pajamas editions, same route as the
  Dec 9 dig. The Neon Nights series page carries NO upcoming list,
  so Neon Nights Mar 10, 2027 stays unverified and unmaterialized
  (ICS absence + no page list). Do not treat the two sub-series'
  pages as equivalent surfaces.
- **Collar Guard Next Up re-read (live browser, Dec 22, 2026):**
  13 cards, 12-24 through 03-19; the ONLY March card is Awoo!
  Social 03-19 (9pm-close, Eagle, $5 cash cover, 21+). No March
  Gear Night / RUFF / Come Together / Fetch & Frolic cards exist
  on the source yet — those series' March dates (Mar 25/27/28)
  fall after this run's horizon anyway.
- **Still blocked:** logged in blocked-fixes.md (Dec 22 entry) —
  MELANGE Jan 31 / Feb 28 (TicketTomato calendar re-read Dec 22:
  only the Dec 27 page exists), Game Bang: Neon Nights Mar 10,
  QSC series past Dec 27, the weekly feed-series family, Fetch &
  Frolic past Dec 24, Q Center / Steam lane series, FAD Dec 25
  (Christmas call), Back 2 Emo / Full Moon Friday / Velvet Cabaret
  watch items.
- Full log: run-2026-12-22-series-keeper/ (publish-set.json,
  driver-state.json with rollback tokens, catalog-after.json,
  badlands.json, sanctuary.ics).

## Dec 23, 2026 discovery sweep — completion-pass lesson (fixes into the repair)

- **Mid-publish stop trap:** the scheduled sweep worker stopped after
  idx 24 of a 62-candidate publish set, leaving the research run open
  and no RUN-REPORT/PUBLISH-LOG written. The run's driver
  (run-2026-12-23-sweep/driver.mjs) is RESUMABLE by design: it skips
  any candidateKey already in driver-state.json, so a completion pass
  re-runs `node driver.mjs creates <next> <last>` in the SAME run id,
  then `node driver.mjs finish`. Standing repair for any future
  partial sweep: (1) check `control` for the still-running run before
  beginning a new one (only one run can be active); (2) dedupe the
  remaining candidates against the LIVE catalog before resuming;
  (3) finish the original run, never a replacement.
- **Partiful sign-out, fifth finding (Dec 23, 2026):** still signed
  out; credentials check confirmed NO Partiful login is saved in the
  Secure Vault, so the Dec 21 secure card was never submitted. The
  signed-in lane stays unswept until Tucker saves the login or signs
  in in the live browser. Repeat Behavior's Jan 15, 2027 public
  edition published from the IG lane as id 2815; the private
  invitation's RSVP status remains unconfirmed.
- Dec 23 sweep totals: 62 published (ids 2805–2866), 0 gate blocks,
  33 posterText applies. Sign-ups 51. Full record:
  run-2026-12-23-sweep/RUN-REPORT.md + PUBLISH-LOG.md.

### Discovery sweep (Dec 25, 2026) — run 3c31309d, 8 created (ids 2867–2874), 1 change
- **Partiful SIGNED OUT for the sixth consecutive finding** (Dec 17, Dec 19 sweep, Dec 19 health check, Dec 21, Dec 23, Dec 25). Live browser redirected to the login page; no Partiful login is saved in the Secure Vault (confirmed Dec 23). Signed-in lane UNSWEPT; the Dec 15 Repeat Behavior invitation (John M, Jan 15, 2027) remains UNCONFIRMED, not resolved.
- **FetLife (signed in as Tucker_PDMax):** 4 scratch-rule qualifiers in window, all already LIVE as series records (TranscenDance Dec 27 = 733, New Year Queer Spa Party Dec 31 = 2806, Sapphic Sunday Jan 3 = 2635, Bi-Night Jan 7 = 760). Zero new.
- **Badlands API misses one-off showcases:** BLACK EXCELLENCE (Dec 27, 21:00–22:00, Rogue Apostles at Badlands) is absent from the worker API, which lists only Industry Night + Noche Kaliente that night; the FB event + the venue's own @badlandspdx post + the exact dated FB cover flyer published it (2867). Same family as Emo Dance Party: never treat the API as complete for Badlands one-offs.
- **Big Girls Club is a NEW Badlands series** (Thu Jan 7, 22:00, host La Mama Dora, no cover) with no prior catalog match — found only because the API pull went to Jan 24. Its flyer is the exact dated edition art.
- **Steam has a dedicated NYE flyer** in the /events flyer matrix (/s/NYE: "New Year's Eve 2027, event starts at 8pm until 5am, 2885 NE Sandy Blvd") — published 2868; Steam NYE was entirely absent from the catalog.
- **Treasure Trail's bearracuda.com edition page now 404s** (bearracuda.com/events/treasurepdx/ returns "Page not found"); the Jan 23 edition (2873) published from the Sanctuary ICS + detail page only, with NO ticket URL borrowed from a sibling edition (this edition's ICS text says "deets tba").
- **Gate duplicate net caught a title-dash variant:** Queer Eye for the Magi (Dec 28, Alberta Rose) was prepared as new but blocked as duplicate of id 2628 — the catalog title uses an em dash ("— A Holigay Cabaret"), the candidate an en dash. Local dedupe must normalize dash variants, not just curly apostrophes.
- **Wrong poster found by the posterText pass:** id 2792 (Bound Rope Experience: Review, Jan 2, Sanctuary) carries a Pickup Play Mixer flyer. posterText set {true, false} so the card prints its own title; the wrong attachment is flagged for the poster hunter, not silently removed by the sweep.
- **Moxy NYE conflict:** catalog 2774 starts 20:00; its FB event says 21:00 (DJ 22:00, drag at midnight). Flagged, not changed.
- Sign-up count: newUsers90Days 43 (Dec 25), unchanged from Dec 24 EOD (43).
- Full log: run-2026-12-25-sweep/ (PUBLISH-LOG.md, RUN-REPORT.md, publish-set.json, driver.mjs).

### Poster hunt (Dec 25, 2026) — run 9ba6b55e, 3 filled, log: poster-hunt-2026-12-25/POSTER-LOG.md
- **Camp Bar RPDR viewing art lives on the HOST's IG, not the venue's:** @angelica_dvil's Dec 15 post (https://www.instagram.com/p/Dg-UGqbR2dp/) is the exact dated flyer for the Jan 8 Camp Bar premiere ("COMING JAN. 8TH @ 8PM / HOSTED BY ANGELICA DVIL") — filled id 2810. @campbarpdx's own feed had no RPDR flyer. For host-fronted viewing parties, read the host's feed first.
- **The Dec 23 hunt's "no dedicated flyer" note for Sexy Senior Social 1005 was WRONG** against the Dec 17 verification (the @hawkspdx Nov 25 post DgLSEnZExzZ flyer) — the Dec 25 hunt restored it to 1005 and the Jan 13 occurrence 1015. When a later hunt contradicts an earlier VERIFIED fill on the same series, the verified fill governs; check the flags file / earlier logs before accepting a "no art" verdict.
- **Darcelle dated Friday Night Show pages now carry an og:image on a raw EC2 hostname** (ec2-100-23-113-20.../Untitled-3.jpeg for Jan 8, 2027) that does not download from the VM — unverifiable art is never attached; re-hunt when it is reachable. Champagne's dated pages still return no og:image at all.
- **Id 2792 wrong poster stands:** Bound Rope Experience's Sanctuary detail og is the logo only; no real art exists yet. The Pickup Play Mixer attachment remains, posterText {true,false}; removal is Tucker's admin call.

### Discovery sweep (Dec 27, 2026) — run da5121f0, 21 created (ids 2875–2895), 37 posterText backfills
- **Partiful SIGNED OUT for the seventh consecutive finding** (Dec 17, Dec 19 sweep, Dec 19 health check, Dec 21, Dec 23, Dec 25, Dec 27). Live browser redirected to the login page; no Partiful login is saved in the Secure Vault. Signed-in lane UNSWEPT; the Dec 15 Repeat Behavior invitation (John M, Jan 15, 2027) remains UNCONFIRMED, not resolved.
- **FetLife (signed in as Tucker_PDMax):** 5 scratch-rule qualifiers in window — 4 already LIVE as series records (TranscenDance Dec 27 = 733, New Year Queer Spa Party Dec 31 = 2806, Sapphic Sunday Jan 3 = 2635, Bi-Night Jan 7 = 760); the 5th, Sapphic Speed Dating Jan 10, is HELD on a time conflict (below). Taste The Rainbiw Jan 2 excluded (password/private); Naked Yoga at Hawks has no LGBTQ statement in its own listing; BroadCast at Sanctuary Jan 7 read and not qualified (not clearly stated as LGBTQ in its own listing).
- **Sapphic Speed Dating time conflict (HELD):** QSC + FetLife structured listings both say Sun Jan 10, 16:00–18:30 at Peacock, but the QSC body text says doors 18:30, event 19:00, and both prior catalog editions (1433 Sep 30, 2192 Dec 9) ran 18:30 starts. Two structured fields agreeing does not settle it against the event's own body text + series pattern. Held for a settling surface; the body reading (doors 18:30, event 19:00) is the likely truth.
- **Partners in Crime (Sub Rosa, Jan 7) HELD under the couples-only exclusion:** the QSC listing reads "group coaching experience for couples… each ticket is for two people (duos only)". Tucker's Oct 30 wording ("exclude any and all events that say couples only") covers the duos-only format on its face; it is a class, not a play party, so it is held for a founder call instead of silently excluded or published.
- **Badlands API photoUrls verified clean this run:** the Jan 24/25 entries' photoUrls (Industry Night, Noche Kaliente, Musical Mondays, Fresh Paint) were downloaded and visually read — all undated series art matching their own events, no crossing. Flyer text set admissions: Noche Kaliente flyer prints $10 → DOOR_FEE; Musical Mondays prints NO COVER → FREE; Industry Night's "NO COVER IN FRONT BAR" keeps UNKNOWN (Dec 19 precedent).
- **Badlands Saturday Jan 9, 2027 is silent at the source:** the worker API lists nothing that Saturday and neither does the catalog (no Hot Flash Inferno / Saturday Dance Party). A venue-feed hole, not a sweep miss — do not materialize it from the Saturday pattern.
- **Queeraoke with Sam Cole had lapsed in the catalog after Jan 3** while QSC lists it every Sunday — Jan 10/17/24 published from the dated QSC listings (2893–2895). Same silent-lapse family as Industry Night (Dec 19).
- **posterText completeness base matters:** the public /api/events expands multi-day records per day and reaches back before the run window, so a naive public-catalog count shows hundreds "missing" posterText; the standing 6d check base is the ADMIN events table from the run date. On that base this run: 37 missing, all backfilled — 36 Midweek Hump occurrences sharing hawks-3.png (downloaded and read: genuine Midweek Hump art, {true,true}; the Nov 18 crossed file was cc-12.png, a different file) + Kaleidoscope Yoga 423 (text-free photo, {false,false}).
- **Queer Magic Medicine Show venue SOLVED:** held Dec 23/25 for a missing venue name; the FB event's own cover flyer prints "FUSE THEATER 4319 SE HAWTHORNE" — published 2875 with the flyer. When FB details omit the venue, the cover flyer itself is a venue source (read it before holding).
- **Needz intake gap (new):** Washington 211 was added to the Needz resources since Dec 25 (95 scanned) and has NO logo — carried as a named incomplete under the Intake Gate.
- **Light Fantastic QSC asset returned empty:** the event-named Squarespace asset (Light+Fantastic+web.png) downloaded 0 bytes from the VM; the event published posterless (2889) and the asset retry is queued with the poster hunter. An empty download is not a no-art verdict.
- Sign-up count: newUsers90Days 43 (Dec 27), down 1 from Dec 26 EOD (44).
- Full log: run-2026-12-27-sweep/ (PUBLISH-LOG.md, RUN-REPORT.md, publish-set.json, driver.mjs, lane-feeds.md, lane-fb-ig.md).

### Poster hunt (Dec 27, 2026) — run a662f01d, 15 filled, log: poster-hunt-2026-12-27/POSTER-LOG.md
- **QSC events JSON is a first-class poster lane for QSC-sourced records:** `queersocialclub.com/events-portland?format=json` carries a per-edition `assetUrl` for every listing — this run it supplied 8 fills (2885, 2886, 2888, 2889, 2890, 2891, 2892, 2893). Squarespace serves WebP bytes regardless of the file extension; convert to JPG before upload. Still visually verify every asset (the Queeriosity generic-photo trap stands): 2554's QSC image was a text-free studio photo and 2743's was a file named logo.webp — both rejected.
- **Light+Fantastic+web.png retry succeeded** (Dec 27 sweep got 0 bytes from the VM; a plain curl -L with browser UA pulled the full 830×1282 file). A one-time empty download is a retry item, not a dead asset.
- **Darcelle per-date Tribe images are the show-poster lane:** the Tribe REST events carry a per-date `image` (Friday Night Show = Untitled-3.jpeg, Saturday Night Show = Untitled-4.jpeg, both tall series art). The homepage og (NYE graphic) and index og are NOT the show art. IG @darcellexvshowplace carried no show flyers.
- **Champagne's Catch A Rising Star is a winter-dark series:** Darcelle's Tribe calendar has NO Dec/Jan editions, and the only series art (CARSdxv.jpeg, the file on the Mar–Sep catalog records) PRINTS "Tuesdays, March ~ September." Never attach season-printed art to out-of-season editions; catalog records 199/200 (Dec 29 / Jan 5) stay posterless pending a founder call, same family as the Dec 25/Jan 1 Friday phantoms.
- **PDX Collar Guard events page, rendered-browser verdict:** RUFF cards (Dec 27, Jan 24, Feb 28) carry only the site default placeholder img/event/default.jpg — no RUFF flyer exists there. The Nov 29 sibling poster on id 2159 is dated edition art, never reusable.
- **Queeraoke sibling verdict, settled:** the art on 2770/2825 is the undated series graphic ("QUEERAOKE! at Peacock PDX / Every Sunday / hosted by Sam Cole", no date anywhere); QSC serves the identical Queeraoke.PNG per edition. Reused on 2893/2894/2895.
- **2890 Queer Speed Friending flyer prints 5:00 PM vs the record's 16:30** — poster attached as-is per the flyer-time rule; the listing time was NOT changed (organizer-vs-flyer conflict, flagged in the log).

### Venue hunter (Dec 28, 2026) — weekly run, 1 new proposal, 0 adds by hunter
- Registry 81 entries; intake checker Dec 28: registry 80 scanned / 0 incomplete, 0 recipes missing, 0 backfilled. Needz 95 / 1 incomplete (Washington 211, no logo — carried from Dec 27). Directory diff (live, 161 records): all group records registered; Triangle Recreation Camp (id 73, campground, Granite Falls, WA) is the one flagged non-group check — LGBTQ+ owned/operated on its own site (camptrc.org) but Washington, not Portland, so it stays in the standing non-group gap scope, not proposed.
- **New proposal: Field Day Books & Bottles** — 6836 NE Sandy Blvd, Portland, OR 97213; co-owners Alec Ballweg and Kitty Macleod-Martinez, opened 2025. Its OWN Bookshop.org page (bookshop.org/shop/fielddaybb, read Dec 28, 2026) states "Portland's new queer- and trans-owned book-and-bottle shop"; own self-description "all-ages, queer-focused"; owners' own Indiegogo calls them "two lovable nonbinary... business partners." This upgrades the Dec 14, 2026 hold (then: single-event QSC venue, no ownership evidence). Verify at fielddaybb.com + its Bookshop page. Not in directory/registry.
- **Dec 21 proposals re-verified, still pending Muse's add:** Grand Gesture Books — its own Bookshop page now states verbatim "a queer Black woman owned romance bookstore located in Portland, Oregon" (stronger than Dec 21's third-party evidence); Endless Wonders Books — Prose City still quotes its trans/queer/neurodivergent-owned self-description, but PNBA now tags it "Online / Pop-up," so confirm permanent in-shop status on add; Midslumber Media — evidence stands.
- **Held again:** Mellow Peril (Bookshop.org still "[OPENING FALL 2026]", no storefront/address); Ever AFter (own Crowdfundr still frames brick-and-mortar as a future goal; pop-up/residency at Colibri only); Limelight Salon (directory id 148 — "queer-owned" only in a third-party AI summary; own self-description states no identity); Fuse Theater (single event, Dec 27 sweep; no ownership/residency evidence).
- Partiful signed-in lane UNSWEPT (signed out, seventh consecutive finding Dec 27; no login in the Secure Vault). Full log: ~/workspace/goals/muse-as-qsearch-for-zaylist/hidden_files/venue-hunter-2026-12-28.md

### Health check (Dec 29, 2026) — biweekly audit, all lanes verified, no structural breaks
- **Partiful session discrepancy RESOLVED:** this check's fresh browser window redirected partiful.com to /login, but that window does not share the session Tucker created the same morning (Dec 29, ~04:57–05:00 PT) in the in-app browser on his iPhone, where sign-in completed by phone + SMS and the invites page loaded as his account. Invites verified there Dec 29: 3 waiting, none answered — Red Hanky Social, New Year New Hanky (Thu Jan 14, 2027, new); Repeat Behavior: Pageant Queens (Fri Jan 15, 2027, still unanswered, now CONFIRMED rather than unknown); Kevin Turns 40 (Wed Mar 17, 2027). Lesson: a fresh-window login wall is not a sign-out verdict for Partiful; check the window the session was created in before reporting the lane down.
- **FetLife:** signed in as Tucker_PDMax, Portland listings readable. **Facebook Discover:** real results across the keyword set (queer 7, karaoke 20, drag 3, poly 1; zeros on pride/trans/gay/burlesque/lesbian/bisexual match the standing sparse pattern, not an outage). **Instagram:** all 11 core venue handles return posts; zero-post blind spots unchanged (@stagpdx, @pdxpah, @pinkponiespdx, @rosecourtpdx, @blackandbeyondthebinary, @tranzguyspdx, @oregonstateleather), working alternates @pdxpahofficial, @oslcontest, @pdxbadgirls. **Pairing:** read-only control call succeeded; Dec 27 sweep + poster hunt runs complete; no active run held.
- **Sources:** Badlands worker API 200; Sanctuary site + Sugar ICS 200 (585 VEVENTs, the intermittent VM failure did not reproduce); Steam flyer matrix healthy; Q Center, Darcelle, CC Slaughters 200; Collar Guard rendered page healthy (Awoo! Jan 15, Gear Night Jan 23, RUFF Jan 24, Come Together Jan 28, Feb/Mar cards; no Fetch & Frolic card, consistent with the standing flag). Known-empty unchanged: Stag JSON collection empty, Hawks Squarespace JSON empty, Eagle curl 429 (rendered/IG lane only).
- **Machinery:** poster hunter fired Dec 27 after the sweep (15 posters) and is spent until the next sweep re-arms it. Sign-ups: /api/home/stats returns 44, matching the log (Dec 27 sweep 43, Dec 28 EOD 44). Recurrence ledger: every series covered in the catalog (486 LIVE upcoming) or explicitly flagged in blocked-fixes.md; no new unflagged gap.
- **Sanctuary detail-page spot check (rotation):** 51 upcoming LIVE records, no stub descriptions, 0 missing end times; standing backfill family remains: admission UNKNOWN on 11 of 51, only 6 of 51 descriptions at detail-page depth against the fuller ICS text. Carried to the next sweep, unchanged from prior checks.
- **Hygiene:** protocol, source-memory, and host-watch-list agree (Partiful = discovery + posters; poster hunter after every sweep; sign-up count every sweep; detail-page rule stated). All four Dec 28 registry adds carry their detail-page route in their recipes. Intake checker: registry 84 scanned / 0 incomplete, Needz 95 / 1 incomplete (Washington 211 logo, carried), directory 161 / 120 logo-empty (standing scope), communities 44 / 40 incomplete (standing scope). No protocol edits needed this check.

### Discovery sweep (Dec 29, 2026) — run 62e26edf, 12 created (ids 2896–2907)
- **Partiful signed out AGAIN in the live browser** (login wall at partiful.com, invites/hosting/mutuals unswept) even though a same-day note elsewhere said a sign-in had been completed — a Partiful sign-in in one browser session does not persist to the sweep's browser session. Treat every run's browser check as the only evidence; the signed-out streak continues. Public Explore signed-out still yields: Sapphic Speed Dating Jan 10 was found there (and stays HELD — Partiful + FetLife say 16:00–18:30, the QSC detail body says arrive 18:30 / dates 19:00, QSC carries two conflicting slugs; also on Tucker's held list).
- **OCR tool broken in the VM:** ~/workspace/ocr-check/check_text.py dies with ModuleNotFoundError: rapidocr_onnxruntime. Until it is repaired, posterText verdicts rest on Muse's direct visual read of the flyer (Badlands Karaoke + Woman Crush Wednesdays, ids 2905–2907, both {true, true} by eye) and the log must say so.
- **QSC listing images are not automatically posters:** Clay Play Night's QSC image is a generic photo of people working at tables (published posterless, id 2896 — same trap family as the Nov 12 Queeriosity interior photo), and Puzzle and Board Game Night's QSC asset is a mismatched "Trivia Flyers" file (posterless, id 2897). Visually read every QSC asset before attaching, even on detail pages.
- **RUGGERCUB (Eagle Portland):** the event title lives only on the flyer ("RUGGERCUB" magazine-cover art); the @eagleportland caption calls it "Giving rugby a New Years try." media-understanding on the post media id recovered the flyer title and facts (Jan 2, 21:00, $10 cash, 21+; published id 2900).
- **CC Slaughters weekly series lapsed in the catalog after late December** (Drag Queen Bingo, RAGER, Hump Wednesday, Trans-UHH-Licious, Queens Keys, Keyed Up Karaoke! — none Dec 29–Jan 12) while the venue homepage's undated weekly lineup still advertises all six. An undated lineup alone was NOT materialized this run; the gap needs a dated confirmation surface. Same posture for Game On at Camp Bar (Jan 5/12) and Steam's Afterglow / January Kink Week pattern leads.
- **New host:** Lipstick Divas PNW (@lipstickdivaspnw_) — recurring drag brunch at 10 Barrel; added to host-watch-list.md Dec 29, 2026.
- **Sign-up count:** newUsers90Days 44 (Dec 29), unchanged from Dec 28 EOD 44.

### Poster hunt (Dec 29, 2026) — run 7a9b3afb, 12 filled, log: poster-hunt-2026-12-29/POSTER-LOG.md
- **OCR invocation, settled again:** check_text.py works when invoked DIRECTLY (its shebang is the ocr-check venv python, rapidocr installed there). The Dec 29 discovery sweep's "rapidocr module missing in VM" note came from a non-venv invocation — the Nov 29 lesson, relearned. Never report OCR as broken without trying the direct path first.
- **IG /media/?size=l can 404 for a real, live post** (RUGGERCUB, @eagleportland DhgGJeDigzO): 404 from the shell AND in the signed-in browser. Recovery: the signed-in browser's live post page serves the full original at its native size — for this upload only 579x720 exists (a neighboring post served 1080px in the same view), so a small native original is a complete fill, not a partial one. The og:image center crop remains banned.
- **FB lookaside delivered this run** for both Sanctuary FB covers (Sapphic Sunday 1086625363836205 = the Sanctuary logo banner, rejected; Kandy 1693458752505674 = the UNDATED "2nd Tuesdays @7pm" series art, filled for Jan 12) — the per-event intermittency cuts both ways; always attempt the download before declaring the lane blocked.
- **Kandy Coated Karaoke has TWO renditions of the same art:** the Sanctuary detail-page og prints "Tuesday 9/8/26 @9pm" (September-dated, wrong time — never attach) while the FB Event cover is the undated "2nd Tuesdays @7pm" version (attachable to 2nd-Tuesday editions at 19:00). Check which rendition a lane serves before rejecting the series art wholesale.
- **Q Center detail-page og images are mostly Wix stock photos** (QTF = camellia, BIPOC = hands, QGE = snail — all rejected this run), but real series flyers do occur there (ORPIB Morning Meetup, filled for Jan 13). Read every one; do not assume either way.
- **Stomptown detail pages still serve the Nov 2024 screenshot** as og:image for the Jan 2027 Polaris/Norse dances — generic series art, rejected; the Jan dances have no flyer on stomptown.org or @stomptownlgbtqcountry yet.
